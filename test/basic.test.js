import { test, expect } from 'bun:test'
import { Router, Web } from '../src/http/index.js'
import { composeNode, formatRoutesFromRouter, createDevNodeGrant } from '../src/node/index.js'

test('router handles GET and params', async () => {
  const r = new Router()
  r.get('/items/{id}', (ctx) => Web.response(200, { id: ctx.params().id }))
  const res = await r.dispatch(new Request('http://localhost/items/42'))
  expect(res.status).toBe(200)
  const body = await res.json()
  expect(body.data.id).toBe('42')
})

test('request schema validation fails fast', async () => {
  const r = new Router()
  r.post('/items', (ctx) => Web.response(201, { ok: true }), [201], {
    requestSchema: { type: 'object', required: ['name'], properties: { name: { type: 'string', minLength: 1 } }, additionalProperties: false }
  })
  const res = await r.dispatch(new Request('http://localhost/items', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({}) }))
  expect(res.status).toBe(400)
})

test('request schema validation passes', async () => {
  const r = new Router()
  r.post('/items', (ctx) => Web.response(201, { ok: true }), [201], {
    requestSchema: { type: 'object', required: ['name'], properties: { name: { type: 'string', minLength: 1 } }, additionalProperties: false }
  })
  const res = await r.dispatch(new Request('http://localhost/items', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'x' }) }))
  expect(res.status).toBe(201)
})

test('composeNode returns manifest and grant', () => {
  const r = new Router()
  r.get('/items/{id}', (ctx) => Web.response(200, { id: ctx.params().id }))
  const node = composeNode({ module: 'items', router: r, port: 3001 })
  expect(node.module).toBe('items')
  expect(node.internalOrigin).toContain('items')
  expect(node.grant.startsWith('ngr.')).toBe(true)
  expect(Array.isArray(node.routes)).toBe(true)
  expect(node.routes.length).toBe(1)
  expect(typeof node.start).toBe('function')
  expect(typeof node.stop).toBe('function')
})

test('response schema validation fails', async () => {
  const r = new Router()
  r.get('/items', () => Web.response(200, { id: 123 }), [200], {
    responseSchema: { type: 'object', required: ['id'], properties: { id: { type: 'string' } } }
  })
  const res = await r.dispatch(new Request('http://localhost/items'))
  expect(res.status).toBe(500)
})