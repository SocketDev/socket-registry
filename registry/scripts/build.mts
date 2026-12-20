/**
 * @file Build runner: rolldown for the per-file source build, tsgo for
 *   declarations.
 */

import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { rolldown, watch } from 'rolldown'

import type { InputOptions, OutputOptions } from 'rolldown'

import { errorMessage } from '@socketsecurity/lib-stable/errors/message'
import { getDefaultLogger } from '@socketsecurity/lib-stable/logger/default'
import { printFooter } from '@socketsecurity/lib-stable/stdio/footer'
import { printHeader } from '@socketsecurity/lib-stable/stdio/header'

import { buildConfig } from '../.config/rolldown.config.mts'
import { normalizeRegistryDeclarations } from './declarations.mts'
import { parseArgs } from 'node:util'
import { isMainModule, runMain } from '../../scripts/lib/cli.mts'
import { runSequence } from '../../scripts/lib/run-command.mts'
import process from 'node:process'

const logger = getDefaultLogger()

const rootPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
)

function buildProcessOptions() {
  return {
    __proto__: null,
    cwd: rootPath,
    shell: process.platform === 'win32',
    env: { ...process.env, pnpm_config_pm_on_fail: 'ignore' },
  }
}

interface BuildOptions {
  analyze?: boolean | undefined
  quiet?: boolean | undefined
  skipClean?: boolean | undefined
  verbose?: boolean | undefined
}

/**
 * Build source code with Rolldown. Returns { exitCode, buildTime, result } for
 * external logging.
 */
export async function buildSource(options: BuildOptions = {}) {
  const { quiet = false, skipClean = false } = options

  // Clean dist directory if needed.
  if (!skipClean) {
    const exitCode = await runSequence([
      {
        args: ['exec', 'del-cli', 'dist', '**/*.tsbuildinfo'],
        command: 'pnpm',
        options: buildProcessOptions(),
      },
    ])
    if (exitCode !== 0) {
      if (!quiet) {
        logger.error('Clean failed')
      }
      return { __proto__: null, exitCode, buildTime: 0 }
    }
  }

  try {
    const startTime = Date.now()
    const { output, ...inputOptions } = buildConfig
    const bundle = await rolldown(inputOptions as InputOptions)
    try {
      const outputs: OutputOptions[] = Array.isArray(output)
        ? output
        : output
          ? [output]
          : []
      for (let i = 0, { length } = outputs; i < length; i += 1) {
        await bundle.write(outputs[i]!)
      }
    } finally {
      await bundle.close()
    }
    const buildTime = Date.now() - startTime

    // No post-build transform needed: rolldown emits clean named CJS
    // (`exports.foo = foo`) directly, which Node ESM consumes for named
    // imports. esbuild's `__toCommonJS` wrapper required the rewrite; rolldown
    // doesn't.

    return { __proto__: null, exitCode: 0, buildTime }
  } catch (e) {
    if (!quiet) {
      logger.error('Source build failed')
      logger.fail(e)
    }
    return { __proto__: null, exitCode: 1, buildTime: 0 }
  }
}

/**
 * Build TypeScript declarations. Returns exitCode for external logging.
 */
export async function buildTypes(options: BuildOptions = {}) {
  const { quiet = false, skipClean = false } = options

  const commands = []

  if (!skipClean) {
    commands.push({
      args: ['exec', 'del-cli', '**/*.tsbuildinfo'],
      command: 'pnpm',
      options: buildProcessOptions(),
    })
  }

  commands.push({
    args: ['exec', 'tsgo', '--project', 'tsconfig.dts.json'],
    command: 'pnpm',
    options: buildProcessOptions(),
  })

  const exitCode = await runSequence(commands)

  if (exitCode !== 0) {
    if (!quiet) {
      logger.error('Type declarations build failed')
    }
  }

  if (exitCode === 0) {
    await normalizeRegistryDeclarations(path.join(rootPath, 'dist'))
  }
  return exitCode
}

/**
 * Watch source changes with Rolldown.
 */
