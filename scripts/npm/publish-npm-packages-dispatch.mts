/**
 * @file The LOCAL lane of the family publish: dispatch the
 *   `publish-npm-packages.yml` workflow and watch the run it starts. Nothing
 *   here uploads. The repository allows exactly one npm upload invocation,
 *   `scripts/npm/publish-command.mts`, and it must run where the
 *   trusted-publishing identity lives — a GitHub Actions job with `id-token:
 *   write`. An operator machine has no OIDC token, so a local upload either
 *   fails or silently falls back to a long-lived token; the local path that
 *   used to do exactly that is gone, and this is what replaced it.
 */

import { getDefaultLogger } from '@socketsecurity/lib-stable/logger/default'
import { spawn } from '@socketsecurity/lib-stable/process/spawn/child'

import { ROOT_PATH } from '../constants/paths.mts'
import { runCommand } from '../lib/run-command.mts'
import { parseOnlyFilter } from './publish-npm-packages-needs.mts'

const logger = getDefaultLogger()

/**
 * The workflow file the local lane dispatches. Kept as a bare filename because
 * that is what `gh workflow run` accepts.
 */
const PUBLISH_REGISTRY_WORKFLOW_FILE = 'publish-npm.yml'
export const PUBLISH_WORKFLOW_FILE = 'publish-npm-packages.yml'

export interface DispatchConfig {
  distTag?: string | undefined
  /**
   * False dispatches the workflow's dry-run preview (its own default).
   */
  publish?: boolean | undefined
  only?: string | undefined
  ref?: string | undefined
}

export function resolvePublishDispatchWorkflow(only: string | undefined) {
  const selected = parseOnlyFilter(only)
  const registrySelected =
    selected.delete('@socketsecurity/registry') || selected.has('registry')
  selected.delete('registry')
  if (registrySelected && selected.size) {
    throw new Error(
      'Dispatch the registry package separately from npm overrides.',
    )
  }
  return registrySelected
    ? PUBLISH_REGISTRY_WORKFLOW_FILE
    : PUBLISH_WORKFLOW_FILE
}

/**
 * The `gh` argv for one dispatch. Pure, so a test pins the input mapping
 * without a network call or a `gh` binary.
 *
 * Every input is passed explicitly rather than left to the workflow's default:
 * a dispatch that omits `publish` reads as "whatever the YAML says today",
 * which is exactly the ambiguity a publish command must not carry.
 */
export function buildWorkflowDispatchArgs(config: DispatchConfig): string[] {
  const {
    distTag = 'latest',
    only = '',
    publish = false,
    ref,
  } = { __proto__: null, ...config } as DispatchConfig
  const workflow = resolvePublishDispatchWorkflow(only)
  const args = ['workflow', 'run', workflow]
  if (ref) {
    args.push('--ref', ref)
  }
  if (workflow === PUBLISH_REGISTRY_WORKFLOW_FILE) {
    if (distTag !== 'latest') {
      throw new Error('The stable registry release uses the latest dist-tag.')
    }
    args.push('--field', 'mode=publish', '--field', `dry-run=${!publish}`)
  } else {
    args.push(
      '--field',
      `publish=${publish}`,
      '--field',
      `dist-tag=${distTag}`,
      '--field',
      `only=${only}`,
    )
  }
  return args
}

/**
 * The `gh` argv that resolves the id of the newest run of the publish
 * workflow — the one the dispatch just created, once the API registers it.
 * Pure, so a test pins the argv.
 */
export function buildRunResolveArgs(
  workflow: string = PUBLISH_WORKFLOW_FILE,
): string[] {
  return [
    'run',
    'list',
    '--workflow',
    workflow,
    '--limit',
    '1',
    '--json',
    'databaseId',
    '--jq',
    '.[0].databaseId',
  ]
}

/**
 * The `gh` argv that watches `runId`. The id is REQUIRED: `gh run watch`
 * without one prompts an interactive picker, and this script usually runs in
 * a non-interactive session, where gh exits 1 with `run ID required` — the
 * watch dies while the dispatched run is still going. `--exit-status` makes a
 * failed run a non-zero exit here so the operator's shell reports the publish
 * result rather than the dispatch result.
 */
export function buildWorkflowWatchArgs(runId: string): string[] {
  return ['run', 'watch', runId, '--exit-status', '--compact']
}

/**
 * Dispatch the publish workflow and watch the resulting run.
 *
 * Returns the exit code to surface: 0 when the run finished green.
 */
export async function dispatchPublishWorkflow(
  config: DispatchConfig,
): Promise<number> {
  const args = buildWorkflowDispatchArgs(config)
  const workflow = resolvePublishDispatchWorkflow(config.only)
  logger.log(`Dispatching ${workflow}: gh ${args.join(' ')}`)
  const dispatchCode = await runCommand('gh', args, { cwd: ROOT_PATH })
  if (dispatchCode !== 0) {
    throw new Error(
      `Failed to dispatch ${workflow}.\n` +
        `  Where: \`gh ${args.join(' ')}\`, run from ${ROOT_PATH}.\n` +
        `  Saw vs wanted: gh exited ${dispatchCode}; wanted 0. The usual causes are an unauthenticated gh (\`gh auth status\`) or a workflow file that is not on the branch being dispatched.\n` +
        `  Fix: run \`gh auth status\`, confirm ${workflow} exists on the target branch, then re-run.`,
    )
  }
  // The API takes a beat to register the run; resolving immediately can find
  // the PREVIOUS run of the same workflow and watch its result.
  await new Promise(resolve => setTimeout(resolve, 5000))
  const resolveArgs = buildRunResolveArgs(workflow)
  let runId = ''
  try {
    const resolved = await spawn('gh', resolveArgs, {
      cwd: ROOT_PATH,
      stdioString: true,
    })
    runId = String(resolved.stdout ?? '').trim()
  } catch {
    // The failure detail lives in the error below, where runId stays empty.
  }
  if (!/^\d+$/.test(runId)) {
    throw new Error(
      'The dispatched run could not be resolved to watch it.\n' +
        `  Where: \`gh ${resolveArgs.join(' ')}\`, run from ${ROOT_PATH}.\n` +
        `  Saw vs wanted: ${runId ? `"${runId}"` : 'no output'}; wanted a numeric run id.\n` +
        `  Fix: the dispatch itself succeeded — watch it by hand with ` +
        `\`gh run list --workflow ${workflow}\` and ` +
        '`gh run watch <id> --exit-status`.',
    )
  }
  const watchArgs = buildWorkflowWatchArgs(runId)
  logger.log(`Watching the run: gh ${watchArgs.join(' ')}`)
  return await runCommand('gh', watchArgs, { cwd: ROOT_PATH })
}
