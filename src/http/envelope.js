/**
 * Standardized JSON envelope builders for Web Responses.
 * Ensures consistent serialization across all Bridge HTTP services.
 *
 * @see docs/01-http-framework.md
 */

import { Web } from './web.js'

// Static

/**
 * Builds a raw JSON Response with application/json content type.
 *
 * @param {number} status - HTTP status code
 * @param {*} body - Response payload serializable via JSON.stringify
 * @returns {Response} Web Response instance
 */
export function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8'
    }
  })
}

/**
 * Builds a 2xx success envelope Response via Web.response.
 * Format: { success: true, data: body }
 *
 * @param {*} body - Response data payload
 * @param {number} [status=200] - HTTP status code
 * @returns {Response} Web Response instance
 */
export function success(body, status = 200) {
  return Web.response(status, body)
}

/**
 * Builds an error envelope Response via Web.errorResponse.
 * Format: { success: false, error: Capitalized }
 *
 * @param {string} message - Technical error message
 * @param {number} [status=400] - HTTP status code
 * @returns {Response} Web Response instance
 */
export function error(message, status = 400) {
  return Web.errorResponse(status, message)
}