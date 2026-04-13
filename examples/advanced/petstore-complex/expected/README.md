# petstore-complex
Generated from:
- examples/advanced/petstore-complex/input/openapi.json
## Summary
- Title: Petstore Complex
- Version: 2.0.0
- OpenAPI: 3.0.3
- Servers: 1
- Operations: 2
- Auth schemes: 2
## Servers
- https://complex.example.com/v1
## Security schemes
- oauthMain: oauth2 — scopes: `pets:read`, `pets:write`
- apiKeyHeader: apiKey (header: x-api-key)
## Operations
- **getPet** — Get pet
- **createPet** — Create pet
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