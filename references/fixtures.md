# Fixtures

Nested fixture examples live under `examples/`.

Pattern:

- `examples/<tier>/<name>/input/` contains the source OpenAPI spec
- `examples/<tier>/<name>/expected/` contains the checked-in generated output

Current fixtures:

- `basic/petstore-lite`
- `advanced/petstore-complex`
- `public/httpbin`

Verification commands:

```bash
deno task verify
```

Update checked-in expected output:

```bash
deno task verify:update
```

Single fixture with diff output:

```bash
deno run -A skills/openapi-skill-builder/scripts/verify_fixtures.ts \
  --example basic/petstore-lite \
  --verbose
```

Use fixtures when:

- changing generator output structure
- changing auth/schema/ref handling
- checking snapshot readability
- preventing regressions across example specs
