/**
 * Lightweight HTTP Router and Request Context for Bridge services.
 * Dispatches standard Web Requests against registered route handlers with
 * middleware composition, wildcard path capture, and optional request/response
 * schema validation (fail-fast).
 *
 * @see docs/01-http-framework.md
 */

import { Web } from './web.js'
import { RateLimit, RateLimitException } from './ratelimit.js'

// Static

/**
 * Maps a route path into a safe name token.
 *
 * @param {string} path - Route path pattern
 * @returns {string} Normalized token
 */
function normalisePathForName(path) {
  const trimmed = path.replace(/^\/+|\/+$/g, '').replace(/[\*\{\}\+]/g, 'wild').replace(/[\/\-]/g, '_')
  return trimmed.length === 0 ? 'root' : trimmed
}

/**
 * Builds a JSON error response from an Error instance.
 *
 * @param {Error} err - Captured error
 * @returns {Response} Web Response instance
 */
function errorResponse(err) {
  const status = typeof err.status === 'number' && err.status >= 400 && err.status <= 599 ? err.status : 500
  const headers = {
    'content-type': 'application/json; charset=utf-8'
  }
  if (err.name === 'RateLimitException' || err instanceof RateLimitException || status === 429) {
    const retry_after = typeof err.retry_after === 'number' && err.retry_after > 0 ? err.retry_after : 60
    headers['retry-after'] = String(retry_after)
    headers['ratelimit-remaining'] = '0'
  }
  const body = JSON.stringify({
    success: false,
    error: err.message || String(err),
    ...(err.identity_id ? { identity_id: err.identity_id } : {}),
    ...(err.code ? { code: err.code } : {})
  })
  return new Response(body, {
    status,
    headers
  })
}

/**
 * Composes an array of middleware functions into a single dispatch chain.
 *
 * @param {Array<Function>} list - Middleware array
 * @returns {Function} Composed chain function
 */
function composeChain(list) {
  return async (ctx, finalHandler) => {
    let index = 0
    const dispatch = async () => {
      if (index >= list.length) {
        return await finalHandler()
      }
      const mw = list[index++]
      return await mw(ctx, dispatch)
    }
    return await dispatch()
  }
}

/**
 * Compiles a route pattern into a matcher function returning null or a parameters map.
 *
 * @param {string} path - Route path pattern
 * @returns {Function} Matcher function (pathname) => Record<string, string>|null
 * @throws {TypeError} If path uses forbidden ':' parameter syntax or malformed braces
 */
function compilePath(path) {
  const segments = path.split('/')
  if (segments.some((seg) => seg.startsWith(':'))) {
    throw new TypeError(`route path '${path}' contains illegal ':' parameter syntax; use '{param}' instead`)
  }

  if (path === '/') {
    return (pathname) => (pathname === '/' ? {} : null)
  }

  if (path.endsWith('/*')) {
    const prefix = path.slice(0, -2)
    return (pathname) => {
      if (pathname === prefix) {
        return { trailing: '' }
      } else if (pathname.startsWith(prefix + '/')) {
        return { trailing: pathname.substring(prefix.length + 1) }
      }
      return null
    }
  }

  if (path.endsWith('/{+path}')) {
    const prefix = path.slice(0, -8)
    if (prefix.includes('{') || prefix.includes('}')) {
      throw new TypeError(`route path '${path}' cannot mix parameter braces before '/{+path}'`)
    }
    return (pathname) => {
      if (pathname === prefix) {
        return { trailing: '' }
      } else if (pathname.startsWith(prefix + '/')) {
        return { trailing: pathname.substring(prefix.length + 1) }
      }
      return null
    }
  }

  if (path.endsWith('*')) {
    const prefix = path.slice(0, -1)
    return (pathname) => {
      if (pathname.startsWith(prefix)) {
        return { trailing: pathname.substring(prefix.length) }
      }
      return null
    }
  }

  if (path.includes('{') || path.includes('}')) {
    for (const seg of segments) {
      if ((seg.includes('{') || seg.includes('}')) && !/^\{[a-zA-Z_][a-zA-Z0-9_]*\}$/.test(seg)) {
        throw new TypeError(`route path '${path}' contains invalid parameter segment '${seg}'; use '{param}' or trailing '/{+path}'`)
      }
    }
    return (pathname) => {
      const incomingSegments = pathname.split('/')
      if (segments.length !== incomingSegments.length) {
        return null
      }
      const params = {}
      for (let i = 0; i < segments.length; i++) {
        const pSeg = segments[i]
        const iSeg = incomingSegments[i]
        if (pSeg.startsWith('{') && pSeg.endsWith('}')) {
          if (iSeg.length === 0) {
            return null
          }
          params[pSeg.slice(1, -1)] = decodeURIComponent(iSeg)
        } else if (pSeg !== iSeg) {
          return null
        }
      }
      return params
    }
  }

  return (pathname) => (pathname === path ? {} : null)
}

