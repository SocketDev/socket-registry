/**
 * @file Tests for scripts/npm/publish-npm-packages-dispatch.mts — the local
 *   lane's argv mapping. The dispatch is the ONLY thing a local run may do, so
 *   what it hands `gh` is the whole contract: every workflow input is passed
 *   explicitly rather than left to the YAML's default, and `publish` defaults
 *   to false so a bare dispatch previews instead of staging.
 */

import { describe, expect, test } from 'vitest'

import {
  buildRunResolveArgs,
  buildWorkflowDispatchArgs,
  buildWorkflowWatchArgs,
  PUBLISH_WORKFLOW_FILE,
} from '../../../scripts/npm/publish-npm-packages-dispatch.mts'

describe('buildWorkflowDispatchArgs', () => {
  test('a bare dispatch targets the workflow and defaults to a dry run', () => {
    expect(buildWorkflowDispatchArgs({})).toEqual([
      'workflow',
      'run',
      'publish-npm-packages.yml',
      '--field',
      'publish=false',
      '--field',
      'dist-tag=latest',
      '--field',
      'only=',
    ])
  })

  test('every input maps to its workflow field', () => {
    expect(
      buildWorkflowDispatchArgs({
        distTag: 'next',
        only: 'own-keys,is-data-view',
        publish: true,
        ref: 'main',
      }),
    ).toEqual([
      'workflow',
      'run',
      PUBLISH_WORKFLOW_FILE,
      '--ref',
      'main',
      '--field',
      'publish=true',
      '--field',
      'dist-tag=next',
      '--field',
      'only=own-keys,is-data-view',
    ])
  })

  test('dispatches the registry independently of override packages', () => {
    expect(
      buildWorkflowDispatchArgs({ only: '@socketsecurity/registry' }),
    ).toEqual([
      'workflow',
      'run',
      'publish-npm.yml',
      '--field',
      'mode=publish',
      '--field',
      'dry-run=true',
    ])
    expect(
      buildWorkflowDispatchArgs({ only: 'registry', publish: true }),
    ).toContain('dry-run=false')
    expect(() =>
      buildWorkflowDispatchArgs({ only: 'registry', distTag: 'next' }),
    ).toThrow('latest')
    expect(() =>
      buildWorkflowDispatchArgs({ only: 'registry,own-keys' }),
    ).toThrow(/separately/u)
  })

  test('publish is always sent, never left to the YAML default', () => {
    const args = buildWorkflowDispatchArgs({ publish: false })
    expect(args).toContain('publish=false')
    expect(args.filter(arg => arg.startsWith('publish=')).length).toBe(1)
  })

  test('no ref means no --ref flag', () => {
    expect(buildWorkflowDispatchArgs({ distTag: 'beta' })).not.toContain(
      '--ref',
    )
  })
})

describe('buildRunResolveArgs', () => {
  test('resolves the newest run of the publish workflow to a bare id', () => {
    expect(buildRunResolveArgs()).toEqual([
      'run',
      'list',
      '--workflow',
      PUBLISH_WORKFLOW_FILE,
      '--limit',
      '1',
      '--json',
      'databaseId',
      '--jq',
      '.[0].databaseId',
    ])
  })
})

describe('buildWorkflowWatchArgs', () => {
  test('the watch names its run id — headless gh has no interactive picker', () => {
    expect(buildWorkflowWatchArgs('31128378123')).toEqual([
      'run',
      'watch',
      '31128378123',
      '--exit-status',
      '--compact',
    ])
  })
})
