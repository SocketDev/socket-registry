import { createHash } from 'node:crypto'
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  appendFileSync,
} from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { gt } from '@socketsecurity/lib-stable/versions/compare'
import { isMainModule, runMain } from '../lib/cli.mts'
import { runCapture } from '../lib/run-command.mts'
import { fetchRegistryReleaseState } from '../release/npm-state.mts'
import {
  packWithReadmeAssetRef,
  withReadmeAssetRef,
} from './pack-readme-assets.mts'
import { publishAuthProblem, stagePublishArgs } from './publish-command.mts'

const subject = '@socketsecurity/registry'
const stable = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/u

interface Manifest {
  name: string
  version: string
  private?: boolean
  exports?: Record<string, string | Record<string, string>>
}

function readManifest(file: string): Manifest {
  return JSON.parse(readFileSync(file, 'utf8')) as Manifest
}

export function verifyRegistryVersion(
  root: Manifest,
  registry: Manifest,
): string {
  if (
    root.private !== true ||
    registry.private ||
    registry.name !== subject ||
    !stable.test(registry.version) ||
    registry.version === '0.0.0' ||
    root.version !== registry.version
  ) {
    throw new Error(
      'Expected a private root and matching stable version in registry/package.json.',
    )
  }
  return registry.version
}

async function capture(
  command: string,
  args: string[],
  cwd = process.cwd(),
): Promise<string> {
  const result = await runCapture(command, args, cwd, { captureStderr: true })
  if (result.code !== 0)
    throw new Error(`${command} failed: ${result.stderr || result.stdout}`)
  return result.stdout.trim()
}

