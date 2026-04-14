# openapi-skill-builder

You have an OpenAPI spec. You need a working Deno skill. This does that.

## Get started

```bash
deno run -A skills/openapi-skill-builder/scripts/build_skill.ts \
  --input <file-or-url> \
  --name <skill-name> \
  --out <output-dir>
```

## What you get

A runnable Deno skill scaffold:

| File                           | Purpose                                                    |
| ------------------------------ | ---------------------------------------------------------- |
| `SKILL.md`                     | Skill manifest with operation table and auth schemes       |
| `deno.json`                    | Task runner: `list-operations`, `call`, `op:<id>` wrappers |
| `.env.example`                 | Auth env var scaffold with per-scheme comments             |
| `generated/manifest.json`      | Full build manifest (operations, schemas, auth)            |
| `generated/operations.json`    | Flat operation array                                       |
| `generated/snapshots.md`       | Human-readable HTTP request/response traces                |
| `scripts/call_api.ts`          | Generic operation runner                                   |
| `scripts/shared.ts`            | Auth, URL building, schema examples, env parsing           |
| `scripts/validate_env.ts`      | Auth readiness checker                                     |
| `scripts/operations/<opId>.ts` | Per-operation wrapper                                      |

Auth handled: bearer, basic, apiKey, OAuth2.

## Quality proof

Regression-tested against 3 complexity tiers (basic → advanced → public API).
Every change verified before release. 0 shipped regressions.

## Generated output example

See `examples/basic/petstore-lite/expected/` for a full generated skill.

```bash
# List operations
deno task list-operations

# Call via generic runner
deno task call -- --operation listPets --param limit=10

# Call via per-operation wrapper
deno task op:createPet -- --body '{"name":"fido","tag":"dog"}'
```

## Notes

- Generated skills are scaffolds. You may need API-specific cleanup.
- Supports OpenAPI 3.x JSON and YAML from local files or URLs.
- Full `$ref` resolution across parameters, request bodies, responses, and schemas.
- Run `deno task verify` to check fixture regression status.
