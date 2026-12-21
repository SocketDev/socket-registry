import { spawnSync } from 'node:child_process'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

import { expect, it } from 'vitest'
import { readCliHelp } from '../cli-help.mts'

it('prints usage without running command work', async () => {
  const result = await readCliHelp('testing/reproduce-ci-locally.mts')
  expect(result.code).toBe(0)
  expect(result.stdout).toContain('Usage: pnpm validate-ci')
})

it.each(['--skip-build', '--skip-install'])(
  'rejects %s before preparing the checkout',
  flag => {
    const script = fileURLToPath(
      new URL(
        '../../../scripts/testing/reproduce-ci-locally.mts',
        import.meta.url,
      ),
    )
    const result = spawnSync(process.execPath, [script, flag], {
      encoding: 'utf8',
    })
    expect(result.status).toBe(1)
    expect(result.stderr).toContain(`Unexpected argument: ${flag}`)
    expect(result.stdout).not.toContain('Created temporary directory')
  },
)
