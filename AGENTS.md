# CLAUDE.md

Guidance for Claude Code when working in this repo.

## Project Overview

**openapi-skill-builder** generates Deno-based skills from OpenAPI 3.x specs. Parses spec → emits
skill scaffold: SKILL.md, deno.json, operation metadata, TypeScript API scripts.

## Commands

```bash
# Generate a skill from an OpenAPI spec
deno task build --input <file-or-url> --name <skill-name> --out <output-dir>

# Run tests
deno task test

# Verify fixtures match expected output
deno task verify

# Update checked-in expected fixture output
deno task verify:update

# Verify single fixture with diff output
deno run -A scripts/verify_fixtures.ts --example basic/petstore-lite --verbose
```

## Architecture

**Single-file generator**: `scripts/build_skill.ts` has entire build pipeline:

1. **Loader** (`loadText`, `parseSpec`) — load OpenAPI from file or URL, parse JSON or YAML
2. **$ref resolution** — `resolveRefsInTree` recursively resolves JSON Pointers (`#/components/...`)
   throughout spec tree
3. **Manifest builder** (`buildManifest`) — extract operations, parameters, request/response
   schemas, auth hints into `BuildManifest` structure
4. **Template emitters** (`emitSkill`, `render*`) — write all generated files via string
   concatenation

`BuildManifest` is central data structure passed to all template functions. Operations, auth hints,
schemas fully resolved before templating.

**Generated output structure**:

- `SKILL.md`, `README.md`, `deno.json`, `.env.example` — skill metadata
- `generated/manifest.json` — full BuildManifest as JSON
- `generated/operations.json` — array of operation records with full schema detail
- `generated/snapshots.md` — human-readable example HTTP requests/responses per operation
- `scripts/shared.ts` — shared utilities (auth, URL building, schema example generation)
- `scripts/call_api.ts` — generic operation runner
- `scripts/operations/<operationId>.ts` — per-operation wrapper scripts

## Fixture System

Fixtures live under `examples/<tier>/<name>/` with `input/` (source spec) and `expected/`
(checked-in output). Three tiers (basic, advanced, public) = increasing spec complexity. Use
`deno task verify` to catch regressions when changing the generator.

## Key Design Patterns

- **$ref preservation in raw security** — `rawSecurity` captured from unresolved spec to preserve `$ref`keys for auth resolution;`resolved`
  used for everything else
- **One-level vs recursive ref resolution** — `resolveRefOnce` expands single ref;
  `resolveRefsInTree` traverses full tree
- **Schema normalization** — `normalizeSchema` extracts flat `SchemaDetail` type with
  type/format/enum/default/constraints, recursively handling `allOf`/`oneOf`/`anyOf`