// Object

export class Router {

  // Object

  constructor(options = {}) {
    // Verifications
    this.routes = []
    this.middleware = []
    this.serveStatic = options && options.serveStatic !== false
  }

  // Public Methods

  /**
   * Registers a middleware function executed on every inbound request.
   *
   * @param {Function} mw - Middleware function (ctx, next) => Promise<Response>
   * @returns {Router} Current router instance for chaining
   */
  use(mw) {
    if (typeof mw !== 'function') {
      throw new TypeError('middleware must be a function')
    }
    this.middleware.push(mw)
    return this
  }

  /**
   * Registers a route handler for a given HTTP method and path pattern.
   *
   * Optional `options.request_schema` and `options.response_schema` enable fail-fast
   * validation of JSON request and response bodies.
   *
   * @param {string} method - HTTP method
   * @param {string} path - Path pattern
   * @param {Function} handler - Request handler (ctx) => Promise<Response>
   * @param {number[]} [successCodes=[200]] - Declared successful HTTP status codes
   * @param {Object} [options={}] - Route configuration options
   * @returns {Router} Current router instance for chaining
   */
  register(method, path, handler, successCodes = [200], options = {}) {
    // Verifications
    if (!method || typeof method !== 'string') {
      throw new TypeError('method must be a non-empty string')
    } else if (!path || typeof path !== 'string') {
      throw new TypeError('path must be a non-empty string')
    } else if (typeof handler !== 'function') {
      throw new TypeError('handler must be a function')
    } else if (!Array.isArray(successCodes) || successCodes.length === 0) {
      throw new TypeError('successCodes must be a non-empty array of numbers')
    } else if (options && typeof options !== 'object') {
      throw new TypeError('options must be an object')
    }

    const normalizedMethod = method.toUpperCase()
    const routeType = options.type !== undefined ? options.type : (path.startsWith('/api') ? 'api' : 'ui')
    const routeEntry = {
      method: normalizedMethod,
      path,
      handler,
      successCodes,
      compiled: compilePath(path),
      subdomain: options.subdomain !== undefined ? options.subdomain : null,
      access: options.access !== undefined ? options.access : null,
      type: routeType,
      is_default_static: Boolean(options.is_default_static),
      request_schema: options.request_schema || null,
      response_schema: options.response_schema || null
    }

    const existingDefaultIdx = this.routes.findIndex(
      (r) => r.is_default_static && r.method === normalizedMethod && r.path === path
    )
    if (existingDefaultIdx !== -1) {
      this.routes[existingDefaultIdx] = routeEntry
    } else {
      this.routes.push(routeEntry)
    }
    return this
  }

  get(path, handler, successCodes = [200], options = {}) {
    if (successCodes && !Array.isArray(successCodes) && typeof successCodes === 'object') {
      options = successCodes
      successCodes = [200]
    }
    return this.register('GET', path, handler, successCodes, options)
  }

  post(path, handler, successCodes = [200, 201], options = {}) {
    if (successCodes && !Array.isArray(successCodes) && typeof successCodes === 'object') {
      options = successCodes
      successCodes = [200, 201]
    }
    return this.register('POST', path, handler, successCodes, options)
  }

  put(path, handler, successCodes = [200, 204], options = {}) {
    if (successCodes && !Array.isArray(successCodes) && typeof successCodes === 'object') {
      options = successCodes
      successCodes = [200, 204]
    }
    return this.register('PUT', path, handler, successCodes, options)
  }

