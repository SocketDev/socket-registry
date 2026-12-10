/**
 * @file The release SUBJECT tier of the scripts/bump.mts overlay: the
 *   subject constants, the publish-wiring guard, the subject-bound npm release
 *   lane, the immutable tag anchor, and the prepared-release
 *   target detection. Pure and side-effect-free except for registry/git reads,
 *   so the overlay's decisions are unit-testable without a bump run.
 */

import { readFileSync } from 'node:fs'
import path from 'node:path'

import { deriveReleaseCommits } from '../release/anchor.mts'
import { REPO_ROOT } from '../lib/paths.mts'
import {
  fetchLatestPublishedVersionChecked,
  fetchRegistryReleaseState,
} from '../release/npm-state.mts'

import {
  SUBJECT_MANIFEST_PATH,
  SUBJECT_NAME,
} from './bump-subject-decisions.mts'
import type { ManifestShape } from './bump-subject-decisions.mts'

export {
  preparedVersionFrom,
  SUBJECT_CHANGELOG_PATH,
  SUBJECT_MANIFEST_PATH,
  SUBJECT_NAME,
  subjectWiringError,
} from './bump-subject-decisions.mts'
export type { ManifestShape } from './bump-subject-decisions.mts'

import type { ReleaseDerivation, ReleaseLane } from '../release/anchor.mts'

export function readManifest(relPath: string): {
  raw: string
  parsed: ManifestShape
} {
  const raw = readFileSync(path.join(REPO_ROOT, relPath), 'utf8')
  return { parsed: JSON.parse(raw) as ManifestShape, raw }
}

/**
 * The npm binding of the shared anchor chain for the SUBJECT: the version
 * flip lives in registry/package.json, the publish ledger is the subject's
 * own npm packument.
 */
export function subjectReleaseLane(): ReleaseLane {
  return {
    async fetchLatest() {
      return await fetchLatestPublishedVersionChecked(SUBJECT_NAME)
    },
    async fetchPublishedAt(version) {
      const state = await fetchRegistryReleaseState(SUBJECT_NAME)
      return state?.timeMap[version]
    },
    manifestPath: SUBJECT_MANIFEST_PATH,
    parseManifestVersion(text) {
      try {
        const parsed = JSON.parse(text) as { version?: string | undefined }
        return typeof parsed.version === 'string' ? parsed.version : undefined
      } catch {
        return undefined
      }
    },
  }
}

/**
 * Anchor on the latest published version or the newest reserved tag.
 */
export async function deriveSubjectRelease(config: {
  cwd?: string | undefined
  manifestVersion: string
}): Promise<ReleaseDerivation | undefined> {
  return await deriveReleaseCommits({ ...config, lane: subjectReleaseLane() })
}
