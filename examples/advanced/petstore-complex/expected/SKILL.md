---
name: petstore-complex
description: Petstore Complex — Generated from OpenAPI spec. Uses Deno scripts for API interaction.
license: MIT
allowed-tools: ["exec", "read"]
---
# petstore-complex
## Spec source
- examples/advanced/petstore-complex/input/openapi.json
- OpenAPI 3.0.3
## Servers
- `https://complex.example.com/v1`
## Auth schemes
- **oauthMain** (OAuth2): `pets:read`, `pets:write`
- **apiKeyHeader** (apiKey/header: x-api-key)
## Operations
```
getPet                             GET     /pets/{petId}
createPet                          POST    /pets
```
## Usage
### List operations
`deno task list-operations`
### Call the generic API runner
`deno task call -- --operation <operationId> [--param key=value]...`
### Per-operation wrappers
`deno task op:getPet -- --param key=value`
`deno task op:createPet -- --param key=value`
### Validate environment
`deno task validate-env`
## Notes
- Copy `.env.example` → `.env` and fill in auth values before first use.
- Review `generated/operations.json` for full operation metadata.
- Run `deno task validate-env` to check env readiness.