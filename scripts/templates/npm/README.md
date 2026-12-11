# <%= it.name %>

[![Socket Badge](https://socket.dev/api/badge/npm/package/<%= it.name %>)](<https://socket.dev/npm/package/><%= it.name %>)
[![CI - <%= it.name %>](https://github.com/SocketDev/socket-registry/actions/workflows/ci-gates.yml/badge.svg)](https://github.com/SocketDev/socket-registry/actions/workflows/ci-gates.yml)

[![Follow @SocketSecurity](https://raw.githubusercontent.com/SocketDev/socket-registry/HEAD/assets/badge-follow-x.svg)](https://twitter.com/SocketSecurity)
[![Follow @socket.dev on Bluesky](https://raw.githubusercontent.com/SocketDev/socket-registry/HEAD/assets/badge-follow-bluesky.svg)](https://bsky.app/profile/socket.dev)

> <%~ it.adjectivesText %>
> <% if (Object.keys(it.dependencies).length) { %> low <% } else { %> zero <% } %>
> dependency <% if (it.interop?.includes('esm')) { %> CJS/ESM compatible <% } %>
> drop-in replacement of <% if (it.deprecated) { %> the deprecated <% } %>[`<%= it.originalName %>`](<https://socket.dev/npm/package/><%= it.originalName %>)<% if (it.deprecated) { %> package <% } %> complete with TypeScript types.

<% if (it.categories.includes('levelup')) { %>

## Enhancements

- TODO: List enhancements
  <% } %>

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

Prefer to do it yourself? Add `<%= it.name %>`
to your `package.json`.

```json
{
  "overrides": {
    "<%= it.originalName %>": "npm:<%= it.name %>@^<%= it.version.major %>"
  },
  "resolutions": {
    "<%= it.originalName %>": "npm:<%= it.name %>@^<%= it.version.major %>"
  }
}
```

### Install as a plain dependency

Install with your favorite package manager.

```sh
pnpm install <%= it.name %>

```

## Requirements

Node <%~ it.engines.node.replace(/\d.+/, ' `$&`') %>
