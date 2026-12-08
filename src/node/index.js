/**
 * Node lifecycle and cluster registration helpers for Bridge.
 * Bridges application HTTP Routers with the Cloudflare Edge router manifest.
 *
 * @see docs/03-node-lifecycle.md
 */

import crypto from 'node:crypto'
import { boot } from '../http/server.js'

// Static

/**
 * Resolves the address the edge must use to reach an application server in local development.
 *
 * @param {string} module - Module identifier matching the compose network alias
 * @param {string} upstream - Local application upstream URL
 * @returns {{ internal_origin: string, internal_port: number }} Resolved origin and port
 */
function resolveInternalOrigin(module, upstream) {
  const parsed = new URL(upstream)
  const port = parseInt(parsed.port || '3000', 10)
  const configured = process.env.NODE_INTERNAL_ORIGIN

  return {
    internal_origin: configured && configured.trim() ? configured.trim() : `http://${module}:${port}`,
    internal_port: port
  }
}

/**
 * Extracts and compiles route definitions from an application Router instance
 * into the manifest schema expected by the Cloudflare Edge Router.
 *
 * @param {Object} router - Router instance
 * @returns {Array<Object>} Formatted routes array
 */
export function formatRoutesFromRouter(router) {
  if (!router || !Array.isArray(router.routes)) {
    return []
  }

  const routeMap = new Map()

  for (const r of router.routes) {
    let cleanPath = r.path
    if (cleanPath.endsWith('/*')) {
      cleanPath = cleanPath.slice(0, -2) + '/{+path}'
    }

    const isPrivate = cleanPath.includes('/internal/') || cleanPath.includes('/private/')
    const normalizedAccess = { public: !isPrivate }
    if (r.access && typeof r.access === 'object') {
      Object.assign(normalizedAccess, r.access)
      if (r.access.auth && typeof r.access.auth === 'object' && !Array.isArray(r.access.auth)) {
        normalizedAccess.auth = { ...r.access.auth }
        if (Array.isArray(r.access.auth.scopes)) {
          normalizedAccess.auth.scopes = [...r.access.auth.scopes]
        }
      }
    }

    const routeKey = (r.subdomain || '_root') + ':' + cleanPath + ':' + JSON.stringify(normalizedAccess)

    if (!routeMap.has(routeKey)) {
      const routeType = r.type || (cleanPath.startsWith('/api') ? 'api' : 'ui')
      routeMap.set(routeKey, {
        path: cleanPath,
        type: routeType,
        subdomain: r.subdomain !== undefined ? r.subdomain : null,
        methods: new Set(),
        access: normalizedAccess
      })
    }

    const entry = routeMap.get(routeKey)
    if (r.type) {
      entry.type = r.type
    }
    if (r.method === 'ALL') {
      entry.methods.add('GET')
      entry.methods.add('POST')
      entry.methods.add('PUT')
      entry.methods.add('DELETE')
    } else {
      entry.methods.add(r.method)
    }
  }

  const manifest = []
  for (const [, item] of routeMap.entries()) {
    manifest.push({
      path: item.path,
      type: item.type,
      subdomain: item.subdomain,
      methods: Array.from(item.methods),
      access: item.access
    })
  }

  return manifest
}

/**
 * Generates an in-memory development NodeGrant token conforming to canonical ngr. format.
 *
 * @param {Object} options - Options
 * @param {string} options.module - Module identifier
 * @param {string} [options.subdomain=null] - Node subdomain
 * @param {string[]} [options.extra_addresses=[]] - Extra IP addresses to authorize
 * @returns {string} Canonical NodeGrant token starting with ngr.
 */
export function createDevNodeGrant({ module, subdomain = null, extra_addresses = [] } = {}) {
  // Verifications
  if (!module || typeof module !== 'string') {
    throw new TypeError('module must be a non-empty string')
  } else if (subdomain !== null && typeof subdomain !== 'string') {
    throw new TypeError('subdomain must be a string or null')
  }

  for (const addr of extra_addresses) {
    if (typeof addr !== 'string' || addr.trim().length === 0) {
      throw new TypeError('extra_addresses must contain only non-empty strings')
    }
  }

  const tokenBytes = crypto.randomBytes(32).toString('hex')
  return `ngr.${tokenBytes}`
}

export { resolveInternalOrigin }

/**
 * Composes a complete node HTTP surface from a Router instance.
 *
 * The returned object carries the formatted route manifest, the development
 * NodeGrant, the resolved internal origin, and lifecycle helpers to start and
 * stop the underlying HTTP server. The bridge remains free of runtime
 * dependencies on the SDK; the caller wires the returned manifest and grant
 * into the node daemon through the SDK or CLI.
 *
 * @param {Object} options - Composition options
 * @param {string} options.module - Module identifier matching the compose network alias
 * @param {Object} options.router - Router instance exposing a `routes` array
 * @param {string} [options.host='127.0.0.1'] - Network interface to bind
 * @param {number} [options.port=3000] - TCP listen port
 * @param {string} [options.upstream] - Override for the local application upstream URL
 * @param {string} [options.subdomain=null] - Node subdomain
 * @param {string[]} [options.extra_addresses=[]] - Extra IP addresses authorized by the grant
 * @param {string} [options.service_name] - Service identifier for logs
 * @param {Function} [options.on_drain] - Callback invoked when the node transitions to DRAINING
 * @returns {{ module: string, router: Object, host: string, port: number, internal_origin: string, internal_port: number, grant: string, subdomain: (string|null), extra_addresses: string[], routes: Array<Object>, start: () => Promise<Object>, stop: () => void }}
 */
export function composeNode({
  module,
  router,
  host = '127.0.0.1',
  port = 3000,
  upstream,
  subdomain = null,
  extra_addresses = [],
  service_name,
  on_drain = null
} = {}) {
  // Verifications
  if (!module || typeof module !== 'string') {
    throw new TypeError('module must be a non-empty string')
  } else if (!router || !Array.isArray(router.routes)) {
    throw new TypeError('router must expose a routes array')
  } else if (typeof port !== 'number' || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new TypeError('port must be an integer between 1 and 65535')
  } else if (host !== null && (typeof host !== 'string' || host.trim().length === 0)) {
    throw new TypeError('host must be a non-empty string')
  } else if (subdomain !== null && typeof subdomain !== 'string') {
    throw new TypeError('subdomain must be a string or null')
  } else if (on_drain !== null && typeof on_drain !== 'function') {
    throw new TypeError('on_drain must be a function')
  }

  for (const addr of extra_addresses) {
    if (typeof addr !== 'string' || addr.trim().length === 0) {
      throw new TypeError('extra_addresses must contain only non-empty strings')
    }
  }

  const resolvedUpstream = upstream && upstream.trim() ? upstream.trim() : `http://${host}:${port}`
  const { internal_origin, internal_port } = resolveInternalOrigin(module, resolvedUpstream)
  const grant = createDevNodeGrant({ module, subdomain, extra_addresses })
  const routes = formatRoutesFromRouter(router)

  let handle = null

  async function start() {
    handle = await boot({
      host,
      port,
      router,
      service_name: service_name || module,
      on_drain
    })
    return handle
  }

  function stop() {
    if (handle && typeof handle.close === 'function') {
      handle.close()
    }
    handle = null
  }

  return {
    module,
    router,
    host,
    port,
    internal_origin,
    internal_port,
    grant,
    subdomain,
    extra_addresses: [...extra_addresses],
    routes,
    start,
    stop
  }
}