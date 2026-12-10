#!/usr/bin/env node
/**
 * @file Prove every npm override runs on the FLOOR Node its engines declare.
 *   Run both CommonJS and ESM consumers against each package's public entry
 *   with the exact release named in its engines range.
 *   The floor binary is a side install: it never touches PATH — the harness
 *   keeps running on the repo's own Node and spawns the floor binary
 *   explicitly, so the two runtimes can't be confused.
 *   Usage: node scripts/npm/floor-node-smoke.mts
 *   Env: FLOOR_NODE_DIR overrides the install dir (default: RUNNER_TEMP,
 *   falling back to os.tmpdir()).
 */
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

import { safeDeleteSync } from '@socketsecurity/lib-stable/fs/safe'
import { isMainModule, runMain } from '../lib/cli.mts'
import type { ScriptMeta } from '../lib/cli.mts'
import { httpDownload } from '@socketsecurity/lib-stable/http-request/download'
import { getDefaultLogger } from '@socketsecurity/lib-stable/logger/default'
import { spawnSync } from '@socketsecurity/lib-stable/process/spawn/child'
import { getEnvValue } from '@socketsecurity/lib-stable/env/rewire'

import { FLOOR_NODE_VERSION } from '../constants/node.mts'

const logger = getDefaultLogger()
// pnpm adds a loader to NODE_OPTIONS that Node 18.0.0 cannot start with.
const floorNodeOptions = {
  encoding: 'utf8' as const,
  env: { ...process.env, NODE_OPTIONS: '', NODE_PATH: '' },
}

// Update these archive checksums from nodejs.org when the floor changes.
const FLOOR_NODE_PLATFORMS: Record<string, { asset: string; sha256: string }> =
  {
    'darwin-arm64': {
      asset: `node-v${FLOOR_NODE_VERSION}-darwin-arm64.tar.gz`,
      sha256:
        '35c05023a5d1ca647e2364e7383b6cf6299e8fed648b03597ca9be52ed0c4d59',
    },
    'darwin-x64': {
      asset: `node-v${FLOOR_NODE_VERSION}-darwin-x64.tar.gz`,
      sha256:
        'cf94dd0dc95574775769de7ed7cea5a44a99bb813ab786fb90f764c17555b505',
    },
    'linux-x64': {
      asset: `node-v${FLOOR_NODE_VERSION}-linux-x64.tar.xz`,
      sha256:
        'ffe94f0a3804e186b53f9480f4ef3a0c9ec450d7da45526438f6d37be9f4d22e',
    },
    'win-x64': {
      asset: `node-v${FLOOR_NODE_VERSION}-win-x64.zip`,
      sha256:
        '4864dbd9ca651cd7e36c540e164c5a742517920764dd9c00bb3430a08b5b85ba',
    },
  }

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..',
)
const npmPackagesPath = path.join(repoRoot, 'packages/npm')

/**
 * Download + verify + extract the floor Node, returning its binary path.
 * `httpDownload` streams to a temp sibling, checks the pinned sha256, and
 * atomic-renames on success — a tampered or truncated download never
 * materializes at the archive path, let alone extracts.
 */
