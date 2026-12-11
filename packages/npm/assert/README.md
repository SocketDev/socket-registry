# @socketregistry/assert

[![Socket Badge](https://socket.dev/api/badge/npm/package/@socketregistry/assert)](https://socket.dev/npm/package/@socketregistry/assert)
[![CI - @socketregistry/assert](https://github.com/SocketDev/socket-registry/actions/workflows/ci-gates.yml/badge.svg)](https://github.com/SocketDev/socket-registry/actions/workflows/ci-gates.yml)

[![Follow @SocketSecurity](https://raw.githubusercontent.com/SocketDev/socket-registry/HEAD/assets/badge-follow-x.svg)](https://twitter.com/SocketSecurity)
[![Follow @socket.dev on Bluesky](https://raw.githubusercontent.com/SocketDev/socket-registry/HEAD/assets/badge-follow-bluesky.svg)](https://bsky.app/profile/socket.dev)

> A tested zero dependency drop-in replacement of [`assert`](https://socket.dev/npm/package/assert) complete with TypeScript types.

## Installation

### Install as a package override

[`socket`](https://socket.dev/npm/package/socket)
CLI will automagically ✨ populate
[overrides](https://docs.npmjs.com/cli/v9/configuring-npm/package-json#overrides)
and [resolutions](https://yarnpkg.com/configuration/manifest#resolutions)
of your `package.json`.

```sh
pnpm install -g socket@1.1.147
socket optimize
```

Prefer to do it yourself? Add `@socketregistry/assert`
to your `package.json`.

```json
{
  "overrides": {
    "assert": "npm:@socketregistry/assert@^1"
  },
  "resolutions": {
    "assert": "npm:@socketregistry/assert@^1"
  }
}
```

### Install as a plain dependency

Install with your favorite package manager.

```sh
pnpm install @socketregistry/assert
```

## Requirements

Node >= `18`
