import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { runCapture } from '../lib/run-command.mts'

const badgeAssetUrl =
  /(https:\/\/raw\.githubusercontent\.com\/SocketDev\/socket-registry\/)(?:HEAD|[\da-f]{7,40}|v\d+\.\d+\.\d+)(\/assets\/badge-follow-(?:bluesky|x)\.svg)\b/gu

export function withReadmeAssetRef(readme: string, ref: string): string {
  return readme.replace(badgeAssetUrl, (_match, host, asset) => {
    return `${host}${ref}${asset}`
  })
}

export async function packWithReadmeAssetRef(
  cwd: string,
  directory: string,
  ref?: string,
): ReturnType<typeof runCapture> {
  if (!ref) {
    const source = await runCapture(
      'git',
      ['rev-parse', '--short=7', 'HEAD'],
      cwd,
    )
    if (source.code !== 0) return source
    ref = source.stdout.trim()
    if (!/^[\da-f]{7,40}$/u.test(ref)) {
      throw new Error('Expected a Git commit abbreviation for the npm README.')
    }
  }

  const file = path.join(cwd, 'README.md')
  const original = await readFile(file, 'utf8')
  const pinned = withReadmeAssetRef(original, ref)
  const pack = () =>
    runCapture(
      'pnpm',
      ['pack', '--config.ignore-scripts=true', '--pack-destination', directory],
      cwd,
      { captureStderr: true },
    )
  if (pinned === original) return await pack()

  try {
    await writeFile(file, pinned)
    return await pack()
  } finally {
    await writeFile(file, original)
  }
}
