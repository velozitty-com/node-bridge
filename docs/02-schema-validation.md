# Chapter 2: Schema Validation

## 2.1 Overview

Routes accept optional `requestSchema` and `responseSchema` descriptors. When provided, the framework validates JSON bodies fail-fast: request violations produce HTTP 400, response violations produce HTTP 500.

## 2.2 Schema Descriptor

Declarative JSON schema subset supported by `Web.validateSchema`:

| Keyword | Applies To | Description |
| :--- | :--- | :--- |
| `type` | any | `string`, `number`, `integer`, `boolean`, `object`, `array`, `null`. |
| `required` | object | Required property names. |
| `properties` | object | Property schemas. |
| `additionalProperties` | object | When `false`, rejects unknown keys. |
| `enum` | any | Allowed values. |
| `const` | any | Exact value. |
| `minLength` / `maxLength` | string | Length bounds. |
| `pattern` | string | Regular expression. |
| `minimum` / `maximum` | number | Numeric bounds. |
| `minItems` / `maxItems` | array | Array size bounds. |
| `items` | array | Item schema. |
| `oneOf` / `anyOf` | any | Variant matching. |

## 2.3 Request Validation

When `requestSchema` is set, the framework reads and parses the request body, validates it, and stores the validated payload in context state under `validatedBody`. Invalid payloads throw before the handler executes.

## 2.4 Response Validation

When `responseSchema` is set, the framework reads the response body, unwraps a common `{ success, data }` envelope to validate `data`, and throws on mismatch.