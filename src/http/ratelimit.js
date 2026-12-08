/**
 * Rate limiting primitives and header utilities for Bridge HTTP services.
 * Facilitates dynamic cost reporting and route-level scoping to Cloudflare Edge.
 *
 * @see docs/01-http-framework.md
 */

// Static

export const HEADER_RATELIMIT_USED = 'x-ratelimit-used'
export const HEADER_RATELIMIT_ROUTE = 'x-ratelimit-route'
export const HEADER_RATELIMIT_LIMIT = 'ratelimit-limit'
export const HEADER_RATELIMIT_REMAINING = 'ratelimit-remaining'
export const HEADER_RATELIMIT_RESET = 'ratelimit-reset'

export const HEADER_FORWARDED_RATELIMIT_LIMIT = 'x-ratelimit-limit'
export const HEADER_FORWARDED_RATELIMIT_REMAINING = 'x-ratelimit-remaining'
export const HEADER_FORWARDED_RATELIMIT_RESET = 'x-ratelimit-reset'

export const DEFAULT_RATE_LIMIT_COST = 1

// Object

export class RateLimit {

  // Public Methods

  /**
   * Injects rate limit reporting headers into a Headers instance, Response, or plain headers map.
   *
   * @param {Headers|Response|Object} target - Target headers or Response
   * @param {number} [cost=1] - Credit units consumed by request
   * @param {boolean} [per_route=false] - Whether rate limit is scoped to specific route
   * @returns {Headers|Response|Object} Modified target
   */
  static set(target, cost = DEFAULT_RATE_LIMIT_COST, per_route = false) {
    // Verifications
    if (!target) {
      throw new TypeError('target must be provided')
    } else if (typeof cost !== 'number' || isNaN(cost) || cost < 0 || !Number.isInteger(cost)) {
      throw new TypeError('cost must be a non-negative integer')
    } else if (typeof per_route !== 'boolean') {
      throw new TypeError('per_route must be a boolean')
    }

    if (target instanceof Response) {
      target.headers.set(HEADER_RATELIMIT_USED, String(cost))
      if (per_route) {
        target.headers.set(HEADER_RATELIMIT_ROUTE, 'true')
      }
      return target
    }

    if (typeof target.set === 'function') {
      target.set(HEADER_RATELIMIT_USED, String(cost))
      if (per_route) {
        target.set(HEADER_RATELIMIT_ROUTE, 'true')
      }
      return target
    }

    target[HEADER_RATELIMIT_USED] = String(cost)
    if (per_route) {
      target[HEADER_RATELIMIT_ROUTE] = 'true'
    }
    return target
  }

  /**
   * Applies rate limit usage directly to an outgoing Web Response.
   *
   * @param {Response} response - Web Response instance
   * @param {number} [cost=1] - Consumed rate limit units
   * @param {boolean} [per_route=false] - Whether limit is route-scoped
   * @returns {Response} Web Response with attached rate limit headers
   */
  static apply(response, cost = DEFAULT_RATE_LIMIT_COST, per_route = false) {
    // Verifications
    if (!(response instanceof Response)) {
      throw new TypeError('response must be an instance of Response')
    }
    return RateLimit.set(response, cost, per_route)
  }

  /**
   * Extracts rate limit usage and route flag from a headers collection.
   *
   * @param {Headers|Object} headers - Response or request headers
   * @returns {{ cost: number|null, per_route: boolean }} Parsed rate limit attributes
   */
  static parse(headers) {
    // Verifications
    if (!headers) {
      throw new TypeError('headers must be provided')
    }

    let usedHeader = null
    let routeHeader = null

    if (typeof headers.get === 'function') {
      usedHeader = headers.get(HEADER_RATELIMIT_USED)
      routeHeader = headers.get(HEADER_RATELIMIT_ROUTE)
    } else {
      usedHeader = headers[HEADER_RATELIMIT_USED]
      routeHeader = headers[HEADER_RATELIMIT_ROUTE]
    }

    let cost = null
    if (usedHeader !== null && usedHeader !== undefined && String(usedHeader).trim() !== '') {
      const parsed = parseInt(String(usedHeader).trim(), 10)
      if (!isNaN(parsed) && parsed >= 0) {
        cost = parsed
      }
    }

    const per_route = String(routeHeader).trim().toLowerCase() === 'true'

    return {
      cost,
      per_route
    }
  }

  /**
   * Verifies that the required credit cost does not exceed available quota in headers.
   *
   * @param {Headers|Object|Request} source - Headers or Request bearing X-Ratelimit-Remaining
   * @param {number} cost - Required credit units
   * @param {number} [defaultRetryAfter=60] - Default wait seconds if reset header missing
   * @throws {RateLimitException} If cost exceeds remaining quota
   */
  static checkRemaining(source, cost, defaultRetryAfter = 60) {
    // Verifications
    if (!source) {
      throw new TypeError('source must be provided')
    } else if (typeof cost !== 'number' || isNaN(cost) || cost < 0) {
      throw new TypeError('cost must be a non-negative number')
    }

    let headers = source
    if (source instanceof Request || (typeof source === 'object' && source.headers)) {
      headers = source.headers
    }

    let remainingHeader = null
    let resetHeader = null
    if (typeof headers.get === 'function') {
      remainingHeader = headers.get(HEADER_FORWARDED_RATELIMIT_REMAINING) || headers.get(HEADER_RATELIMIT_REMAINING)
      resetHeader = headers.get(HEADER_FORWARDED_RATELIMIT_RESET) || headers.get(HEADER_RATELIMIT_RESET)
    } else {
      remainingHeader = headers[HEADER_FORWARDED_RATELIMIT_REMAINING] || headers[HEADER_RATELIMIT_REMAINING]
      resetHeader = headers[HEADER_FORWARDED_RATELIMIT_RESET] || headers[HEADER_RATELIMIT_RESET]
    }

    if (remainingHeader !== null && remainingHeader !== undefined && String(remainingHeader).trim() !== '') {
      const remaining = parseInt(String(remainingHeader).trim(), 10)
      if (!isNaN(remaining) && cost > remaining) {
        const retry_after = resetHeader ? parseInt(String(resetHeader).trim(), 10) : defaultRetryAfter
        throw new RateLimitException(cost, remaining, !isNaN(retry_after) && retry_after > 0 ? retry_after : defaultRetryAfter)
      }
    }
  }

}



/**
 * Thrown when an HTTP request attempts to consume more rate limit credits
 * than remaining balance reported by Cloudflare Edge in X-Ratelimit-Remaining.
 */
export class RateLimitException extends Error {

  // Object

  constructor(cost, remaining, retry_after = 60) {
    // Verifications
    if (typeof cost !== 'number' || isNaN(cost) || cost < 0) {
      throw new TypeError('cost must be a non-negative number')
    } else if (typeof remaining !== 'number' || isNaN(remaining) || remaining < 0) {
      throw new TypeError('remaining must be a non-negative number')
    } else if (typeof retry_after !== 'number' || isNaN(retry_after) || retry_after < 0) {
      throw new TypeError('retry_after must be a non-negative number')
    }

    super('rate limit exceeded: required ' + cost + ' credits but only ' + remaining + ' remaining')
    this.name = 'RateLimitException'
    this.status = 429
    this.cost = cost
    this.remaining = remaining
    this.retry_after = retry_after
  }

}