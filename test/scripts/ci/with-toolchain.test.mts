import { spawnSync } from 'node:child_process'
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { expect, it } from 'vitest'

const source = fileURLToPath(
  new URL('../../../scripts/ci/with-toolchain.sh', import.meta.url),
)

it.skipIf(process.platform === 'win32')(
  'uses the cached exact Node version and pinned package manager versions',
  async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'with-toolchain-'))
    try {
      const bin = path.join(root, 'bin')
      const cache = path.join(root, 'cache')
      const runnerTemp = path.join(root, 'runner-temp')
      await mkdir(bin)
      await mkdir(path.join(cache, 'node', '24.13.0', 'x64', 'bin'), {
        recursive: true,
      })
      await mkdir(runnerTemp)
      await writeFile(path.join(root, '.node-version'), '24.13.0\n')
      await writeFile(
        path.join(root, 'package.json'),
        JSON.stringify({
          devEngines: {
            packageManager: [
              { name: 'npm', version: '>=12.2.0' },
              { name: 'pnpm', version: '12.12.0' },
            ],
          },
        }),
      )
      await writeFile(
        path.join(cache, 'node', '24.13.0', 'x64', 'bin', 'node'),
        '#!/bin/sh\nif [ "$1" = "--version" ]; then echo v24.13.0; else exec "$REAL_NODE" "$@"; fi\n',
      )
      await chmod(
        path.join(cache, 'node', '24.13.0', 'x64', 'bin', 'node'),
        0o755,
      )
      const log = path.join(root, 'commands.log')
      const npm = path.join(bin, 'npm')
      await writeFile(
        npm,
        `#!/bin/sh
printf 'npm %s\\n' "$*" >> "$COMMAND_LOG"
case "$*" in
  *'install --global'*)
    mkdir -p "$4/lib/node_modules/pnpm/bin" "$4/bin"
    cat > "$4/lib/node_modules/pnpm/bin/pnpm.mjs" <<'SCRIPT'
#!/bin/sh
printf 'pnpm %s\\n' "$*" >> "$COMMAND_LOG"
if [ "$1" = "--version" ]; then echo 12.12.0; fi
SCRIPT
    ;;
  '--version') echo 12.2.0 ;;
esac
`,
      )
      await chmod(npm, 0o755)
      const result = spawnSync(
        'bash',
        [source, 'sh', '-c', 'printf "final command\\n" >> "$COMMAND_LOG"'],
        {
          cwd: root,
          encoding: 'utf8',
          env: {
            ...process.env,
            PATH: [bin, process.env.PATH].join(path.delimiter),
            RUNNER_TEMP: runnerTemp,
            RUNNER_TOOL_CACHE: cache,
            COMMAND_LOG: log,
            REAL_NODE: process.execPath,
          },
        },
      )
      expect(result.status, result.stderr).toBe(0)
      const commands = await readFile(log, 'utf8')
      expect(commands).toContain('npm install --global')
      expect(commands).toContain('npm@12.2.0')
      expect(commands).toContain('pnpm@12.12.0')
      expect(commands).toContain('pnpm install --frozen-lockfile')
      expect(commands).toContain('final command')
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  },
)

it.skipIf(process.platform === 'win32')(
  'rejects a non-exact package manager pin before installing tools',
  async () => {
    const root = await mkdtemp(
      path.join(os.tmpdir(), 'with-toolchain-invalid-'),
    )
    try {
      const bin = path.join(root, 'bin')
      await mkdir(bin)
      const fakeNode = path.join(bin, 'node')
      await writeFile(
        fakeNode,
        '#!/bin/sh\nif [ "$1" = "--version" ]; then echo v24.13.0; else exec "$REAL_NODE" "$@"; fi\n',
      )
      await chmod(fakeNode, 0o755)
      await writeFile(path.join(root, '.node-version'), '24.13.0\n')
      await writeFile(
        path.join(root, 'package.json'),
        JSON.stringify({
          devEngines: {
            packageManager: [{ name: 'pnpm', version: '>=12.12.0' }],
          },
        }),
      )
      const result = spawnSync('bash', [source, 'true'], {
        cwd: root,
        encoding: 'utf8',
        env: {
          ...process.env,
          PATH: [bin, process.env.PATH].join(path.delimiter),
          REAL_NODE: process.execPath,
          RUNNER_TEMP: root,
        },
      })
      expect(result.status).not.toBe(0)
      expect(result.stderr).toContain(
        'devEngines.packageManager must pin an exact pnpm version',
      )
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  },
)