export async function watchBuild(options: BuildOptions = {}): Promise<number> {
  const { quiet = false } = options

  if (!quiet) {
    logger.info('Starting watch mode with incremental builds')
    logger.log('Watching for file changes…')
  }

  try {
    const { output, ...inputOptions } = buildConfig
    const watcher = watch({
      ...(inputOptions as InputOptions),
      ...(output ? { output } : {}),
    })

    // rolldown requires closing each build's result on BUNDLE_END to avoid
    // leaking native handles; ERROR surfaces a failed rebuild.
    watcher.on('event', event => {
      if (event.code === 'BUNDLE_END') {
        if (!quiet) {
          logger.success('Rebuild succeeded')
        }
        event.result.close()
      } else if (event.code === 'ERROR') {
        if (!quiet) {
          logger.error('Rebuild failed')
          logger.error(event.error)
        }
      }
    })

    // Keep the process alive; close the watcher on Ctrl-C.
    process.on('SIGINT', () => {
      watcher.close().finally(() => process.exit(0))
    })

    // Wait indefinitely.
    return await new Promise<number>(() => {})
  } catch (e) {
    if (!quiet) {
      logger.error('Watch mode failed:', e)
    }
    return 1
  }
}

interface BuildSelection {
  src: boolean
  types: boolean
  watch: boolean
}

async function runFullBuild(options: BuildOptions) {
  const { quiet } = options
  let exitCode = 0
  if (!quiet) {
    printHeader('Building Package')
  }

  // Clean dist directory.
  exitCode = await runSequence([
    {
      args: ['exec', 'del-cli', 'dist', '**/*.tsbuildinfo'],
      command: 'pnpm',
      options: buildProcessOptions(),
    },
  ])
  if (exitCode !== 0) {
    if (!quiet) {
      logger.error('Clean failed')
    }
    return exitCode
  }

  if (!quiet) {
    logger.success('Build Cleaned')
  }

  // Run source and types builds in parallel.
  const { 0: srcResult, 1: typesExitCode } = await Promise.all([
    buildSource({
      quiet,
      skipClean: true,
    }),
    buildTypes({ quiet, skipClean: true }),
  ])

  // Check if any of the parallel builds failed.
  exitCode = srcResult.exitCode !== 0 ? srcResult.exitCode : typesExitCode
  return exitCode
}

async function runBuildMode(values: BuildSelection, options: BuildOptions) {
  const { quiet } = options
  let exitCode = 0

  // Handle watch mode.
  if (values['watch']) {
    if (!quiet) {
      printHeader('Build Runner (Watch Mode)')
    }
    exitCode = await watchBuild({ quiet })
  }
  // Build types only.
  else if (values['types'] && !values['src']) {
    if (!quiet) {
      printHeader('Building TypeScript Declarations')
    }
    exitCode = await buildTypes({ quiet })
    if (exitCode === 0 && !quiet) {
      logger.log('Type declarations built')
    }
  }
  // Build source only.
  else if (values['src'] && !values['types']) {
    if (!quiet) {
      printHeader('Building Source')
    }
    const { buildTime, exitCode: srcExitCode } = await buildSource({
      quiet,
    })
    exitCode = srcExitCode
    if (exitCode === 0 && !quiet) {
      logger.log(`Source build complete in ${buildTime}ms`)
    }
  }
  // Build everything (default).
  else {
    return await runFullBuild(options)
  }

  return exitCode
}

async function main() {
  try {
    // Parse arguments.
    const { values } = parseArgs({
      args: process.argv.slice(2).filter(arg => arg !== '--json'),
      options: {
        src: {
          type: 'boolean',
          default: false,
        },
        types: {
          type: 'boolean',
          default: false,
        },
        watch: {
          type: 'boolean',
          default: false,
        },
        silent: {
          type: 'boolean',
          default: false,
        },
        quiet: {
          type: 'boolean',
          short: 'q',
          default: false,
        },
      },
      allowPositionals: false,
    })

    const quiet = Boolean(values.quiet || values.silent)
    const exitCode = await runBuildMode(
      { src: values.src, types: values.types, watch: values.watch },
      { quiet },
    )

    // Print final status and footer.
    if (!quiet) {
      if (exitCode === 0) {
        logger.success('Build completed successfully!')
      } else {
        logger.fail('Build failed')
      }
      printFooter()
    }

    if (exitCode !== 0) {
      process.exitCode = exitCode
    }
  } catch (e) {
    logger.error(`Build runner failed: ${errorMessage(e)}`)
    process.exitCode = 1
  }
}

if (isMainModule(import.meta.url)) {
  runMain(main, {
    describe: 'builds the registry bundles and declarations',
    help: 'Usage: pnpm build [--src] [--types] [--watch] [--quiet]',
  })
}