  patch(path, handler, successCodes = [200, 204], options = {}) {
    if (successCodes && !Array.isArray(successCodes) && typeof successCodes === 'object') {
      options = successCodes
      successCodes = [200, 204]
    }
    return this.register('PATCH', path, handler, successCodes, options)
  }

  delete(path, handler, successCodes = [200, 204], options = {}) {
    if (successCodes && !Array.isArray(successCodes) && typeof successCodes === 'object') {
      options = successCodes
      successCodes = [200, 204]
    }
    return this.register('DELETE', path, handler, successCodes, options)
  }

  head(path, handler, successCodes = [200], options = {}) {
    if (successCodes && !Array.isArray(successCodes) && typeof successCodes === 'object') {
      options = successCodes
      successCodes = [200]
    }
    return this.register('HEAD', path, handler, successCodes, options)
  }

  /**
   * Dispatches a Web Request against all registered routes and middlewares.
   *
   * @param {Request} request - Inbound Web Request
   * @returns {Promise<Response>} Web Response produced by matched handler or error
   */
  async dispatch(request) {
    const requestUrl = new URL(request.url)
    const context = new RequestContext(request, requestUrl)
    const chain = composeChain(this.middleware)

    try {
      let response = await chain(context, () => this.invokeRoute(context))
      if (response === undefined || response === null) {
        response = new Response(null, { status: 204 })
      }
      if (context.rateLimitCostValue() !== null) {
        RateLimit.apply(response, context.rateLimitCostValue(), context.isRateLimitRoute())
      }
      return response
    } catch (err) {
      const response = errorResponse(err)
      if (context.rateLimitCostValue() !== null) {
        RateLimit.apply(response, context.rateLimitCostValue(), context.isRateLimitRoute())
      }
      return response
    }
  }

  // Private Methods

  /**
   * Evaluates candidate routes matching the request pathname and invokes the handler.
   *
   * @param {RequestContext} context - Current request context
   * @returns {Promise<Response>} Upstream handler response
   */
  async invokeRoute(context) {
    const matching = this.findMatchingRoutes(context)
    if (matching.length === 0) {
      return new Response('not found', {
        status: 404,
        headers: { 'content-type': 'text/plain; charset=utf-8' }
      })
    }

    const allowMethods = matching.map((entry) => entry.method).join(', ')
    for (const entry of matching) {
      if (entry.method === 'ALL' || entry.method === context.method()) {
        const params = entry.compiled(context.pathname())
        context.setParams(params || {})

        // Fail-fast request schema validation
        if (entry.request_schema) {
          let body
          try {
            body = await context.json()
          } catch (err) {
            const e = new Error('invalid request body: ' + (err.message || err))
            e.status = 400
            throw e
          }
          try {
            Web.validateSchema(body, entry.request_schema)
          } catch (err) {
            const e = new Error(err.message || 'request body validation failed')
            e.status = err.status || 400
            throw e
          }
          context.setState('validatedBody', body)
        }

        const response = await entry.handler(context)
        let finalResponse = response === undefined || response === null
          ? new Response(null, { status: 204 })
          : response

        // Fail-fast response schema validation
        if (entry.response_schema && finalResponse instanceof Response) {
          try {
            const clone = finalResponse.clone()
            const text = await clone.text()
            if (text && text.trim().length > 0) {
              const parsed = JSON.parse(text)
              // Unwrap common envelope { success, data }
              const candidate = parsed && typeof parsed === 'object' && 'data' in parsed ? parsed.data : parsed
              Web.validateSchema(candidate, entry.response_schema)
            }
          } catch (err) {
            const e = new Error('response body validation failed: ' + (err.message || err))
            e.status = 500
            throw e
          }
        }

        return finalResponse
      }
    }

    return new Response('405 method not allowed: allowed methods are ' + allowMethods, {
      status: 405,
      headers: {
        'allow': allowMethods,
        'content-type': 'text/plain; charset=utf-8'
      }
    })
  }

  /**
   * Filters routes matching the current pathname.
   *
   * @param {RequestContext} context - Request context
   * @returns {Array<Object>} Matching route entries
   */
  findMatchingRoutes(context) {
    const matches = []
    for (const entry of this.routes) {
      if (entry.compiled(context.pathname()) === null) {
        continue
      }
      if (entry.method === context.method() || entry.method === 'ALL') {
        return [entry]
      }
      matches.push(entry)
    }
    return matches
  }

}



