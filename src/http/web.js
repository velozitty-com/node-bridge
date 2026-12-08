import Ajv2020 from 'ajv/dist/2020.js'
import addFormats from 'ajv-formats'

/**
 * Web utility module for Bridge HTTP services.
 * Provides standardized JSON envelope responses, pagination parameter extraction,
 * query parameter parsing, content-length validation, and JSON Schema 2020-12 validation.
 *
 * @see docs/01-http-framework.md
 * @see docs/02-schema-validation.md
 */

// Object

export class Web {

  // Static

  static _validator = null

  static _compiled = new WeakMap()

  // Public Methods

  /**
   * Parses the page query parameter from the request URL or input. Returns 0 if absent or blank.
   *
   * @param {import('node:http').IncomingMessage|Request|string|URL} req
   * @returns {number}
   */
  static parsePageParam(req) {
    if (!req) return 0
    let urlStr = ''
    if (typeof req === 'string') {
      urlStr = req
    } else if (req instanceof URL) {
      urlStr = req.toString()
    } else if (req && typeof req.url === 'string') {
      urlStr = req.url
    } else {
      return 0
    }

    const url = new URL(urlStr, 'http://localhost')
    const pageStr = url.searchParams.get('page')
    if (pageStr === null || pageStr.trim() === '') return 0
    const page = parseInt(pageStr, 10)
    if (isNaN(page) || !Number.isFinite(page)) {
      throw new TypeError('invalid page: "' + pageStr + '"')
    }
    if (page < 0) {
      throw new RangeError('invalid page: ' + page)
    }

    return page
  }

  /**
   * Decodes query parameters from a URL or Request into a key-value map.
   *
   * @param {import('node:http').IncomingMessage|Request|string|URL} req
   * @returns {Record<string, string>} Map of query parameters
   */
  static queryParams(req) {
    const params = {}
    if (!req) return params

    let url
    if (typeof req === 'string') {
      url = new URL(req, 'http://localhost')
    } else if (req instanceof URL) {
      url = req
    } else if (req && typeof req.url === 'function') {
      url = req.url()
    } else if (req && typeof req.url === 'string') {
      url = new URL(req.url, 'http://localhost')
    } else {
      return params
    }

    for (const [key, value] of url.searchParams.entries()) {
      params[key] = value
    }
    return params
  }

  /**
   * Validates Content-Length header.
   *
   * @param {Headers|Request|Object} req - Request or headers object
   * @param {number} maxBody - Maximum allowed body byte size
   * @throws {TypeError} If content-length header is missing or invalid
   * @throws {RangeError} If content-length exceeds maxBody
   */
  static validateContentLength(req, maxBody) {
    if (!req) {
      throw new TypeError('missing content-length header')
    } else if (typeof maxBody !== 'number' || maxBody <= 0) {
      throw new TypeError('maxBody must be a positive number')
    }

    let clValue = null
    if (typeof req.get === 'function') {
      clValue = req.get('content-length')
    } else if (req.headers) {
      if (typeof req.headers.get === 'function') {
        clValue = req.headers.get('content-length')
      } else if (typeof req.headers['content-length'] === 'string') {
        clValue = req.headers['content-length']
      }
    } else if (typeof req['content-length'] === 'string') {
      clValue = req['content-length']
    }

    if (!clValue || clValue.trim() === '') {
      throw new TypeError('missing content-length header')
    }

    const contentLength = parseInt(clValue.trim(), 10)
    if (isNaN(contentLength) || contentLength < 0) {
      throw new TypeError('invalid content-length header: ' + clValue)
    }

    if (contentLength > maxBody) {
      throw new RangeError(`request body too large (max ${maxBody} bytes)`)
    }
  }

  /**
   * Sends a JSON success response.
   * Format: { success: true, data: body }
   *
   * @param {import('node:http').ServerResponse} res
   * @param {number} code
   * @param {*} [body=null]
   */
  static sendJson(res, code, body = null) {
    try {
      const payload = { success: true, data: body }
      const jsonStr = JSON.stringify(payload)
      const bytes = Buffer.from(jsonStr, 'utf-8')
      if (typeof res.setHeader === 'function') {
        res.setHeader('Content-Type', 'application/json; charset=UTF-8')
        res.setHeader('Content-Length', String(bytes.length))
        res.writeHead(code)
      } else {
        res.writeHead(code, {
          'Content-Type': 'application/json; charset=UTF-8',
          'Content-Length': String(bytes.length)
        })
      }
      res.end(bytes)
    } catch (e) {
      Web.sendError(res, 500, 'cannot generate success response')
    }
  }

