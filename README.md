# @socketregistry

[![Socket Badge](https://badge.socket.dev/npm/package/@socketsecurity/registry)](https://socket.dev/npm/package/@socketsecurity/registry)
[![CI](https://github.com/SocketDev/socket-registry/actions/workflows/ci.yml/badge.svg)](https://github.com/SocketDev/socket-registry/actions/workflows/ci.yml)
<picture><img src="https://raw.githubusercontent.com/SocketDev/socket-registry/HEAD/assets/coverage.svg?v=7bc666fd5d56" height="20" alt="Coverage" /></picture>

[![Follow @SocketSecurity](https://img.shields.io/twitter/follow/SocketSecurity?style=social)](https://twitter.com/SocketSecurity)
[![Follow @socket.dev on Bluesky](https://img.shields.io/badge/Follow-@socket.dev-1DA1F2?style=social&logo=bluesky)](https://bsky.app/profile/socket.dev)

Optimized package overrides for [Socket Optimize](https://socket.dev/features/optimize).

<img src="https://raw.githubusercontent.com/SocketDev/socket-registry/HEAD/assets/socket-optimize-hero.png" height="272px" width="576px" alt="socket optimize">

`@socketregistry` is the monorepo behind [Socket Optimize](https://socket.dev/features/optimize) - a curated set of drop-in npm package replacements that reduce dependencies, modernize APIs, improve performance, and patch known CVEs without breaking compatibility. Every override passes the original package's own test suite, ships with TypeScript types, and stays MIT-compatible. The registry exists so `socket optimize` has something authoritative to swap in.

## Install

Install the Socket CLI globally, then run it inside any project:

```sh
# pnpm (recommended)
pnpm add -g socket

# npm
npm install -g socket

# yarn
yarn global add socket
```

## Usage

From your project root:

```sh
socket optimize
```

`socket optimize` analyzes your dependencies and suggests optimized replacements from the Socket Registry.

### Documentation

See the [package catalog and override guide](./docs/api.md) for manifest fields, lookup APIs, override categories, compatibility evidence, and package inventory links.

### What are package overrides?

Package overrides are improved versions of existing npm packages:

```text
Original Package          Socket Override
     ↓                         ↓
  Cleanup  ✨  →  Reduce dependencies, use built-ins
  Levelup  🧩  →  Add features, modern APIs
  Speedup  ⚡  →  Optimize performance
  Tuneup   🔧  →  Fix CVEs, maintain compatibility
```

### Quality standards

All overrides in this registry:

- Pass original package tests to maintain compatibility 💯
- Work seamlessly with CommonJS and ESM
- Retain original licenses and are MIT compatible
- Include
  <a href="https://www.typescriptlang.org/"><img src="https://raw.githubusercontent.com/SocketDev/socket-registry/HEAD/assets/ts.svg" height="20px" title="This package contains built-in TypeScript declarations" alt="TypeScript icon, indicating that this package has built-in type declarations"></a>
  TypeScript definitions
- Support current and [LTS](https://nodejs.org/en/about/previous-releases) Node versions

## Development

<details>
<summary>Contributor commands</summary>

Create a new override in three steps:

```text
Step 1              Step 2                  Step 3
Install       →     Generate          →     Complete
  ↓                   ↓                       ↓
pnpm install    make-npm-override    Fill TODOs + Test
```

</details>

Run `pnpm run check`, `pnpm test`, and `pnpm run test:npm` from the repository root.

### Publishing

The registry package and the override packages have separate npm workflows.
Before publishing, verify that each npm Trusted Publisher uses the protected
`publish-npm` environment and the matching workflow filename:

- `@socketsecurity/registry` uses `publish-npm.yml`.
- Overrides under `packages/npm/` use `publish-npm-packages.yml`.

Both workflows default to a dry run.

The `vX.Y.Z` tags and immutable GitHub releases track `@socketsecurity/registry`
in `registry/`. Each override under `packages/npm/` has its own npm versions.
Dispatch `publish-npm-packages.yml` with `mode=release-pr` and `publish=true` to
open a signed override version PR. Use `only` to select a batch. Once the PR
merges, dispatch with `mode=publish`, `publish=true`, and the same package names.
Approve the staged batch with `pnpm run package-npm-publish --approve --only <names>`.

1. Dispatch `publish-npm.yml` with `mode=release-pr` and `dry-run=false`.
   Review and merge the registry version, changelog, and manifest of published
   npm versions. Pending override bumps can ship in a later snapshot.
2. Dispatch the same workflow with `mode=publish` and `dry-run=false`. It packs
   `registry/` from the signed default-branch commit, records the tarball's
   SHA-512 digest in the version tag, and stages those bytes on npm.
3. Download the stage and check its bytes against npm's stage record and the
   digest in the tag. Require a passing malware scan tied to the stage ID,
   source commit, and publish run before approving that stage through npm.
4. Dispatch `release-github.yml` with the tag and `release=true`. It checks the
   public tarball against the reserved digest and waits for npm provenance
   before publishing the GitHub release with the tagged changelog.

If the upload result is unclear, look up the existing npm stage and compare
its digest with the tag. If an authenticated `npm stage list` confirms there is
no stage, dispatch `publish-npm.yml` on the reserved tag with `mode=resume`
and `dry-run=false`. It checks the original commit and SHA-512 before upload.
Changed bytes need a new version.

## License

MIT

<div align="center">
  <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/SocketDev/socket-registry/HEAD/assets/socket-combomark-dark.svg">
      <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/SocketDev/socket-registry/HEAD/assets/socket-combomark-light.svg">
      <img width="320" height="91" alt="Socket" src="https://raw.githubusercontent.com/SocketDev/socket-registry/HEAD/assets/socket-combomark-light.svg">
  </picture>
</div>
