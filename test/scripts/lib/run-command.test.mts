/**
 * @file Check package manager argument forwarding.
 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'

import { expect, it, vi } from 'vitest'

import { runCapture } from '../../../scripts/lib/run-command.mts'

it('uses the command environment’s pnpm launcher and preserves tarball paths', async () => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'registry-argv-'))
  const launcher = path.join(cwd, 'pnpm.mjs')
  const tarball = path.join(cwd, 'registry package [next].tgz')
  const args = ['stage', 'publish', tarball, '--tag', 'next']
  vi.stubEnv('npm_execpath', path.join(cwd, 'missing', 'pnpm.mjs'))

  try {
    await writeFile(
      launcher,
      'console.log(JSON.stringify(process.argv.slice(2)))\n',
    )
    const result = await runCapture('pnpm', args, cwd, {
      env: { ...process.env, npm_execpath: launcher },
    })

    expect(result.code).toBe(0)
    expect(JSON.parse(result.stdout)).toEqual(args)
  } finally {
    vi.unstubAllEnvs()
    await rm(cwd, { recursive: true, force: true })
  }
})
