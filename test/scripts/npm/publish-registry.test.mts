import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { deriveReleaseCommits } from '../../../scripts/release/anchor.mts'
import { createHash } from 'node:crypto'
import { expect, it, vi } from 'vitest'

import {
  registryStageId,
  verifyPackedFiles,
  verifyRegistryVersion,
  verifyRegistryReservation,
} from '../../../scripts/npm/publish-registry.mts'
import { waitForNpmVersion } from '../../../scripts/npm/registry-availability.mts'

const registry = { name: '@socketsecurity/registry', version: '2.1.0' }
const root = { name: 'socket-registry', private: true, version: '2.1.0' }
const stageId = '12345678-1234-1234-1234-123456789abc'

it('binds release metadata to the public workspace and its private root mirror', () => {
  expect(verifyRegistryVersion(root, registry)).toBe('2.1.0')
  expect(() => verifyRegistryVersion(root, root)).toThrow()
  expect(() =>
    verifyRegistryVersion(root, { ...registry, version: '2.0.5' }),
  ).toThrow()
})

it('rejects missing exports and unexpected inputs in the packed registry', () => {
  const manifest = { ...registry, exports: { '.': './dist/index.js' } }
  const files = new Set([
    'package/package.json',
    'package/manifest.json',
    'package/extensions.json',
    'package/CHANGELOG.md',
  ])
  expect(() => verifyPackedFiles(files, manifest)).toThrow('dist/index.js')
  files.add('package/dist/index.js')
  expect(() => verifyPackedFiles(files, manifest)).not.toThrow()
  files.add('package/src/internal.mts')
  expect(() => verifyPackedFiles(files, manifest)).toThrow('src/internal.mts')
})

it('accepts only the npm stage record for the selected registry version', () => {
  const json = JSON.stringify([{ ...registry, stageId }])
  expect(registryStageId(json, '2.1.0')).toBe(stageId)
  expect(() => registryStageId(json, '2.1.1')).toThrow()
})

it('compares npm tarball bytes with the verified stage integrity', async () => {
  const payload = 'registry tarball'
  const expected = `sha512-${createHash('sha512').update(payload).digest('base64')}`
  const url = 'https://registry.npmjs.org/@socketsecurity%2fregistry/2.1.0'
  const tarballUrl =
    'https://registry.npmjs.org/@socketsecurity/registry/-/registry-2.1.0.tgz'
  const metadata = () =>
    Response.json({
      dist: {
        attestations: {
          url,
          provenance: { predicateType: 'https://slsa.dev/provenance/v1' },
        },
        integrity: expected,
        tarball: tarballUrl,
      },
    })
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(metadata())
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockRejectedValueOnce(new TypeError('network unavailable'))
    .mockResolvedValueOnce(
      new Response(null, { status: 429, headers: { 'retry-after': '1' } }),
    )
    .mockResolvedValueOnce(new Response(payload))
  const wait = vi.fn(async (_ms: number) => {})
  await expect(
    waitForNpmVersion(url, expected, { fetcher, wait }),
  ).resolves.toBeUndefined()
  expect(wait.mock.calls).toEqual([[2000], [4000], [1000]])
  fetcher
    .mockResolvedValueOnce(metadata())
    .mockResolvedValueOnce(new Response('other bytes'))
  await expect(waitForNpmVersion(url, expected, { fetcher })).rejects.toThrow(
    'differs from the staged bytes',
  )
})

it('can resume the same registry tag and keeps unshipped changes in the changelog', async () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'registry-reservation-'))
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
        '-c',
        'tag.gpgsign=false',
        ...args,
      ],
      { cwd, encoding: 'utf8' },
    ).trim()
  try {
    git('init', '--quiet')
    git('commit', '--allow-empty', '-m', 'chore: first release')
    git('tag', 'v2.0.5')
    git('commit', '--allow-empty', '-m', 'fix: keep this change')
    const sha = git('rev-parse', 'HEAD')
    git('tag', '-a', 'v2.1.0', '-m', 'expected digest')
    await expect(
      verifyRegistryReservation(cwd, '2.1.0', sha, 'expected digest'),
    ).resolves.toBeUndefined()
    await expect(
      verifyRegistryReservation(cwd, '2.1.0', sha, 'changed bytes'),
    ).rejects.toThrow('original commit and tarball')
    await expect(
      verifyRegistryReservation(
        cwd,
        '2.1.0',
        git('rev-parse', 'HEAD~1'),
        'expected digest',
      ),
    ).rejects.toThrow('original commit and tarball')
    const release = await deriveReleaseCommits({
      cwd,
      manifestVersion: '2.1.0',
      lane: {
        fetchLatest: async () => ({ reachable: true, latest: '2.0.5' }),
        fetchPublishedAt: async () => undefined,
        manifestPath: 'registry/package.json',
        parseManifestVersion: text => JSON.parse(text).version,
      },
    })
    expect(release?.base).toBe('2.1.0')
    expect(release?.commits.map(commit => commit.description)).toContain(
      'keep this change',
    )
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})
