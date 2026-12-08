# @velozitty/bridge

Shared HTTP framework and node lifecycle utilities for compute nodes.

## Overview

Bridge provides what compute nodes consume: the complete HTTP routing framework (router, server, web envelopes, rate limiting), node manifest helpers, and JSON Schema 2020-12 validation. It excludes AI, SMTP, Redis, PostgreSQL, and storage modules.

## Exports

- `.` / `./http` - HTTP subsystem.
- `./node` - Node lifecycle and manifest helpers.
- `./util` - Utility helpers.

## HTTP Framework

```js
import { Router, Web, boot } from '@velozitty/bridge'

const router = new Router()
router.get('/items/{id}', (ctx) => Web.response(200, { id: ctx.params().id }))

await boot({ port: 8080, router })
```

## Schema Validation

Routes accept optional `request_schema` and `response_schema`. The framework validates fail-fast with HTTP 400 (request) and HTTP 500 (response), using Ajv 8 with the complete JSON Schema 2020-12 vocabulary. Canonical schemas are registered once by `$id` and referenced through `$ref`.

```js
import { Web } from '@velozitty/bridge/http'

Web.addSchemas([itemSchema])

router.post('/items', handler, [201], {
  request_schema: { $ref: 'https://example.com/schema/item.schema.json' },
  response_schema: { type: 'object', required: ['ok'], properties: { ok: { type: 'boolean' } } }
})
```

## Development

```sh
node --test test/*.test.js
```