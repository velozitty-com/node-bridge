# Chapter 1: HTTP Framework

## 1.1 Router

The `Router` class registers route handlers for HTTP methods and path patterns. Supported methods: `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `HEAD`, and `ALL`. Path syntax uses `{param}` segments, `/*` and `/{+path}` trailing wildcards.

### 1.1.1 Dispatch Flow

```mermaid
flowchart LR
  A[Incoming Request] --> B[Router.dispatch]
  B --> C{Route Match}
  C -->|miss| D[404 Response]
  C -->|hit| E{Request Schema}
  E -->|invalid| F[400 Response]
  E -->|valid| G[Handler]
  G --> H{Response Schema}
  H -->|invalid| I[500 Response]
  H -->|valid| J[Response]
```

## 1.2 RequestContext

Each request is wrapped in a `RequestContext` exposing method, pathname, params, headers, query, body parsing (`json`, `text`), state, and rate limit declaration.

## 1.3 Server Boot

`boot({ host, port, router, service_name, on_drain })` starts a `node:http` server bound to host:port and dispatches requests through the router.

## 1.4 Web Envelopes

`Web` provides standardized JSON envelopes: `response`, `pageResponse`, `errorResponse`, `sendJson`, `sendPageJson`, `sendError`. Pagination envelope shape:

| Field | Type | Constraint | Description |
| :--- | :--- | :--- | :--- |
| `success` | Boolean | true | Operation success flag. |
| `count` | Integer | >= 0 | Items in current page. |
| `total` | Integer | >= 0 | Total available items. |
| `page` | Integer | >= 0 | Current page index. |
| `data` | Object | - | Payload container with `items`. |

## 1.5 Rate Limiting

`RateLimit` injects and parses rate limit headers. `RateLimitException` is thrown when declared cost exceeds remaining quota.