async function ensureFloorNode(): Promise<string> {
  const platKey = `${process.platform}-${process.arch}`
  const pin = FLOOR_NODE_PLATFORMS[platKey]
  if (!pin) {
    throw new Error(
      `no floor-node pin for ${platKey} — add its asset + sha256 (from ` +
        `https://nodejs.org/dist/v${FLOOR_NODE_VERSION}/SHASUMS256.txt) to FLOOR_NODE_PLATFORMS`,
    )
  }
  const baseDir =
    getEnvValue('FLOOR_NODE_DIR') || getEnvValue('RUNNER_TEMP') || os.tmpdir()
  // Strip the archive suffix (.tar.gz / .tar.xz / .zip) to get the top-level
  // directory name the tarball extracts to (node-v<ver>-<os>-<arch>).
  const extractDir = path.join(
    baseDir,
    pin.asset.replace(/\.(tar\.(gz|xz)|zip)$/, ''),
  )
  const binPath =
    process.platform === 'win32'
      ? path.join(extractDir, 'node.exe')
      : path.join(extractDir, 'bin/node')
  if (existsSync(binPath)) {
    return binPath
  }
  const url = `https://nodejs.org/dist/v${FLOOR_NODE_VERSION}/${pin.asset}`
  logger.log(`downloading floor node ${FLOOR_NODE_VERSION} (${pin.asset})`)
  mkdirSync(baseDir, { recursive: true })
  const archivePath = path.join(baseDir, pin.asset)
  await httpDownload(url, archivePath, { sha256: pin.sha256 })
  // `tar -xf` auto-detects gz/xz; bsdtar (macOS + Windows runners) also
  // extracts zip through the same flag.
  const tar = spawnSync('tar', ['-xf', archivePath, '-C', baseDir], {
    stdio: 'inherit',
  })
  safeDeleteSync(archivePath, { allowedDirs: [path.resolve(baseDir)] })
  if (tar.status !== 0 || !existsSync(binPath)) {
    safeDeleteSync(extractDir, { allowedDirs: [path.resolve(baseDir)] })
    throw new Error(`floor node extract failed (${pin.asset})`)
  }
  return binPath
}

/**
 * Load the package by name so Node applies its require and import conditions.
 */
export function smokePackage(
  node: string,
  cwd: string,
  name: string,
): string | undefined {
  const run = spawnSync(
    node,
    [
      '--input-type=module',
      '--eval',
      `import { createRequire } from 'node:module'
       const name = process.argv[1]
       createRequire(process.cwd() + '/consumer.cjs')(name)
       try {
         await import(name)
       } catch (error) {
         if (error.code !== 'ERR_IMPORT_ASSERTION_TYPE_MISSING' &&
             error.code !== 'ERR_IMPORT_ATTRIBUTE_MISSING') throw error
         const json = { type: 'json' }
         await import(name, { assert: json, with: json })
       }`,
      name,
    ],
    { ...floorNodeOptions, cwd },
  )
  if (run.status !== 0) {
    return (
      run.error?.message || String(run.stderr).trim() || `exit ${run.status}`
    )
  }
  return undefined
}

async function main(): Promise<void> {
  const floorNode = await ensureFloorNode()
  const version = spawnSync(floorNode, ['--version'], floorNodeOptions)
  if (
    version.status !== 0 ||
    String(version.stdout).trim() !== `v${FLOOR_NODE_VERSION}`
  ) {
    throw new Error(`expected Node ${FLOOR_NODE_VERSION} at ${floorNode}`)
  }
  logger.log(
    `floor node ready: ${String(version.stdout).trim()} at ${floorNode}`,
  )

  const failures: string[] = []
  let imported = 0
  const dirents = readdirSync(npmPackagesPath, { withFileTypes: true })
  for (let i = 0, { length } = dirents; i < length; i += 1) {
    const dirent = dirents[i]!
    if (!dirent.isDirectory()) {
      continue
    }
    const pkgDir = path.join(npmPackagesPath, dirent.name)
    const pkgJsonPath = path.join(pkgDir, 'package.json')
    if (!existsSync(pkgJsonPath)) {
      continue
    }
    const pkgJson = JSON.parse(readFileSync(pkgJsonPath, 'utf8'))
    const failure = smokePackage(floorNode, pkgDir, pkgJson.name)
    if (failure) {
      failures.push(`${pkgJson.name}: ${failure}`)
    } else {
      imported += 1
    }
  }

  logger.log(
    `floor-node smoke: ${imported} loaded, ${failures.length} failed ` +
      `(node ${FLOOR_NODE_VERSION})`,
  )
  if (failures.length > 0) {
    for (let i = 0, { length } = failures; i < length; i += 1) {
      logger.error(`FAIL ${failures[i]}`)
    }
    process.exitCode = 1
  }
}

const SCRIPT_META: ScriptMeta = {
  describe:
    'loads each npm override through require and import with the declared floor Node version',
  help: 'Usage: node scripts/npm/floor-node-smoke.mts',
  json: 'result',
}

if (isMainModule(import.meta.url)) {
  runMain(main, SCRIPT_META)
}
