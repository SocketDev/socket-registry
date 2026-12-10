import { createHash } from 'node:crypto'

import { isMainModule, runMain } from '../lib/cli.mts'

interface NpmMetadata {
  dist?: {
    integrity?: string
    tarball?: string
    attestations?: { url?: string; provenance?: { predicateType?: string } }
  }
}

export async function waitForNpmVersion(
  url: string,
  expectedIntegrity: string,
  options: {
    fetcher?: typeof fetch
    wait?: (ms: number) => Promise<void>
    timeoutMs?: number
  } = {},
): Promise<void> {
  const fetcher = options.fetcher ?? fetch
  const wait =
    options.wait ?? (ms => new Promise(resolve => setTimeout(resolve, ms)))
  const deadline = Date.now() + (options.timeoutMs ?? 30 * 60_000)
  let delay = 2_000

  // Metadata, provenance and the tarball may reach npm's caches at different times.
  async function read<T>(
    target: string,
    consume: (response: Response) => Promise<T>,
  ): Promise<T> {
    while (Date.now() < deadline) {
      let response: Response | undefined
      try {
        response = await fetcher(target, {
          redirect: 'manual',
          signal: AbortSignal.timeout(
            Math.max(1, Math.min(30_000, deadline - Date.now())),
          ),
        })
        if (response.status === 200) return await consume(response)
      } catch (error) {
        if (error instanceof SyntaxError) throw error
        // A network error can occur while reading the body as well as the headers.
      }
      const status = response?.status
      if (
        status !== undefined &&
        status >= 400 &&
        status < 500 &&
        status !== 404 &&
        status !== 408 &&
        status !== 429
      ) {
        throw new Error(`npm returned HTTP ${status} for ${target}.`)
      }
      await pause(response?.headers.get('retry-after'))
    }
    throw new Error(
      'Timed out waiting for the public npm version, provenance and tarball.',
    )
  }

  async function pause(retryAfter?: string | null): Promise<void> {
    let ms = delay
    if (retryAfter) {
      const seconds = Number(retryAfter)
      const retryMs = Number.isFinite(seconds)
        ? seconds * 1000
        : Date.parse(retryAfter) - Date.now()
      if (Number.isFinite(retryMs) && retryMs > 0) ms = retryMs
    }
    await wait(Math.max(0, Math.min(ms, deadline - Date.now())))
    delay = Math.min(delay * 2, 60_000)
  }

  while (true) {
    const { dist } = await read(
      url,
      response => response.json() as Promise<NpmMetadata>,
    )
    if (
      dist?.attestations?.url &&
      dist.attestations.provenance?.predicateType ===
        'https://slsa.dev/provenance/v1'
    ) {
      if (dist.integrity !== expectedIntegrity)
        throw new Error(
          'The published integrity differs from the reserved digest.',
        )
      if (
        !dist.tarball ||
        new URL(dist.tarball).origin !== 'https://registry.npmjs.org'
      )
        throw new Error('Expected the tarball on registry.npmjs.org.')
      const bytes = await read(dist.tarball, response => response.arrayBuffer())
      const digest = createHash('sha512')
        .update(Buffer.from(bytes))
        .digest('base64')
      if (`sha512-${digest}` !== expectedIntegrity)
        throw new Error('The public tarball differs from the staged bytes.')
      return
    }
    await pause()
  }
}

export async function main(args = process.argv.slice(2)): Promise<void> {
  const [version, integrity] = args
  if (
    args.length !== 2 ||
    !version ||
    !integrity ||
    !/^sha512-[a-zA-Z0-9+/]{86}==$/u.test(integrity) ||
    !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?$/u.test(
      version,
    )
  )
    throw new Error(
      'Usage: node scripts/npm/registry-availability.mts <version> <integrity>',
    )
  await waitForNpmVersion(
    `https://registry.npmjs.org/@socketsecurity%2fregistry/${encodeURIComponent(version)}`,
    integrity,
  )
}

if (isMainModule(import.meta.url))
  runMain(main, {
    describe:
      'Waits for the exact npm version to become anonymously available.',
    help: 'Usage: node scripts/npm/registry-availability.mts <version> <integrity>',
  })
