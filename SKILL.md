---
name: openapi-skill-builder
description: Generate or regenerate a Deno-based OpenClaw skill from an OpenAPI or Swagger spec. Use when asked to turn an API spec into a skill, scaffold an API-backed skill, build a client skill from OpenAPI, or audit and improve an existing generated API skill.
---

# openapi-skill-builder

Generate Deno-based OpenClaw skill from OpenAPI spec.

## Workflow

1. Run generator:

```bash
deno run -A skills/openapi-skill-builder/scripts/build_skill.ts \
  --input <file-or-url> \
  --name <skill-name> \
  --out <output-dir>
```

2. Inspect generated skill.
3. Run fixture verification or tests after generator changes.

## Read these when needed

- Generated output shape + capability coverage: `references/capabilities.md`
- Fixture layout + regression workflow: `references/fixtures.md`

## Notes

- Keep all scripting Deno-based.
- Regenerate fixtures instead of hand-editing expected output.
- Generated skills are scaffolds, may still need API-specific cleanup.
