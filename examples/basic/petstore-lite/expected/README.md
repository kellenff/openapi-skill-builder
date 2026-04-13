# petstore-lite
Generated from:
- examples/basic/petstore-lite/input/openapi.json
## Summary
- Title: Petstore Lite
- Version: 1.0.0
- OpenAPI: 3.0.3
- Servers: 1
- Operations: 2
- Auth schemes: 1
## Servers
- https://petstore.example.com/api
## Security schemes
- bearerAuth: http/bearer
## Operations
- **listPets** — List pets
- **createPet** — Create a pet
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