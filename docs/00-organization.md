# Chapter 0: Organization

## 0.1 Purpose

Bridge provides the shared HTTP framework and node lifecycle utilities consumed by compute nodes. It covers routing, server boot, web envelopes, rate limiting, and declarative schema validation. It excludes AI, SMTP, Redis, PostgreSQL, and storage modules.

## 0.2 Module

Package name: `@cloudflare-nodes/bridge`. Entry point: `src/index.js`. Type: ESM. Runtime dependencies: none.

## 0.3 Exports

| Subpath | Description |
| :--- | :--- |
| `.` | Re-exports HTTP, node, and util subsystems. |
| `./http` | Router, RequestContext, boot, Web, envelopes, RateLimit. |
| `./node` | formatRoutesFromRouter, createDevNodeGrant, composeNode, resolveInternalOrigin. |
| `./util` | Utility helpers. |

## 0.4 Conventions

- Zero runtime dependencies.
- ESM only.
- No `switch` statements.
- Markers: `// Static`, `// Object`, `// Getters`, `// Public Methods`, `// Private Methods`, `// Utilities`, `// Verifications`.
- JSDoc with `@see` where cross-references apply.