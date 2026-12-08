/**
 * Bridge HTTP Server Bootstrapper.
 * Connects node:http to the universal Web Request/Response Router.
 *
 * @see docs/01-http-framework.md
 */

import http from 'node:http'
import { Router } from './router.js'

// Static

/**
 * Bridges a node:http IncomingMessage to a global Web Request instance.
 *
 * @param {http.IncomingMessage} req - Inbound Node.js HTTP request
 * @returns {Request} Global Web Request instance
 */
export function toWebRequest(req) {
  const headers = new Headers()
  for (const [key, value] of Object.entries(req.headers || {})) {
    if (Array.isArray(value)) {
      for (const v of value) {
        headers.append(key, v)
      }
    } else if (value !== undefined && value !== null) {
      headers.set(key, String(value))
    }
  }

  const protoHeader = req.headers['x-forwarded-proto'] || 'http'
  const protocol = protoHeader.split(',')[0].trim() || 'http'
  const hostHeader = req.headers['x-forwarded-host'] || req.headers.host || 'localhost'
  const host = hostHeader.split(',')[0].trim()
  const url = protocol + '://' + host + (req.url || '/')

  const init = {
    method: (req.method || 'GET').toUpperCase(),
    headers
  }

  if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== null) {
    init.body = req
    init.duplex = 'half'
  }

  return new Request(url, init)
}

/**
 * Streams a Web Response instance to a node:http ServerResponse.
 *
 * @param {http.ServerResponse} res - Target Node.js HTTP response
 * @param {Response} response - Web Response produced by router
 * @returns {Promise<void>} Resolves when transfer completes
 */
export async function writeResponse(res, response) {
  const headers = {}
  response.headers.forEach((value, key) => {
    headers[key] = value
  })

  const status = response.status
  const statusText = response.statusText || ''

  res.writeHead(status, statusText, headers)

  if (response.body === null || response.body === undefined) {
    res.end()
    return
  }

  const reader = response.body.getReader()
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) {
        res.end()
        return
      }
      res.write(Buffer.from(value))
    }
  } catch (err) {
    res.destroy(err)
  }
}

/**
 * Boots the HTTP server bound to the specified host and port using the provided Router.
 *
 * @param {Object} options - Boot configuration
 * @param {string} [options.host='127.0.0.1'] - Network interface host address
 * @param {number} options.port - TCP listen port (0 for ephemeral)
 * @param {Router} options.router - Universal Router instance
 * @param {string} [options.service_name='bridge'] - Service identifier
 * @param {Function} [options.on_drain=null] - Lifecycle callback invoked when node transitions to DRAINING
 * @returns {Promise<{ server: http.Server, host: string, port: number, close: () => Promise<void> }>}
 */
export async function boot({ host = '127.0.0.1', port, router, service_name = 'bridge', on_drain = null } = {}) {
  // Verifications
  if (!router || (typeof router.dispatch !== 'function' && !(router instanceof Router))) {
    throw new TypeError('router must be an instance of Router or expose a dispatch function')
  } else if (typeof port !== 'number' || port < 0) {
    throw new TypeError('port must be a non-negative number')
  } else if (!host || typeof host !== 'string') {
    throw new TypeError('host must be a non-empty string')
  } else if (on_drain !== null && typeof on_drain !== 'function') {
    throw new TypeError('on_drain must be a function')
  }

  const server = http.createServer(async (req, res) => {
    try {
      const webRequest = toWebRequest(req)
      const webResponse = await router.dispatch(webRequest)
      await writeResponse(res, webResponse)
    } catch (err) {
      if (!res.headersSent) {
        res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify({ success: false, error: err.message || 'internal server error' }))
      }
    }
  })

  return new Promise((resolve, reject) => {
    server.on('error', reject)
    server.listen(port, host, () => {
      const actualPort = server.address().port
      console.log(`[bridge] HTTP server listening on http://${host}:${actualPort} service=${service_name}`)
      resolve({
        server,
        host,
        port: actualPort,
        close: () => new Promise((resClose, rejClose) => {
          server.close((err) => {
            if (err) {
              rejClose(err)
            } else {
              resClose()
            }
          })
        })
      })
    })
  })
}