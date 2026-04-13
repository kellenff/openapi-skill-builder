---
name: petstore-lite
description: Petstore Lite — Generated from OpenAPI spec. Uses Deno scripts for API interaction.
license: MIT
allowed-tools: ["exec", "read"]
---
# petstore-lite
## Spec source
- examples/basic/petstore-lite/input/openapi.json
- OpenAPI 3.0.3
## Servers
- `https://petstore.example.com/api`
## Auth schemes
- **bearerAuth** (http/bearer)
## Operations
```
listPets                           GET     /pets
createPet                          POST    /pets
```
## Usage
### List operations
`deno task list-operations`
### Call the generic API runner
`deno task call -- --operation <operationId> [--param key=value]...`
### Per-operation wrappers
`deno task op:listPets -- --param key=value`
`deno task op:createPet -- --param key=value`
### Validate environment
`deno task validate-env`
## Notes
- Copy `.env.example` → `.env` and fill in auth values before first use.
- Review `generated/operations.json` for full operation metadata.
- Run `deno task validate-env` to check env readiness.