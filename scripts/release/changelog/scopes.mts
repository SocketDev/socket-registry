/**
 * @file Scopes for internal work excluded from generated release notes.
 */

export const DEV_SCOPES: ReadonlySet<string> = new Set([
  'bootstrap',
  'bundle',
  'cascade',
  'check',
  'ci',
  'config',
  'deps',
  'dispatch',
  'fleet',
  'gitignore',
  'hooks',
  'lint',
  'wheelhouse',
])

export function isChangelogDevScope(scope: string | undefined): boolean {
  return scope !== undefined && DEV_SCOPES.has(scope)
}