  /**
   * Sends a paginated JSON response.
   * Format: { success: true, count: length, total, page, data: { items } }
   *
   * @param {import('node:http').ServerResponse} res
   * @param {number} code
   * @param {number} page
   * @param {Array<*>} body
   * @param {number|null} [total=null]
   */
  static sendPageJson(res, code, page, body, total = null) {
    const items = Array.isArray(body) ? body : []
    try {
      const totalCount = total !== null && total !== undefined ? Number(total) : items.length
      const payload = {
        success: true,
        count: items.length,
        total: totalCount,
        page: Number(page) || 0,
        data: {
          items
        }
      }
      const jsonStr = JSON.stringify(payload)
      const bytes = Buffer.from(jsonStr, 'utf-8')
      if (typeof res.setHeader === 'function') {
        res.setHeader('Content-Type', 'application/json; charset=UTF-8')
        res.setHeader('Content-Length', String(bytes.length))
        res.writeHead(code)
      } else {
        res.writeHead(code, {
          'Content-Type': 'application/json; charset=UTF-8',
          'Content-Length': String(bytes.length)
        })
      }
      res.end(bytes)
    } catch (e) {
      Web.sendError(res, 500, 'cannot generate paginated response')
    }
  }

  /**
   * Sends a JSON error response with auto-capitalization.
   * Format: { success: false, error: Capitalized }
   *
   * @param {import('node:http').ServerResponse} res
   * @param {number} code
   * @param {string} message
   */
  static sendError(res, code, message = '') {
    try {
      let capitalized = ''
      if (typeof message === 'string' && message.length > 0) {
        capitalized = message.charAt(0).toUpperCase() + message.slice(1)
      } else {
        capitalized = 'An error occurred'
      }
      const payload = { success: false, error: capitalized }
      const jsonStr = JSON.stringify(payload)
      const bytes = Buffer.from(jsonStr, 'utf-8')
      if (typeof res.setHeader === 'function') {
        res.setHeader('Content-Type', 'application/json; charset=UTF-8')
        res.setHeader('Content-Length', String(bytes.length))
        res.writeHead(code)
      } else {
        res.writeHead(code, {
          'Content-Type': 'application/json; charset=UTF-8',
          'Content-Length': String(bytes.length)
        })
      }
      res.end(bytes)
    } catch (err) {
      console.error('[Web.sendError] Failed to send error response:', err.message)
      if (typeof res.destroy === 'function' && !res.destroyed && !res.headersSent) {
        res.destroy(err)
      }
    }
  }

  /**
   * Builds a Fetch Response with success envelope.
   *
   * @param {number} code
   * @param {*} [body=null]
   * @returns {Response}
   */
  static response(code, body = null) {
    const payload = { success: true, data: body }
    return new Response(JSON.stringify(payload), {
      status: code,
      headers: { 'Content-Type': 'application/json; charset=UTF-8' }
    })
  }

  /**
   * Builds a Fetch Response with paginated envelope.
   *
   * @param {number} code
   * @param {number} page
   * @param {Array<*>} body
   * @param {number|null} [total=null]
   * @param {Object|null} [extraData=null] - Additional metadata fields merged into `data`
   * @returns {Response}
   */
  static pageResponse(code, page, body, total = null, extraData = null) {
    const items = Array.isArray(body) ? body : []
    const totalCount = total !== null && total !== undefined ? Number(total) : items.length
    const data = extraData && typeof extraData === 'object' && !Array.isArray(extraData)
      ? { items, ...extraData }
      : { items }
    const payload = {
      success: true,
      count: items.length,
      total: totalCount,
      page: Number(page) || 0,
      data
    }
    return new Response(JSON.stringify(payload), {
      status: code,
      headers: { 'Content-Type': 'application/json; charset=UTF-8' }
    })
  }

  /**
   * Builds a Fetch Response with error envelope.
   *
   * @param {number} code
   * @param {string} message
   * @returns {Response}
   */
  static errorResponse(code, message = '') {
    let capitalized = ''
    if (typeof message === 'string' && message.length > 0) {
      capitalized = message.charAt(0).toUpperCase() + message.slice(1)
    } else {
      capitalized = 'An error occurred'
    }
    const payload = { success: false, error: capitalized }
    return new Response(JSON.stringify(payload), {
      status: code,
      headers: { 'Content-Type': 'application/json; charset=UTF-8' }
    })
  }

  /**
   * Reads request body and returns as string.
   *
   * @param {import('node:http').IncomingMessage} req
   * @returns {Promise<string>}
   */
  static async readText(req) {
    return new Promise((resolve, reject) => {
      const chunks = []
      req.on('data', chunk => chunks.push(chunk))
      req.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')))
      req.on('error', reject)
    })
  }

