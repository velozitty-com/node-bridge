import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Router, Web } from '../src/http/index.js'
import { composeNode, formatRoutesFromRouter, createDevNodeGrant } from '../src/node/index.js'

test('router handles GET and params', async () => {
  const r = new Router()
  r.get('/items/{id}', (ctx) => Web.response(200, { id: ctx.params().id }))
  const res = await r.dispatch(new Request('http://localhost/items/42'))
  assert.strictEqual(res.status, 200)
  const body = await res.json()
  assert.strictEqual(body.data.id, '42')
})

test('request schema validation fails fast', async () => {
  const r = new Router()
  r.post('/items', (ctx) => Web.response(201, { ok: true }), [201], {
    request_schema: { type: 'object', required: ['name'], properties: { name: { type: 'string', minLength: 1 } }, additionalProperties: false }
  })
  const res = await r.dispatch(new Request('http://localhost/items', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({}) }))
  assert.strictEqual(res.status, 400)
})

test('request schema validation passes', async () => {
  const r = new Router()
  r.post('/items', (ctx) => Web.response(201, { ok: true }), [201], {
    request_schema: { type: 'object', required: ['name'], properties: { name: { type: 'string', minLength: 1 } }, additionalProperties: false }
  })
  const res = await r.dispatch(new Request('http://localhost/items', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'x' }) }))
  assert.strictEqual(res.status, 201)
})

test('composeNode returns manifest and grant', () => {
  const r = new Router()
  r.get('/items/{id}', (ctx) => Web.response(200, { id: ctx.params().id }))
  const node = composeNode({ module: 'items', router: r, port: 3001 })
  assert.strictEqual(node.module, 'items')
  assert.ok(node.internal_origin.includes('items'))
  assert.strictEqual(node.grant.startsWith('ngr.'), true)
  assert.strictEqual(Array.isArray(node.routes), true)
  assert.strictEqual(node.routes.length, 1)
  assert.strictEqual(typeof node.start, 'function')
  assert.strictEqual(typeof node.stop, 'function')
})

test('response schema validation fails', async () => {
  const r = new Router()
  r.get('/items', () => Web.response(200, { id: 123 }), [200], {
    response_schema: { type: 'object', required: ['id'], properties: { id: { type: 'string' } } }
  })
  const res = await r.dispatch(new Request('http://localhost/items'))
  assert.strictEqual(res.status, 500)
})

test('canonical schemas resolve $ref and enforce 2020-12 composition', () => {
  const envelope = {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: 'https://example.com/schema/envelope.schema.json',
    type: 'object',
    required: ['type', 'id'],
    properties: { type: { const: 'message' }, id: { type: 'string' } }
  }
  const message = {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: 'https://example.com/schema/message.schema.json',
    allOf: [
      { $ref: 'https://example.com/schema/envelope.schema.json' },
      { type: 'object', required: ['content'], properties: { content: { type: 'string' } } }
    ],
    properties: { type: { const: 'message' } },
    unevaluatedProperties: false
  }
  Web.addSchemas([envelope, message])

  Web.validateSchema({ type: 'message', id: 'pkt.1', content: 'hello' }, message)

  let rejected = false
  try {
    Web.validateSchema({ type: 'message', id: 'pkt.1', content: 'hello', extra: true }, message)
  } catch (err) {
    rejected = err.status === 400
  }
  assert.strictEqual(rejected, true)
})

test('conditional required keywords reject a single bound', () => {
  const bounds = {
    type: 'object',
    properties: { start: { type: 'integer' }, end: { type: 'integer' } },
    allOf: [
      { if: { required: ['start'] }, then: { required: ['end'] } },
      { if: { required: ['end'] }, then: { required: ['start'] } }
    ],
    additionalProperties: false
  }

  Web.validateSchema({ start: 1, end: 5 }, bounds)

  let rejected = false
  try {
    Web.validateSchema({ start: 1 }, bounds)
  } catch (err) {
    rejected = err.status === 400
  }
  assert.strictEqual(rejected, true)
})