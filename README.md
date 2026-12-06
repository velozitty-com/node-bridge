# @cloudflare-nodes/bridge

Shared HTTP framework and node lifecycle utilities for compute nodes.

## Overview

Bridge provides what compute nodes consume: the complete HTTP routing framework (router, server, web envelopes, rate limiting), node manifest helpers, and declarative JSON schema validation. It excludes AI, SMTP, Redis, PostgreSQL, and storage modules.

## Exports

- `.` / `./http` - HTTP subsystem.
- `./node` - Node lifecycle and manifest helpers.
- `./util` - Utility helpers.

## HTTP Framework

```js
import { Router, Web, boot } from '@cloudflare-nodes/bridge'

const router = new Router()
router.get('/items/{id}', (ctx) => Web.response(200, { id: ctx.params().id }))

await boot({ port: 8080, router })
```

## Schema Validation

Routes accept optional `requestSchema` and `responseSchema`. The framework validates fail-fast with HTTP 400 (request) and HTTP 500 (response).

```js
router.post('/items', handler, [201], {
  requestSchema: { type: 'object', required: ['name'], properties: { name: { type: 'string' } }, additionalProperties: false },
  responseSchema: { type: 'object', required: ['ok'], properties: { ok: { type: 'boolean' } } }
})
```

## Development

```sh
bun test
```