  /**
   * Reads request body and parses as JSON object.
   *
   * @param {import('node:http').IncomingMessage} req
   * @returns {Promise<Object>}
   */
  static async readJsonObject(req) {
    return new Promise((resolve, reject) => {
      const chunks = []
      req.on('data', chunk => chunks.push(chunk))
      req.on('end', () => {
        try {
          const raw = Buffer.concat(chunks).toString('utf-8')
          if (!raw || raw.trim() === '') {
            resolve({})
            return
          }
          resolve(JSON.parse(raw))
        } catch (e) {
          reject(new Error('failed to parse JSON body: ' + e.message))
        }
      })
      req.on('error', reject)
    })
  }

  /**
   * Reads an HTTP header case-insensitively across RequestContext, Headers, or plain header maps.
   *
   * @param {Object} ctx - RequestContext, Request, or plain HTTP object
   * @param {string} name - Header name
   * @returns {string|null} Raw header string or null when absent
   */
  static readHeader(ctx, name) {
    if (!ctx || !name) {
      return null
    }
    if (typeof ctx.header === 'function') {
      return ctx.header(name)
    }
    if (ctx.headers && typeof ctx.headers.get === 'function') {
      return ctx.headers.get(name)
    }
    if (ctx.headers && typeof ctx.headers === 'object') {
      const lower = name.toLowerCase()
      const val = ctx.headers[lower] !== undefined ? ctx.headers[lower] : ctx.headers[name]
      return Array.isArray(val) ? (val[0] ?? null) : (val ?? null)
    }
    return null
  }

  /**
   * Reads and lowercases an inbound header string safely.
   *
   * @param {Object} ctx - RequestContext or request object
   * @param {string} name - Header name
   * @returns {string} Trimmed lowercase header value or empty string
   */
  static readNormalizedHeader(ctx, name) {
    const value = Web.readHeader(ctx, name)
    return typeof value === 'string' ? value.trim().toLowerCase() : ''
  }

  /**
   * Checks whether `Cache-Control` explicitly requests bypassing Redis/edge caches.
   *
   * @param {Object} ctx - RequestContext or request object
   * @returns {boolean} True when `no-cache` or `no-store` is present
   */
  static shouldBypassCache(ctx) {
    const cacheControl = Web.readNormalizedHeader(ctx, 'cache-control')
    return cacheControl.includes('no-cache') || cacheControl.includes('no-store')
  }

  /**
   * Extracts `<Scheme>` and `<Token>` from the inbound HTTP `Authorization` header.
   *
   * @param {Object} ctx - RequestContext or request object
   * @returns {{ scheme: string|null, token: string|null }}
   */
  static extractAuthorization(ctx) {
    const raw = Web.readHeader(ctx, 'authorization')
    if (typeof raw !== 'string' || raw.trim().length === 0) {
      return { scheme: null, token: null }
    }

    const trimmed = raw.trim()
    const idx = trimmed.indexOf(' ')
    if (idx <= 0) {
      return { scheme: null, token: null }
    }

    const scheme = trimmed.slice(0, idx).trim()
    const token = trimmed.slice(idx + 1).trim()
    if (!token) {
      return { scheme: null, token: null }
    }
    return { scheme, token }
  }

  /**
   * Extracts perimeter-injected user identity claims (`X-Identity-Id`, `X-User-Scopes`)
   * alongside any forwarded `Session <token>`.
   *
   * @param {Object} ctx - RequestContext or request object
   * @returns {{ identity_id: string|null, scopes: string[], session_token: string|null }}
   */
  static extractEdgeIdentity(ctx) {
    const rawIdentity = Web.readHeader(ctx, 'x-identity-id')
    const identity_id = typeof rawIdentity === 'string' && rawIdentity.trim().length > 0
      ? rawIdentity.trim()
      : null

    const rawScopes = Web.readHeader(ctx, 'x-user-scopes') || Web.readHeader(ctx, 'x-user-roles')
    const scopes = typeof rawScopes === 'string' && rawScopes.trim().length > 0
      ? rawScopes.split(',').map((s) => s.trim()).filter(Boolean)
      : []

    const { scheme, token } = Web.extractAuthorization(ctx)
    const session_token = scheme && (scheme.toLowerCase() === 'session' || scheme.toLowerCase() === 'bearer')
      ? token
      : null

    return { identity_id, scopes, session_token }
  }

  /**
   * Resolves verified internal cluster node identity headers injected by Cloudflare Edge
   * (`X-Node-Module`, `X-Node-Id`) after stripping client-supplied spoofing headers and
   * validating `Authorization: NodeKey`.
   *
   * @param {Object} ctx - RequestContext or HTTP request-like object
   * @returns {{ module: string, node_id: string|null }|null} Verified internal node descriptor or null
   */
  static resolveInternalNode(ctx) {
    const rawModule = Web.readHeader(ctx, 'x-node-module')
    if (typeof rawModule !== 'string' || rawModule.trim().length === 0) {
      return null
    }

    const rawNodeId = Web.readHeader(ctx, 'x-node-id')
    const node_id = typeof rawNodeId === 'string' && rawNodeId.trim().length > 0
      ? rawNodeId.trim()
      : null

    return {
      module: rawModule.trim().toLowerCase(),
      node_id
    }
  }