export function verifyPackedFiles(
  entries: ReadonlySet<string>,
  manifest: Manifest,
): void {
  const required = [
    'package.json',
    'manifest.json',
    'extensions.json',
    'CHANGELOG.md',
  ]
  for (const value of Object.values(manifest.exports ?? {})) {
    const targets = typeof value === 'string' ? [value] : Object.values(value)
    required.push(...targets.map(target => target.replace(/^\.\//u, '')))
  }
  const missing = required.filter(file => !entries.has(`package/${file}`))
  if (missing.length)
    throw new Error(`Missing packed registry files: ${missing.join(', ')}`)
  const unexpected = [...entries].filter(
    file =>
      !/^package\/(?:package\.json|CHANGELOG\.md|README(?:\.md)?|LICENSE(?:\.md)?|manifest\.json|extensions\.json|tsconfig(?:\.dts)?\.json|dist\/[^/]+\.(?:js|d\.ts))$/u.test(
        file,
      ),
  )
  if (unexpected.length)
    throw new Error(
      `Unexpected packed registry files: ${unexpected.join(', ')}`,
    )
}

async function verifyTarball(
  tarball: string,
  manifest: Manifest,
): Promise<string> {
  const entries = (await capture('tar', ['-tzf', tarball])).split('\n')
  verifyPackedFiles(new Set(entries), manifest)
  const packed = JSON.parse(
    await capture('tar', ['-xOzf', tarball, 'package/package.json']),
  ) as Manifest
  if (
    packed.name !== manifest.name ||
    packed.version !== manifest.version ||
    packed.private
  ) {
    throw new Error(
      'Packed registry identity does not match registry/package.json.',
    )
  }
  for (const file of ['manifest.json', 'CHANGELOG.md']) {
    if (
      (await capture('tar', ['-xOzf', tarball, `package/${file}`])) !==
      readFileSync(`registry/${file}`, 'utf8').trim()
    ) {
      throw new Error(`Packed ${file} differs from the release checkout.`)
    }
  }
  const readme = withReadmeAssetRef(
    readFileSync('registry/README.md', 'utf8'),
    `v${manifest.version}`,
  )
  if (
    (await capture('tar', ['-xOzf', tarball, 'package/README.md'])) !==
    readme.trim()
  ) {
    throw new Error('Packed README.md differs from the release README.')
  }
  return `sha512-${createHash('sha512').update(readFileSync(tarball)).digest('base64')}`
}

async function verifyUnpublishedVersion(version: string): Promise<void> {
  const state = await fetchRegistryReleaseState(subject)
  if (
    !state ||
    state.versions.includes(version) ||
    Object.hasOwn(state.timeMap, version)
  ) {
    throw new Error('Unable to prove this version has never been published.')
  }
  if (state.latest && !gt(version, state.latest)) {
    throw new Error(
      `Refusing to move latest back from ${state.latest} to ${version}.`,
    )
  }
}

export async function verifyRegistryReservation(
  cwd: string,
  version: string,
  sha: string,
  integrity: string,
): Promise<void> {
  const ref = `refs/tags/v${version}`
  if (
    (await capture('git', ['cat-file', '-t', ref], cwd)) !== 'tag' ||
    (await capture('git', ['rev-parse', `${ref}^{commit}`], cwd)) !== sha ||
    (await capture(
      'git',
      ['for-each-ref', '--format=%(contents:subject)', ref],
      cwd,
    )) !== integrity
  ) {
    throw new Error(
      'The registry reservation requires the original commit and tarball digest.',
    )
  }
}

export function registryStageId(output: string, version: string): string {
  const value: unknown = JSON.parse(output)
  const rows: unknown[] = Array.isArray(value)
    ? value
    : value && typeof value === 'object'
      ? Object.values(value)
      : []
  const matches = rows.filter(
    (row): row is { stageId: string } =>
      !!row &&
      typeof row === 'object' &&
      'name' in row &&
      row.name === subject &&
      'version' in row &&
      row.version === version &&
      'stageId' in row &&
      typeof row.stageId === 'string' &&
      /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/iu.test(
        row.stageId,
      ),
  )
  if (matches.length !== 1)
    throw new Error(
      'Expected one npm stage ID for the verified registry package.',
    )
  return matches[0]!.stageId
}

async function main(): Promise<void> {
  const [command, tarball] = process.argv.slice(2)
  const manifest = readManifest('registry/package.json')
  const version = verifyRegistryVersion(readManifest('package.json'), manifest)
  if (command === 'ready') {
    await verifyUnpublishedVersion(version)
    if (
      !readFileSync('registry/CHANGELOG.md', 'utf8')
        .split('\n')
        .some(
          line =>
            line === `## [${version}]` ||
            line.startsWith(`## [${version}](`) ||
            line.startsWith(`## [${version}] - `),
        )
    ) {
      throw new Error('Merge the prepared registry changelog before staging.')
    }
    return
  }
  if (command === 'pack' || command === 'pack-reserved') {
    const out = mkdtempSync(
      path.join(process.env['RUNNER_TEMP'] || os.tmpdir(), 'registry-pack-'),
    )
    const packed = await packWithReadmeAssetRef('registry', out, `v${version}`)
    if (packed.code !== 0) {
      throw new Error(`pnpm pack failed: ${packed.stderr || packed.stdout}`)
    }
    const files = readdirSync(out).filter(file => file.endsWith('.tgz'))
    if (files.length !== 1)
      throw new Error('Expected exactly one registry tarball.')
    const file = path.join(out, files[0]!)
    const integrity = await verifyTarball(file, manifest)
    if (command === 'pack-reserved') {
      await verifyRegistryReservation(
        process.cwd(),
        version,
        await capture('git', ['rev-parse', 'HEAD']),
        integrity,
      )
    }
    if (process.env['GITHUB_OUTPUT'])
      appendFileSync(
        process.env['GITHUB_OUTPUT'],
        `tarball=${file}\nintegrity=${integrity}\n`,
      )
    console.log(`Verified ${subject}@${version} (${integrity}).`)
    return
  }
  if (command !== 'stage' || !tarball)
    throw new Error('Expected ready, pack, pack-reserved, or stage <tarball>.')
  const problem = publishAuthProblem(process.env)
  if (problem) throw new Error(problem)
  if (
    process.env['GITHUB_WORKFLOW_REF']?.includes(
      '/.github/workflows/publish-npm.yml@',
    ) !== true
  ) {
    throw new Error('Use the registry publish workflow to stage this package.')
  }
  const sha = await capture('git', ['rev-parse', 'HEAD'])
  if (sha !== process.env['GITHUB_SHA'])
    throw new Error('The workflow checkout differs from its source commit.')
  await verifyUnpublishedVersion(version)
  const integrity = await verifyTarball(tarball, manifest)
  if (integrity !== process.env['VERIFIED_INTEGRITY'])
    throw new Error('The tarball changed after packing.')
  await verifyRegistryReservation(process.cwd(), version, sha, integrity)
  const npmrc = path.join(path.dirname(tarball), 'stage.npmrc')
  writeFileSync(npmrc, '', { mode: 0o600 })
  const output = await capture(
    'pnpm',
    [
      ...stagePublishArgs(tarball, 'latest', true),
      '--json',
      '--npmrc-auth-file',
      npmrc,
    ],
    'registry',
  )
  const id = registryStageId(output, version)
  const summary = `Staged ${subject}@${version} as ${id}\n\nSource: ${sha}\n\nIntegrity: ${integrity}\n`
  console.log(summary)
  if (process.env['GITHUB_STEP_SUMMARY'])
    appendFileSync(process.env['GITHUB_STEP_SUMMARY'], summary)
}

if (isMainModule(import.meta.url)) runMain(main)
