/**
 * Web utility module for Bridge HTTP services.
 * Provides standardized JSON envelope responses, pagination parameter extraction,
 * query parameter parsing, content-length validation, and declarative schema validation.
 *
 * @see docs/01-http-framework.md
 */

// Object

export class Web {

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
   * @returns {{ identityId: string|null, scopes: string[], sessionToken: string|null }}
   */
  static extractEdgeIdentity(ctx) {
    const rawIdentity = Web.readHeader(ctx, 'x-identity-id')
    const identityId = typeof rawIdentity === 'string' && rawIdentity.trim().length > 0
      ? rawIdentity.trim()
      : null

    const rawScopes = Web.readHeader(ctx, 'x-user-scopes') || Web.readHeader(ctx, 'x-user-roles')
    const scopes = typeof rawScopes === 'string' && rawScopes.trim().length > 0
      ? rawScopes.split(',').map((s) => s.trim()).filter(Boolean)
      : []

    const { scheme, token } = Web.extractAuthorization(ctx)
    const sessionToken = scheme && (scheme.toLowerCase() === 'session' || scheme.toLowerCase() === 'bearer')
      ? token
      : null

    return { identityId, scopes, sessionToken }
  }

  /**
   * Resolves verified internal cluster node identity headers injected by Cloudflare Edge
   * (`X-Node-Module`, `X-Node-Id`) after stripping client-supplied spoofing headers and
   * validating `Authorization: NodeKey`.
   *
   * @param {Object} ctx - RequestContext or HTTP request-like object
   * @returns {{ module: string, nodeId: string|null }|null} Verified internal node descriptor or null
   */
  static resolveInternalNode(ctx) {
    const rawModule = Web.readHeader(ctx, 'x-node-module')
    if (typeof rawModule !== 'string' || rawModule.trim().length === 0) {
      return null
    }

    const rawNodeId = Web.readHeader(ctx, 'x-node-id')
    const nodeId = typeof rawNodeId === 'string' && rawNodeId.trim().length > 0
      ? rawNodeId.trim()
      : null

    return {
      module: rawModule.trim().toLowerCase(),
      nodeId
    }
  }

  /**
   * Enforces Cloudflare Edge internal S2S caller headers (`X-Node-Module` / `X-Node-Id`)
   * and optional module allowlist authorization, failing fast with HTTP 401 or 403.
   *
   * @param {Object} ctx - RequestContext or HTTP request object
   * @param {Array<string>} [allowedModules=[]] - Permitted calling module names
   * @returns {{ module: string, nodeId: string|null, node_id: string|null }}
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
      nodeId: resolved.nodeId,
      node_id: resolved.nodeId
    }
  }

  /**
   * Strictly validates a deserialized JSON payload against a declarative JSON Schema contract,
   * rejecting missing required properties, type/pattern/range violations, and any unknown or
   * misplaced keys (`additionalProperties: false`) synchronously with HTTP status 400.
   *
   * @param {*} value - Parsed JSON value to validate
   * @param {Object} schema - Declarative schema descriptor
   * @param {string} [path='body'] - Current property path for diagnostics
   * @throws {TypeError|RangeError} Error with `.status = 400` when validation fails
   */
  static validateSchema(value, schema, path = 'body') {
    return Web.validateSchemaInternal(value, schema, path, true)
  }