export class RequestContext {

  // Object

  constructor(request, url) {
    // Verifications
    if (!request) {
      throw new TypeError('request must be provided')
    } else if (!url) {
      throw new TypeError('url must be provided')
    }

    this.rawRequest = request
    this.rawUrl = url
    this.httpMethod = (request.method || 'GET').toUpperCase()
    this.path = url.pathname
    this.routeParams = {}
    this.contextState = {}
    this.rateLimitCost = null
    this.rateLimitPerRoute = false
    this._jsonBody = undefined
    this._textBody = undefined
  }

  // Public Methods

  request() {
    return this.rawRequest
  }

  url() {
    return this.rawUrl
  }

  method() {
    return this.httpMethod
  }

  pathname() {
    return this.path
  }

  params() {
    return this.routeParams
  }

  setParams(params) {
    this.routeParams = params || {}
  }

  setState(key, value) {
    this.contextState[key] = value
  }

  state(key) {
    return this.contextState[key]
  }

  header(name) {
    return this.rawRequest.headers.get(name)
  }

  clientIp() {
    const cfIp = this.header('cf-connecting-ip')
    if (cfIp && cfIp.trim().length > 0) {
      return cfIp.trim()
    }
    const forwarded = this.header('x-forwarded-for')
    if (forwarded) {
      const parts = forwarded.split(',')
      if (parts.length > 0 && parts[0].trim().length > 0) {
        return parts[0].trim()
      }
    }
    return null
  }

  async json() {
    if (this._jsonBody !== undefined) {
      return this._jsonBody
    }
    const text = await this.text()
    if (!text || text.trim() === '') {
      this._jsonBody = {}
      return this._jsonBody
    }
    this._jsonBody = JSON.parse(text)
    return this._jsonBody
  }

  async text() {
    if (this._textBody !== undefined) {
      return this._textBody
    }
    const reader = this.rawRequest.body && typeof this.rawRequest.body.getReader === 'function'
      ? this.rawRequest.body.getReader()
      : null
    if (!reader) {
      this._textBody = ''
      return this._textBody
    }
    const chunks = []
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value)
    }
    const buf = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0))
    let off = 0
    for (const c of chunks) {
      buf.set(c, off)
      off += c.length
    }
    this._textBody = new TextDecoder().decode(buf)
    return this._textBody
  }

  body() {
    return this.rawRequest.body
  }

  rateLimit(cost = 1, per_route = false) {
    // Verifications
    if (typeof cost !== 'number' || isNaN(cost) || cost < 0 || !Number.isInteger(cost)) {
      throw new TypeError('cost must be a non-negative integer')
    } else if (typeof per_route !== 'boolean') {
      throw new TypeError('per_route must be a boolean')
    }

    this.rateLimitCost = cost
    this.rateLimitPerRoute = per_route

    const remainingHeader = this.header('x-ratelimit-remaining') || this.header('ratelimit-remaining')
    if (remainingHeader !== null && remainingHeader !== undefined && String(remainingHeader).trim() !== '') {
      const remaining = parseInt(String(remainingHeader).trim(), 10)
      if (!isNaN(remaining) && cost > remaining) {
        const resetHeader = this.header('x-ratelimit-reset') || this.header('ratelimit-reset')
        const retry_after = resetHeader ? parseInt(String(resetHeader).trim(), 10) : 60
        throw new RateLimitException(cost, remaining, !isNaN(retry_after) && retry_after > 0 ? retry_after : 60)
      }
    }

    return this
  }

  addRateLimit(cost = 1, per_route = false) {
    // Verifications
    if (typeof cost !== 'number' || isNaN(cost) || cost < 0 || !Number.isInteger(cost)) {
      throw new TypeError('cost must be a non-negative integer')
    } else if (typeof per_route !== 'boolean') {
      throw new TypeError('per_route must be a boolean')
    }

    const currentCost = this.rateLimitCost === null ? 0 : this.rateLimitCost
    return this.rateLimit(currentCost + cost, per_route || this.rateLimitPerRoute)
  }

  rateLimitCostValue() {
    return this.rateLimitCost
  }

  isRateLimitRoute() {
    return this.rateLimitPerRoute
  }

}