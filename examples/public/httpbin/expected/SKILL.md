---
name: httpbin
description: HTTPBin Minimal — Generated from OpenAPI spec. Uses Deno scripts for API interaction.
license: MIT
allowed-tools: ["exec", "read"]
---
# httpbin
## Spec source
- examples/public/httpbin/input/openapi.json
- OpenAPI 3.0.3
## Servers
- `https://httpbin.org`
## Auth schemes
- No auth required
## Operations
```
httpGet                            GET     /get
```
## Usage
### List operations
`deno task list-operations`
### Call the generic API runner
`deno task call -- --operation <operationId> [--param key=value]...`
### Per-operation wrappers
`deno task op:httpGet -- --param key=value`
### Validate environment
`deno task validate-env`
## Notes
- Copy `.env.example` → `.env` and fill in auth values before first use.
- Review `generated/operations.json` for full operation metadata.
- Run `deno task validate-env` to check env readiness.