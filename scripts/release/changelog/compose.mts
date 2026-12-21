/**
 * Compose a release section or promote the entries under Unreleased.
 */
import { hasListItem } from './markdown.mts'
import { renderBullet, unreleasedRange } from './render.mts'
import { isChangelogDevScope } from './scopes.mts'
import { isPrereleaseVersion } from './commits.mts'
import type { ConventionalCommit } from './commits.mts'

export function changelogRepoUrl(
  repositoryUrl: string | undefined,
): string | undefined {
  if (!repositoryUrl) {
    return undefined
  }
  const m = /github\.com[/:](?<owner>[^/]+)\/(?<repo>[^/.]+)/.exec(
    repositoryUrl,
  )
  if (!m?.groups) {
    return undefined
  }
  return `https://github.com/${m.groups['owner']}/${m.groups['repo']}`
}

export function changelogHeading(
  version: string,
  date: string,
  repoUrl: string | undefined,
): string {
  return repoUrl && !isPrereleaseVersion(version)
    ? `## [${version}](${repoUrl}/releases/tag/v${version}) - ${date}`
    : `## ${version} - ${date}`
}

const RELEASE_NOTE_TYPES = ['fix', 'feat', 'perf', 'revert', 'docs']

export function composeChangelogSectionFromCommits(config: {
  commits: readonly ConventionalCommit[]
  date: string
  repoUrl: string | undefined
  version: string
  heading?: string | undefined
}): string {
  const {
    commits,
    date,
    heading: headingOverride,
    repoUrl,
    version,
  } = {
    __proto__: null,
    ...config,
  } as {
    commits: readonly ConventionalCommit[]
    date: string
    heading?: string | undefined
    repoUrl: string | undefined
    version: string
  }
  const heading = headingOverride ?? changelogHeading(version, date, repoUrl)
  const notes: { rank: number; text: string }[] = []
  for (let i = 0, { length } = commits; i < length; i += 1) {
    const commit = commits[i]!
    if (
      commit.type === 'ci' ||
      /^(?:ci|github-actions|workflows?)$/iu.test(commit.scope ?? '') ||
      (commit.type === 'revert' &&
        /^(?:revert\s+)?["\x27]?(?:ci(?:\([^)]*\))?|[a-z]+\((?:ci|github-actions|workflows?)\))!?\s*:/iu.test(
          commit.description,
        )) ||
      commit.scope === 'release' ||
      commit.scope === 'wheelhouse' ||
      (!commit.breaking && isChangelogDevScope(commit.scope))
    ) {
      continue
    }
    const rank = RELEASE_NOTE_TYPES.indexOf(commit.type)
    if (rank === -1 && !commit.breaking) {
      continue
    }
    notes.push({
      rank: rank === -1 ? RELEASE_NOTE_TYPES.length : rank,
      text: renderBullet(commit),
    })
  }
  if (!notes.length) {
    return heading
  }
  notes.sort((a, b) => a.rank - b.rank)
  return [heading, '', ...notes.map(note => note.text)].join('\n')
}

export const UNRELEASED_HEADING = '## [Unreleased]'

export function changelogSectionHasEntries(section: string): boolean {
  return hasListItem(section)
}

export function withChangelogEntry(section: string, bullet: string): string {
  return `${section}\n\n- ${bullet}`
}

export function promoteChangelogUnreleasedSection(
  changelog: string,
  versionHeading: string,
): { changelog: string; section: string } | undefined {
  const lines = changelog.split(/\r?\n/)
  const range = unreleasedRange(lines, UNRELEASED_HEADING)
  if (!range) {
    return undefined
  }
  const body = lines
    .slice(range.start + 1, range.end)
    .join('\n')
    .trim()
  if (!changelogSectionHasEntries(body)) {
    return undefined
  }
  const remainder = [...lines.slice(0, range.start), ...lines.slice(range.end)]
    .join('\n')
    .replace(/\n{3,}/gu, '\n\n')
    .replace(/\s+$/u, '\n')
  return { changelog: remainder, section: `${versionHeading}\n\n${body}` }
}
