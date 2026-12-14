import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { expect, it } from 'vitest'

import {
  packWithReadmeAssetRef,
  withReadmeAssetRef,
} from '../../../scripts/npm/pack-readme-assets.mts'

const assetBase = 'https://raw.githubusercontent.com/SocketDev/socket-registry/'

it('normalizes only Socket Registry social badge refs for release comparisons', () => {
  const x = '/assets/badge-follow-x.svg'
  const bluesky = '/assets/badge-follow-bluesky.svg'
  const other = `${assetBase}deadbee/assets/coverage.svg`
  const backup = `${assetBase}deadbee${x}.bak`
  const pinned = `${assetBase}deadbee${x}\n${assetBase}v2.1.0${bluesky}\n${other}\n${backup}`
  expect(withReadmeAssetRef(pinned, 'HEAD')).toBe(
    `${assetBase}HEAD${x}\n${assetBase}HEAD${bluesky}\n${other}\n${backup}`,
  )
})

it('pins tarball README badges to the short source SHA and restores the checkout', async () => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'registry-readme-test-'))
  const out = await mkdtemp(path.join(os.tmpdir(), 'registry-readme-pack-'))
  try {
    const git = (...args: string[]) =>
      execFileSync(
        'git',
        [
          '-c',
          'user.name=Test',
          '-c',
          'user.email=test@example.org',
          '-c',
          'commit.gpgsign=false',
          ...args,
        ],
        { cwd, encoding: 'utf8' },
      ).trim()
    const file = path.join(cwd, 'README.md')
    const readme = `![Follow Socket](${assetBase}HEAD/assets/badge-follow-x.svg)\n`
    await writeFile(file, readme)
    await writeFile(
      path.join(cwd, 'package.json'),
      JSON.stringify({ name: 'registry-fixture', version: '1.0.0' }),
    )
    git('init', '--quiet')
    git('add', 'README.md', 'package.json')
    git('commit', '--quiet', '-m', 'Add package')
    const shortSha = git('rev-parse', '--short=7', 'HEAD')

    const result = await packWithReadmeAssetRef(cwd, out)
    const tarball = path.join(out, 'registry-fixture-1.0.0.tgz')
    expect(result).toEqual({ tarball })
    const files = await readdir(out)
    expect(files).toEqual(['registry-fixture-1.0.0.tgz'])
    const packedReadme = execFileSync(
      'tar',
      ['-xOzf', tarball, 'package/README.md'],
      { encoding: 'utf8' },
    )
    expect(packedReadme).toBe(
      `![Follow Socket](${assetBase}${shortSha}/assets/badge-follow-x.svg)\n`,
    )
    expect(await readFile(file, 'utf8')).toBe(readme)
    expect(git('status', '--porcelain')).toBe('')
  } finally {
    await rm(cwd, { force: true, recursive: true })
    await rm(out, { force: true, recursive: true })
  }
})
