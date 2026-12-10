#!/usr/bin/env bash
set -euo pipefail

case "${1:-}" in
  registry)
    version=$(jq -er .version registry/package.json)
    release="v$version"
    title="chore(release): prepare registry $version"
    body="Prepares registry $version with the published override versions and changelog."
    allowed=(package.json registry/package.json registry/manifest.json registry/CHANGELOG.md)
    ;;
  overrides)
    release=overrides
    title='chore(release): prepare npm overrides'
    body='Prepares new versions of changed npm overrides for staging.'
    allowed=(':(glob)packages/npm/*/package.json')
    ;;
  *)
    echo 'Expected registry or overrides.' >&2
    exit 1
    ;;
esac
repository=$GITHUB_REPOSITORY
test "$GITHUB_SHA" = "$(git rev-parse HEAD)"
test "$GITHUB_REF" = "refs/heads/$DEFAULT_BRANCH"
git add -- "${allowed[@]}"
git diff --quiet || { echo 'Unexpected release preparation changes.' >&2; exit 1; }
tree=$(git write-tree)
if [[ "$release" == overrides ]]; then
  if [[ "$tree" == "$(git rev-parse 'HEAD^{tree}')" ]]; then
    echo 'No override version changes need a release PR.'
    exit 0
  fi
  # Separate package batches must not replace each other's open release PRs.
  batch=$(git diff --cached --name-only -z | sha256sum)
  release="overrides-${batch:0:16}"
fi
branch="release/prepare-$release"
scratch="release/build-$release-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"

files=$(mktemp)
release_token=''
pr_token=''
scratch_created=false
cleanup() {
  rm -f -- "$files"
  if [[ "$scratch_created" == true ]]; then
    GH_TOKEN="$release_token" gh api --method DELETE "repos/$repository/git/refs/heads/$scratch" --silent || true
  fi
  if [[ -n "$release_token" ]]; then GH_TOKEN="$release_token" gh api --method DELETE /installation/token --silent || true; fi
  if [[ -n "$pr_token" ]]; then GH_TOKEN="$pr_token" gh api --method DELETE /installation/token --silent || true; fi
}
trap cleanup EXIT
release_token="$(node scripts/ci/mint-release-token.mjs)"
echo "::add-mask::$release_token"
pr_token="$(CLIENT_ID="$PR_CLIENT_ID" APP_PRIVATE_KEY="$PR_PRIVATE_KEY" APP_PERMISSION=pull_requests node scripts/ci/mint-release-token.mjs)"
echo "::add-mask::$pr_token"
unset APP_PRIVATE_KEY CLIENT_ID PR_PRIVATE_KEY PR_CLIENT_ID
export GH_TOKEN="$release_token"
gh auth setup-git
test "$(gh api "repos/$repository/branches/$DEFAULT_BRANCH" --jq .commit.sha)" = "$GITHUB_SHA"

# Reuse the release branch after a failed run. Compare-and-swap keeps concurrent edits safe.
ref="refs/heads/$branch"
remote=$(git ls-remote --refs origin "$ref")
head=${remote%%$'\t'*}
existing=$(GH_TOKEN="$pr_token" gh pr list --repo "$repository" --head "$branch" --base "$DEFAULT_BRANCH" --state open --json url --jq '.[0].url // empty')
if [[ -n "$head" ]]; then
  git fetch --quiet --no-tags origin "$ref"
  test "$(git rev-parse FETCH_HEAD)" = "$head"
fi

if [[ -n "$head" ]]; then
  # Only replace generated release files on the preparation branch.
  paths=()
  for file in "${allowed[@]}"; do
    if [[ "$file" == ':(glob)'* ]]; then
      paths+=(":(exclude,glob)${file#':(glob)'}")
    else
      paths+=(":(exclude)$file")
    fi
  done
  git diff --quiet "HEAD...$head" -- . "${paths[@]}" || { echo 'Release branch contains other edits.' >&2; exit 1; }
fi
if [[ "$tree" == "$(git rev-parse 'HEAD^{tree}')" ]]; then
  if [[ -n "$existing" ]]; then
    GH_TOKEN="$pr_token" gh pr close "$existing"
  fi
  printf 'Registry %s is already prepared.\n' "$release"
  exit 0
fi

if [[ -z "$head" || "$(git rev-parse "$head^{tree}")" != "$tree" ]] || ! git merge-base --is-ancestor HEAD "$head"; then
  while IFS= read -r file; do
    base64 -w0 "$file" | jq -Rs --arg path "$file" '{path: $path, contents: .}' >> "$files"
  done < <(git diff --cached --name-only)
  # GitHub signs the commit on a temporary branch. Move the PR only when the complete tree is ready.
  gh api "repos/$repository/git/refs" -f "ref=refs/heads/$scratch" -f "sha=$GITHUB_SHA" --silent
  scratch_created=true
  oid=$(jq -n --arg repo "$repository" --arg branch "$scratch" --arg sha "$GITHUB_SHA" \
    --arg title "$title" --slurpfile files "$files" '{
      query: "mutation($input: CreateCommitOnBranchInput!) { createCommitOnBranch(input: $input) { commit { oid } } }",
      variables: {input: {branch: {repositoryNameWithOwner: $repo, branchName: $branch}, expectedHeadOid: $sha, message: {headline: $title}, fileChanges: {additions: $files}}}
    }' | gh api graphql --input - --jq '.data.createCommitOnBranch.commit.oid')
  git fetch --quiet --no-tags origin "refs/heads/$scratch"
  test "$(git rev-parse FETCH_HEAD)" = "$oid"
  test "$(git rev-parse "$oid^{tree}")" = "$tree"
  git push --force-with-lease="$ref:$head" origin "$oid:$ref"
fi

if [[ -n "$existing" ]]; then
  printf 'Updated release PR: %s\n' "$existing"
else
  GH_TOKEN="$pr_token" gh pr create --repo "$repository" --base "$DEFAULT_BRANCH" --head "$branch" \
    --title "$title" --body "$body"
fi
