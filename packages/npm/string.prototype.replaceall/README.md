# @socketregistry/string.prototype.replaceall

[![Socket Badge](https://socket.dev/api/badge/npm/package/@socketregistry/string.prototype.replaceall)](https://socket.dev/npm/package/@socketregistry/string.prototype.replaceall)
[![CI - @socketregistry/string.prototype.replaceall](https://github.com/SocketDev/socket-registry/actions/workflows/ci-gates.yml/badge.svg)](https://github.com/SocketDev/socket-registry/actions/workflows/ci-gates.yml)

[![Follow @SocketSecurity](https://raw.githubusercontent.com/SocketDev/socket-registry/HEAD/assets/badge-follow-x.svg)](https://twitter.com/SocketSecurity)
[![Follow @socket.dev on Bluesky](https://raw.githubusercontent.com/SocketDev/socket-registry/HEAD/assets/badge-follow-bluesky.svg)](https://bsky.app/profile/socket.dev)

> A tested zero dependency drop-in replacement of [`string.prototype.replaceall`](https://socket.dev/npm/package/string.prototype.replaceall) complete with TypeScript types.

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

Prefer to do it yourself? Add `@socketregistry/string.prototype.replaceall`
to your `package.json`.

```json
{
  "overrides": {
    "string.prototype.replaceall": "npm:@socketregistry/string.prototype.replaceall@^1"
  },
  "resolutions": {
    "string.prototype.replaceall": "npm:@socketregistry/string.prototype.replaceall@^1"
  }
}
```

### Install as a plain dependency

Install with your favorite package manager.

```sh
pnpm install @socketregistry/string.prototype.replaceall
```

## Requirements

Node >= `18`