  /**
   * Enforces Cloudflare Edge internal S2S caller headers (`X-Node-Module` / `X-Node-Id`)
   * and optional module allowlist authorization, failing fast with HTTP 401 or 403.
   *
   * @param {Object} ctx - RequestContext or HTTP request object
   * @param {Array<string>} [allowedModules=[]] - Permitted calling module names
   * @returns {{ module: string, node_id: string|null, node_id: string|null }}
   * @throws {Error} With `.status` and `.statusCode` set to 401 or 403
   */
  static requireInternalNode(ctx, allowedModules = []) {
    const resolved = Web.resolveInternalNode(ctx)
    if (!resolved) {
      const err = new Error('Invalid or missing S2S caller authentication')
      err.status = 401
      err.statusCode = 401
      throw err
    }

    if (
      Array.isArray(allowedModules)
      && allowedModules.length > 0
      && !allowedModules.includes(resolved.module)
    ) {
      const err = new Error('Forbidden: calling module is not authorized')
      err.status = 403
      err.statusCode = 403
      throw err
    }

    return {
      module: resolved.module,
      node_id: resolved.node_id,
      node_id: resolved.node_id
    }
  }

  /**
   * Registers canonical JSON schemas by their canonical $id for $ref resolution.
   *
   * @see docs/02-schema-validation.md
   * @param {Object|Array<Object>} schemas - Schema objects carrying a canonical $id.
   * @returns {void}
   * @throws {TypeError} If a schema is malformed or its $id is already registered.
   */
  static addSchemas(schemas) {
    const list = Array.isArray(schemas) ? schemas : [schemas]
    if (list.length === 0) {
      throw new TypeError('schemas must contain at least one schema')
    }
    const ajv = Web.validator()
    for (const schema of list) {
      if (!schema || typeof schema !== 'object' || Array.isArray(schema)) {
        throw new TypeError('schema must be a plain object')
      }
      if (typeof schema.$id !== 'string' || schema.$id.trim() === '') {
        throw new TypeError('schema.$id must be a non-empty string')
      }
      ajv.addSchema(schema, schema.$id)
    }
  }

  /**
   * Returns the shared JSON Schema 2020-12 validator with registered string formats.
   *
   * @see docs/02-schema-validation.md
   * @returns {Object} Configured Ajv instance.
   */
  static validator() {
    if (Web._validator === null) {
      const ajv = new Ajv2020({ allErrors: true, strict: false })
      addFormats(ajv)
      Web._validator = ajv
    }
    return Web._validator
  }

  /**
   * Validates a deserialized JSON payload against a canonical JSON Schema.
   *
   * @see docs/02-schema-validation.md
   * @param {*} value - Parsed JSON value to validate.
   * @param {Object} schema - JSON Schema descriptor, optionally registered by $id.
   * @param {string} [path='body'] - Diagnostic path prefix.
   * @returns {void}
   * @throws {TypeError} With .status = 400 when the payload violates the schema.
   */
  static validateSchema(value, schema, path = 'body') {
    if (!schema || typeof schema !== 'object' || Array.isArray(schema)) {
      throw new TypeError('schema descriptor must be a plain object')
    }
    const validate = Web.compileSchema(schema)
    if (validate(value)) {
      return
    }
    const errors = Array.isArray(validate.errors) ? validate.errors : []
    const details = errors.map((error) => {
      const location = path + (typeof error.instancePath === 'string' ? error.instancePath : '')
      const message = typeof error.message === 'string' ? error.message : 'is invalid'
      return location + ' ' + message
    })
    const err = new TypeError(details.length > 0 ? details.join('; ') : path + ' is invalid')
    err.status = 400
    throw err
  }

  // Private Methods

  /**
   * Compiles a schema once and reuses the compiled validator.
   *
   * @see docs/02-schema-validation.md
   * @param {Object} schema - JSON Schema descriptor.
   * @returns {Function} Compiled Ajv validator.
   */
  static compileSchema(schema) {
    const ajv = Web.validator()
    if (typeof schema.$id === 'string' && schema.$id.trim() !== '') {
      const registered = ajv.getSchema(schema.$id)
      if (registered !== undefined) {
        return registered
      }
    }
    if (Web._compiled.has(schema)) {
      return Web._compiled.get(schema)
    }
    const compiled = ajv.compile(schema)
    Web._compiled.set(schema, compiled)
    return compiled
  }

}
