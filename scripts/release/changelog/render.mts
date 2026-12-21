/**
 * @file Format release note bullets and find the Unreleased heading.
 */
import { headingLines } from './markdown.mts'
import type { ConventionalCommit } from './commits.mts'

function escapeMarkdownProse(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replace(/[\\`*_]/gu, '\\$&')
}

export function renderBullet(commit: ConventionalCommit): string {
  const scope = commit.scope ? `(${escapeMarkdownProse(commit.scope)})` : ''
  const breaking = commit.breaking ? '!' : ''
  return `- ${commit.type}${scope}${breaking}: ${escapeMarkdownProse(commit.description)}`
}

export function unreleasedRange(
  lines: readonly string[],
  unreleasedHeading: string,
): { end: number; start: number } | undefined {
  const wanted = unreleasedHeading.trim().toLowerCase()
  const headings = headingLines(lines.join('\n'), 2)
  const at = headings.findIndex(
    line => lines[line]?.trim().toLowerCase() === wanted,
  )
  if (at === -1) {
    return undefined
  }
  const next = headings[at + 1]
  return { end: next ?? lines.length, start: headings[at]! }
}