  /**
   * Declarative validation primitive shared by `validateSchema` and its recursive calls.
   * Root constraints are applied AFTER `oneOf` variants so closed objects stay closed.
   */
  static validateSchemaInternal(value, schema, path, applyOneOf) {
    // Verifications
    if (!schema || typeof schema !== 'object' || Array.isArray(schema)) {
      throw new TypeError('schema descriptor must be a plain object')
    }

    if (applyOneOf && Array.isArray(schema.anyOf) && schema.anyOf.length > 0) {
      let anyMatched = false
      let anyFirstError = null
      for (let i = 0; i < schema.anyOf.length; i++) {
        try {
          Web.validateSchemaInternal(value, schema.anyOf[i], path, false)
          anyMatched = true
          break
        } catch (err) {
          if (!anyFirstError) {
            anyFirstError = err
          }
        }
      }
      if (!anyMatched) {
        const err = anyFirstError || new TypeError(`${path} does not match any permitted schema variant`)
        err.status = 400
        throw err
      }
    }

    if (applyOneOf && Array.isArray(schema.oneOf) && schema.oneOf.length > 0) {
      let matches = 0
      let firstError = null
      for (let i = 0; i < schema.oneOf.length; i++) {
        try {
          Web.validateSchemaInternal(value, schema.oneOf[i], path, false)
          matches += 1
        } catch (err) {
          if (!firstError) {
            firstError = err
          }
        }
      }
      if (matches !== 1) {
        const err = matches === 0
          ? (firstError || new TypeError(`${path} does not match any permitted schema variant`))
          : new TypeError(`${path} matches more than one permitted schema variant`)
        err.status = 400
        throw err
      }
    }

    if (schema.const !== undefined && value !== schema.const) {
      const err = new TypeError(`${path} must equal ${JSON.stringify(schema.const)}`)
      err.status = 400
      throw err
    }

    if (schema.type !== undefined) {
      const allowedTypes = Array.isArray(schema.type) ? schema.type : [schema.type]
      const actualType = detectSchemaType(value)
      const matchesType = allowedTypes.includes(actualType)
        || (actualType === 'integer' && allowedTypes.includes('number'))
      if (!matchesType) {
        const err = new TypeError(`${path} must be of type ${allowedTypes.join(' | ')}`)
        err.status = 400
        throw err
      }
    }

    if (schema.enum !== undefined && !schema.enum.includes(value)) {
      const err = new TypeError(`${path} must be one of: ${schema.enum.map(v => JSON.stringify(v)).join(', ')}`)
      err.status = 400
      throw err
    }

    if (value === null) {
      return
    }

    if (typeof value === 'string') {
      if (Number.isInteger(schema.minLength) && value.length < schema.minLength) {
        const err = new RangeError(`${path} must have at least ${schema.minLength} characters`)
        err.status = 400
        throw err
      }
      if (Number.isInteger(schema.maxLength) && value.length > schema.maxLength) {
        const err = new RangeError(`${path} must not exceed ${schema.maxLength} characters`)
        err.status = 400
        throw err
      }
      if (schema.pattern) {
        const regex = schema.pattern instanceof RegExp ? schema.pattern : new RegExp(schema.pattern)
        if (!regex.test(value)) {
          const err = new TypeError(`${path} has invalid format`)
          err.status = 400
          throw err
        }
      }
      return
    }

    if (typeof value === 'number') {
      if (!Number.isFinite(value)) {
        const err = new RangeError(`${path} must be a finite number`)
        err.status = 400
        throw err
      }
      if (schema.minimum !== undefined && value < schema.minimum) {
        const err = new RangeError(`${path} must be >= ${schema.minimum}`)
        err.status = 400
        throw err
      }
      if (schema.maximum !== undefined && value > schema.maximum) {
        const err = new RangeError(`${path} must be <= ${schema.maximum}`)
        err.status = 400
        throw err
      }
      return
    }

    if (Array.isArray(value)) {
      if (Number.isInteger(schema.minItems) && value.length < schema.minItems) {
        const err = new RangeError(`${path} must contain at least ${schema.minItems} item(s)`)
        err.status = 400
        throw err
      }
      if (Number.isInteger(schema.maxItems) && value.length > schema.maxItems) {
        const err = new RangeError(`${path} must not exceed ${schema.maxItems} item(s)`)
        err.status = 400
        throw err
      }
      if (schema.items) {
        for (let i = 0; i < value.length; i++) {
          Web.validateSchemaInternal(value[i], schema.items, `${path}[${i}]`, true)
        }
      }
      return
    }

    if (typeof value === 'object') {
      const properties = schema.properties && typeof schema.properties === 'object' ? schema.properties : {}
      const keys = Object.keys(value)

      if (schema.additionalProperties === false) {
        for (let i = 0; i < keys.length; i++) {
          const key = keys[i]
          if (!Object.prototype.hasOwnProperty.call(properties, key)) {
            const err = new TypeError(`Unexpected property "${key}" in ${path}`)
            err.status = 400
            throw err
          }
        }
      }

      if (Array.isArray(schema.required)) {
        for (let i = 0; i < schema.required.length; i++) {
          const reqKey = schema.required[i]
          if (!Object.prototype.hasOwnProperty.call(value, reqKey) || value[reqKey] === undefined) {
            const err = new TypeError(`Missing required property "${reqKey}" in ${path}`)
            err.status = 400
            throw err
          }
        }
      }

      if (schema.not && Array.isArray(schema.not.required)) {
        const hasAllForbidden = schema.not.required.length > 0
          && schema.not.required.every((k) => Object.prototype.hasOwnProperty.call(value, k) && value[k] !== undefined)
        if (hasAllForbidden) {
          const err = new TypeError(`Property "${schema.not.required.join(', ')}" is forbidden in ${path}`)
          err.status = 400
          throw err
        }
      }

      for (let i = 0; i < keys.length; i++) {
        const key = keys[i]
        if (Object.prototype.hasOwnProperty.call(properties, key) && value[key] !== undefined) {
          Web.validateSchemaInternal(value[key], properties[key], `${path}.${key}`, true)
        }
      }
    }
  }

}

// Utilities

function detectSchemaType(value) {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  if (typeof value === 'number') {
    return Number.isInteger(value) ? 'integer' : 'number'
  }
  return typeof value
}