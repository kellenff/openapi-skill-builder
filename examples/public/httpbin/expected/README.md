# httpbin
Generated from:
- examples/public/httpbin/input/openapi.json
## Summary
- Title: HTTPBin Minimal
- Version: 1.0.0
- OpenAPI: 3.0.3
- Servers: 1
- Operations: 1
- Auth schemes: 0
## Servers
- https://httpbin.org
## Security schemes
- No security schemes declared
## Operations
- **httpGet** — Echo query parameters
## Quickstart
1. Copy `.env.example` to `.env`
2. Fill in auth values as guided by comments
3. Validate your env:
`deno task validate-env`
4. List operations:
`deno task list-operations`
5. Call an operation through the generic runner:
`deno task call -- --operation <operationId> --param key=value`
6. Or call directly via a generated wrapper:
`deno task op:<operationId> -- --param key=value`