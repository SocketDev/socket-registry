/**
 * @file Run the npm override tests with their own Vitest configuration.
 */
import process from 'node:process'
import { fileURLToPath } from 'node:url'

import { runCommand } from '../lib/run-command.mts'

const vitest = new URL('vitest.mjs', import.meta.resolve('vitest/package.json'))
process.exitCode = await runCommand(process.execPath, [
  fileURLToPath(vitest),
  'run',
  '--config',
  '.config/vitest.npm.config.mts',
  ...process.argv.slice(2),
])
