/**
 * @file Pin and verify README badge links in release tarballs.
 */
import { readFile, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { runCapture } from '../lib/run-command.mts'

const badgeAssetUrl =
  /(https:\/\/raw\.githubusercontent\.com\/SocketDev\/socket-registry\/)(?:HEAD|[\da-f]{7,40}|v\d+\.\d+\.\d+)(\/assets\/badge-follow-(?:bluesky|x)\.svg)(?=[\s)"'>?#]|$)/gu

export function withReadmeAssetRef(readme: string, ref: string): string {
  return readme.replace(badgeAssetUrl, (_match, host, asset) => {
    return `${host}${ref}${asset}`
  })
}

type PackResult = { tarball: string } | { error: string; code: number }

export async function packWithReadmeAssetRef(
  cwd: string,
  directory: string,
  ref?: string,
): Promise<PackResult> {
  if (!ref) {
    const source = await runCapture(
      'git',
      ['rev-parse', '--short=7', 'HEAD'],
      cwd,
    )
    if (source.code !== 0) {
      return { code: source.code, error: source.stderr || source.stdout }
    }
    ref = source.stdout.trim()
    if (!/^[\da-f]{7,40}$/u.test(ref)) {
      throw new Error('Expected a Git commit abbreviation for the npm README.')
    }
  }

  const file = path.join(cwd, 'README.md')
  const original = await readFile(file, 'utf8')
  const pinned = withReadmeAssetRef(original, ref)
  const outputDirectory = path.resolve(directory)
  const needsPinning = pinned !== original
  let packed
  try {
    if (needsPinning) {
      await writeFile(file, pinned)
    }
    packed = await runCapture(
      'pnpm',
      [
        'pack',
        '--config.ignore-scripts=true',
        '--pack-destination',
        outputDirectory,
      ],
      cwd,
      { captureStderr: true },
    )
  } finally {
    if (needsPinning) {
      await writeFile(file, original)
    }
  }
  if (packed.code !== 0) {
    return { code: packed.code, error: packed.stderr || packed.stdout }
  }

  const files = (await readdir(outputDirectory)).filter(file =>
    file.endsWith('.tgz'),
  )
  if (files.length !== 1) {
    return { code: 1, error: 'Expected exactly one packed npm tarball.' }
  }
  const tarball = path.join(outputDirectory, files[0]!)
  const readme = await runCapture(
    'tar',
    ['-xOzf', tarball, 'package/README.md'],
    cwd,
    { captureStderr: true },
  )
  if (readme.code !== 0 || readme.stdout !== pinned) {
    return {
      code: 1,
      error: 'Packed README.md differs from the release README.',
    }
  }
  return { tarball }
}
