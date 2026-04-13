# Capabilities

The generator currently supports:

- OpenAPI 3.x JSON or YAML from local files or URLs
- `$ref` resolution across parameters, request bodies, responses, and schemas
- parameter schema capture including type/format/enum/default and common constraints
- request body schema capture including `allOf`, `oneOf`, and `anyOf`
- response schema capture per status code
- auth hint extraction for bearer, basic, apiKey, and OAuth2
- Deno-based generated runtimes
- generic caller generation
- per-operation wrapper generation
- env parsing and validation helpers
- human-readable operation snapshots

Generated output typically includes:

- `SKILL.md`
- `deno.json`
- `.env.example`
- `generated/manifest.json`
- `generated/operations.json`
- `generated/snapshots.md`
- `scripts/call_api.ts`
- `scripts/list_operations.ts`
- `scripts/shared.ts`
- `scripts/env.ts`
- `scripts/validate_env.ts`
- `scripts/operations/*.ts`
