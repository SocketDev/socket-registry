import { spawnSync } from 'node:child_process'
import { generateKeyPairSync, verify } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { expect, it } from 'vitest'

const script = fileURLToPath(
  new URL('../../../scripts/ci/mint-release-token.mjs', import.meta.url),
)

it('requests a short lived token scoped to the current repository', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
  })
  const root = await mkdtemp(path.join(os.tmpdir(), 'release-token-'))
  try {
    const key = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
    const preload = path.join(root, 'mock-fetch.mjs')
    const callsFile = path.join(root, 'calls.json')
    await writeFile(
      preload,
      `
import { writeFileSync } from 'node:fs'
const calls = []
globalThis.fetch = async (url, options) => {
  calls.push({ url: String(url), options })
  writeFileSync(process.env.CALLS_FILE, JSON.stringify(calls))
  if (calls.length === 1) return Response.json({ id: 42 })
  return Response.json({ token: 'scoped-token' })
}
`,
    )
    const result = spawnSync(process.execPath, ['--import', preload, script], {
      encoding: 'utf8',
      env: {
        ...process.env,
        APP_PRIVATE_KEY: key,
        CLIENT_ID: '12345',
        GITHUB_REPOSITORY: 'SocketDev/socket-registry',
        CALLS_FILE: callsFile,
      },
    })
    expect(result.status).toBe(0)
    expect(result.stdout).toBe('scoped-token')
    const calls = JSON.parse(await readFile(callsFile, 'utf8')) as Array<{
      url: string
      options: { body?: string; headers: Record<string, string> }
    }>
    expect(calls.map(({ url }) => url)).toEqual([
      'https://api.github.com/repos/SocketDev/socket-registry/installation',
      'https://api.github.com/app/installations/42/access_tokens',
    ])
    const jwt = calls[0]!.options.headers.authorization!.slice('Bearer '.length)
    const [header, claims, signature] = jwt.split('.')
    expect(JSON.parse(Buffer.from(header!, 'base64url').toString())).toEqual({
      alg: 'RS256',
      typ: 'JWT',
    })
    expect(
      verify(
        'RSA-SHA256',
        Buffer.from(`${header}.${claims}`),
        publicKey,
        Buffer.from(signature!, 'base64url'),
      ),
    ).toBe(true)
    const body = JSON.parse(calls[1]!.options.body!)
    expect(body).toEqual({
      repositories: ['socket-registry'],
      permissions: { contents: 'write' },
    })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('rejects repository names outside owner/repository form before making requests', () => {
  const result = spawnSync(process.execPath, [script], {
    encoding: 'utf8',
    env: {
      ...process.env,
      APP_PRIVATE_KEY: 'unused',
      CLIENT_ID: '12345',
      GITHUB_REPOSITORY: 'SocketDev/socket-registry/extra',
    },
  })
  expect(result.status).not.toBe(0)
  expect(result.stderr).toContain(
    'Expected GITHUB_REPOSITORY to be owner/repository.',
  )
})
