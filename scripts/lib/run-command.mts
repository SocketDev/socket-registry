import { spawn } from 'node:child_process'
import path from 'node:path'
import process from 'node:process'

import type { ChildProcess, SpawnOptions } from 'node:child_process'

type CommandOptions = Omit<SpawnOptions, 'shell'>

function spawnCommand(
  command: string,
  args: readonly string[],
  options: CommandOptions,
) {
  const spawnOptions = { ...options, shell: false }
  if (command === 'pnpm') {
    const { npm_execpath: launcher } = options.env ?? process.env
    if (
      launcher &&
      /^pnpm(?:\.(?:c?js|mjs|exe))?$/i.test(path.basename(launcher))
    ) {
      if (/\.[cm]?js$/i.test(launcher)) {
        return spawn(process.execPath, [launcher, ...args], spawnOptions)
      }
      return spawn(launcher, args, spawnOptions)
    }
  }
  return spawn(command, args, spawnOptions)
}

function waitForExit(child: ChildProcess): Promise<number> {
  return new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('close', code => resolve(code ?? 1))
  })
}

export async function runCommand(
  command: string,
  args: readonly string[],
  options: CommandOptions = {},
): Promise<number> {
  return waitForExit(
    spawnCommand(command, args, { stdio: 'inherit', ...options }),
  )
}

interface CommandSpec {
  args?: readonly string[] | undefined
  command: string
  options?: CommandOptions | undefined
}

export async function runSequence(
  commands: readonly CommandSpec[],
): Promise<number> {
  for (const { args = [], command, options } of commands) {
    const code = await runCommand(command, args, options)
    if (code !== 0) {
      return code
    }
  }
  return 0
}

export async function runCapture(
  command: string,
  args: readonly string[],
  cwd: string,
  {
    captureStderr = false,
    env = process.env,
  }: {
    captureStderr?: boolean | undefined
    env?: NodeJS.ProcessEnv | undefined
  } = {},
): Promise<{ code: number; stderr: string; stdout: string }> {
  let stderr = ''
  let stdout = ''
  const child = spawnCommand(command, args, {
    cwd,
    env,
    stdio: ['ignore', 'pipe', captureStderr ? 'pipe' : 'inherit'],
  })
  child.stdout?.setEncoding('utf8').on('data', chunk => {
    stdout += chunk
  })
  child.stderr?.setEncoding('utf8').on('data', chunk => {
    stderr += chunk
  })
  const code = await waitForExit(child)
  return { code, stderr, stdout }
}
