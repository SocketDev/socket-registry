# @socketregistry/unbox-primitive

[![Socket Badge](https://socket.dev/api/badge/npm/package/@socketregistry/unbox-primitive)](https://socket.dev/npm/package/@socketregistry/unbox-primitive)
[![CI - @socketregistry/unbox-primitive](https://github.com/SocketDev/socket-registry/actions/workflows/ci-gates.yml/badge.svg)](https://github.com/SocketDev/socket-registry/actions/workflows/ci-gates.yml)

[![Follow @SocketSecurity](https://raw.githubusercontent.com/SocketDev/socket-registry/HEAD/assets/badge-follow-x.svg)](https://twitter.com/SocketSecurity)
[![Follow @socket.dev on Bluesky](https://raw.githubusercontent.com/SocketDev/socket-registry/HEAD/assets/badge-follow-bluesky.svg)](https://bsky.app/profile/socket.dev)

> A tested zero dependency drop-in replacement of [`unbox-primitive`](https://socket.dev/npm/package/unbox-primitive) complete with TypeScript types.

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

Prefer to do it yourself? Add `@socketregistry/unbox-primitive`
to your `package.json`.

```json
{
  "overrides": {
    "unbox-primitive": "npm:@socketregistry/unbox-primitive@^1"
  },
  "resolutions": {
    "unbox-primitive": "npm:@socketregistry/unbox-primitive@^1"
  }
}
```

### Install as a plain dependency

Install with your favorite package manager.

```sh
pnpm install @socketregistry/unbox-primitive
```

## Requirements

Node >= `18`
