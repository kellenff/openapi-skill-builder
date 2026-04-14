# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this
repository.

## Project Overview

**openapi-skill-builder** generates Deno-based skills from OpenAPI 3.x specifications. It parses an
OpenAPI spec and emits a complete skill scaffold: SKILL.md, deno.json, generated operation metadata,
and TypeScript scripts for calling the API.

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

**Single-file generator**: `scripts/build_skill.ts` contains the entire build pipeline:

1. **Loader** (`loadText`, `parseSpec`) — loads OpenAPI from file or URL, parses JSON or YAML
2. **$ref resolution** — `resolveRefsInTree` recursively resolves JSON Pointers (`#/components/...`)
   throughout the spec tree
3. **Manifest builder** (`buildManifest`) — extracts operations, parameters, request/response
   schemas, auth hints into a `BuildManifest` structure
4. **Template emitters** (`emitSkill`, `render*`) — writes all generated files using string
   concatenation

The `BuildManifest` is the central data structure passed to all template functions. Operations, auth
hints, and schemas are fully resolved before templating begins.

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
(checked-in output). The three tiers (basic, advanced, public) represent increasing spec complexity.
Use `deno task verify` to catch regressions when changing the generator.

## Key Design Patterns

- **$ref preservation in raw security** — `rawSecurity` is captured from the unresolved spec to preserve `$ref`keys for auth resolution, while`resolved`
  is used for everything else
- **One-level vs recursive ref resolution** — `resolveRefOnce` expands a single ref;
  `resolveRefsInTree` traverses the full tree
- **Schema normalization** — `normalizeSchema` extracts a flat `SchemaDetail` type with
  type/format/enum/default/constraints, recursively handling `allOf`/`oneOf`/`anyOf`
