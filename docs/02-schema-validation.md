# Chapter 2: Schema Validation

## 2.1 Overview

Routes accept optional `request_schema` and `response_schema` descriptors. Validation executes through a shared Ajv instance configured for JSON Schema draft 2020-12 with `ajv-formats` string assertions. Request violations produce HTTP 400 before the handler runs; response violations produce HTTP 500 after the handler returns.

## 2.2 Validation Surface

| Method | Contract | Failure |
| :--- | :--- | :--- |
| `Web.addSchemas(schemas)` | Registers schema objects by canonical `$id` for `$ref` resolution. Accepts one schema or an array. | `TypeError` for a malformed schema, an empty `$id`, or a duplicate `$id`. |
| `Web.validator()` | Returns the shared Ajv 2020-12 instance with registered formats. | None. |
| `Web.validateSchema(value, schema, path)` | Validates a deserialized payload against a schema descriptor. | `TypeError` with `.status = 400` and one diagnostic entry per Ajv error. |

## 2.3 Supported Dialect

`Web.validateSchema` accepts the complete JSON Schema 2020-12 vocabulary provided by Ajv 8, including `$ref`, `$defs`, `$anchor`, `allOf`, `anyOf`, `oneOf`, `not`, `if`/`then`/`else`, `unevaluatedProperties`, `dependentSchemas`, `patternProperties`, `propertyNames`, `contains`, `uniqueItems`, `const`, `enum`, `format`, `contentEncoding`, and numeric and string bounds.

Schemas registered through `Web.addSchemas` are compiled by `$id` and reused. Compiled validators for inline descriptors are cached by object identity. When a descriptor carries a registered `$id`, that compiled validator takes precedence over recompilation.

## 2.4 Canonical Reference Resolution

Cross-schema references resolve through canonical `$id` URLs. The runner registers its packet and message schemas once during startup, and route descriptors reference them by `$ref`:

```js
import { Web } from '@velozitty/bridge/http'

Web.addSchemas([
  envelopeSchema,
  textMessageSchema,
  mediaMessageSchema,
  patchMessageSchema,
  messagePacketSchema
])
```

Canonical schemas remain the single source of truth. Route descriptors declare `$ref` to a canonical `$id` instead of duplicating field definitions.

## 2.5 Request Validation

When `request_schema` is set, the router reads and parses the request body, validates it, and stores the validated payload in context state under `validatedBody`. Invalid payloads throw before the handler executes.

## 2.6 Response Validation

When `response_schema` is set, the router reads the response body, unwraps the `{ success, data }` envelope to validate `data`, and throws on mismatch.
