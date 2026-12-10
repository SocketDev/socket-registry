import { mkdtempSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'

import { safeDeleteSync } from '@socketsecurity/lib-stable/fs/safe'
import { afterEach, describe, expect, it } from 'vitest'
import { smokePackage } from '../../../scripts/npm/floor-node-smoke.mts'

describe('scripts/npm/floor-node-smoke', () => {
  const name = 'floor-smoke-fixture'
  let dir: string

  function fixture(exports: string | Record<string, string>) {
    dir = mkdtempSync(path.join(os.tmpdir(), 'floor-smoke-'))
    writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({ name, exports }),
    )
  }

  afterEach(() => {
    safeDeleteSync(dir, { allowedDirs: [os.tmpdir()] })
  })

  it.each(['require', 'import'])('reports a broken %s entry', mode => {
    fixture({ import: './entry.mjs', require: './entry.cjs' })
    writeFileSync(path.join(dir, 'entry.mjs'), '')
    writeFileSync(path.join(dir, 'entry.cjs'), '')
    const broken = mode === 'import' ? 'entry.mjs' : 'entry.cjs'
    writeFileSync(path.join(dir, broken), "throw new Error('broken entry')")
    expect(smokePackage(process.execPath, dir, name)).toContain('broken entry')
  })

  it('loads a JSON-only package with both loaders', () => {
    fixture('./entry.json')
    writeFileSync(path.join(dir, 'entry.json'), '{}')
    expect(smokePackage(process.execPath, dir, name)).toBeUndefined()
  })
})
