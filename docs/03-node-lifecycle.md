# Chapter 3: Node Lifecycle

## 3.1 formatRoutesFromRouter

Extracts route definitions from a `Router` instance into the manifest schema expected by the Cloudflare Edge router. Normalizes `/*` to `/{+path}` and merges duplicate paths by access.

### 3.1.1 Signature

| Parameter | Type | Constraint | Description |
| :--- | :--- | :--- | :--- |
| `router` | `Object` | Router instance exposing `routes` | Source router. |

### 3.1.2 Behavior

1. Iterates `router.routes`.
2. Rewrites trailing `/*` wildcards to `/{+path}`.
3. Derives `public` from path segments; merges caller-supplied `access`.
4. Deduplicates by subdomain, path, and access.
5. Expands `ALL` into `GET`, `POST`, `PUT`, `DELETE`.

### 3.1.3 Return Value

Array of route manifest objects.

| Field | Type | Constraint | Description |
| :--- | :--- | :--- | :--- |
| `path` | `String` | Canonical path | Route path with normalized wildcards. |
| `type` | `String` | `api` or `ui` | Route classification. |
| `subdomain` | `String` or `null` | - | Node subdomain. |
| `methods` | `Array<String>` | HTTP verbs | Supported methods. |
| `access` | `Object` | - | Access policy (`public`, `modules`, `auth`). |

## 3.2 createDevNodeGrant

Generates an in-memory development NodeGrant token in canonical `ngr.` format.

### 3.2.1 Signature

| Parameter | Type | Constraint | Description |
| :--- | :--- | :--- | :--- |
| `module` | `String` | Non-empty | Module identifier. |
| `subdomain` | `String` or `null` | - | Node subdomain. |
| `extra_addresses` | `Array<String>` | Non-empty strings | Extra IP addresses to authorize. |

### 3.2.2 Return Value

`String` beginning with `ngr.` followed by sixty-four hexadecimal characters.

## 3.3 composeNode

Composes a complete node HTTP surface from a `Router` instance. Returns the formatted route manifest, a development NodeGrant, the resolved internal origin, and lifecycle helpers to start and stop the underlying HTTP server.

The bridge remains free of runtime dependencies on the SDK. The caller wires the returned manifest and grant into the node daemon through the SDK or CLI.

### 3.3.1 Flow

```mermaid
flowchart LR
  A[Router] --> B[formatRoutesFromRouter]
  A --> C[resolveInternalOrigin]
  A --> D[createDevNodeGrant]
  B --> E[manifest]
  C --> F[internal_origin]
  D --> G[grant]
  E --> H[composeNode result]
  F --> H
  G --> H
  H --> I[start]
  I --> J[boot HTTP server]
```

### 3.3.2 Options

| Field | Type | Constraint | Description |
| :--- | :--- | :--- | :--- |
| `module` | `String` | Non-empty | Module identifier matching the compose network alias. |
| `router` | `Object` | Router instance exposing `routes` | Source router. |
| `host` | `String` | Non-empty | Network interface to bind. Default `127.0.0.1`. |
| `port` | `Integer` | 1 to 65535 | TCP listen port. Default `3000`. |
| `upstream` | `String` | URL | Override for the local application upstream URL. |
| `subdomain` | `String` or `null` | - | Node subdomain. |
| `extra_addresses` | `Array<String>` | Non-empty strings | Extra IP addresses authorized by the grant. |
| `service_name` | `String` | - | Service identifier for logs. |
| `on_drain` | `Function` or `null` | - | Callback invoked when the node transitions to DRAINING. |

### 3.3.3 Return Value

| Field | Type | Constraint | Description |
| :--- | :--- | :--- | :--- |
| `module` | `String` | - | Module identifier. |
| `router` | `Object` | - | Source router. |
| `host` | `String` | - | Bound host. |
| `port` | `Integer` | - | Bound port. |
| `internal_origin` | `String` | URL | Origin the edge uses to reach the node. |
| `internal_port` | `Integer` | - | Port extracted from the internal origin. |
| `grant` | `String` | `ngr.` prefix | Development NodeGrant token. |
| `subdomain` | `String` or `null` | - | Node subdomain. |
| `extra_addresses` | `Array<String>` | - | Authorized extra addresses. |
| `routes` | `Array<Object>` | - | Formatted route manifest. |
| `start` | `Function` | - | Boots the HTTP server. Returns the server handle. |
| `stop` | `Function` | - | Closes the HTTP server. |

### 3.3.4 Errors

| Condition | Error |
| :--- | :--- |
| `module` missing or not a string | `TypeError` |
| `router` missing or without `routes` | `TypeError` |
| `port` out of range | `TypeError` |
| `host` empty | `TypeError` |
| `subdomain` not string or null | `TypeError` |
| `on_drain` not a function | `TypeError` |
| `extra_addresses` contains empty values | `TypeError` |

## 3.4 resolveInternalOrigin

Resolves the address the edge must use to reach an application server in local development.

### 3.4.1 Signature

| Parameter | Type | Constraint | Description |
| :--- | :--- | :--- | :--- |
| `module` | `String` | Non-empty | Module identifier matching the compose network alias. |
| `upstream` | `String` | URL | Local application upstream URL. |

### 3.4.2 Return Value

| Field | Type | Constraint | Description |
| :--- | :--- | :--- | :--- |
| `internal_origin` | `String` | URL | Resolved origin. Honors `NODE_INTERNAL_ORIGIN`. |
| `internal_port` | `Integer` | - | Extracted port. |