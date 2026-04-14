# openapi-skill-builder Publish Design

Publish `openapi-skill-builder` to clawhub.ai via GitHub Actions CI on push to `main`.

## Goals

- Publish to clawhub.ai automatically when commits land on `main`
- Use conventional commits to determine version bump type (patch/minor/major)
- Support the skill as both a CLI tool and a library
- Minimal external dependencies — direct `clawhub` CLI in GitHub Actions

## Non-Goals

- Publishing to npm, GitHub Package Registry, or other registries
- Manual publish triggers — fully automated on push
- Supporting non-`main` branch publishes

## Publish Mechanism

The `clawhub` CLI is invoked via `npx`:

```bash
npx clawhub publish "$SKILL_DIR" \
  --slug openapi-skill-builder \
  --name "OpenAPI Skill Builder" \
  --version <bumped-version> \
  --changelog "<changelog text>"
```

The `CLAWDHUB_TOKEN` environment variable is used for non-interactive authentication.

### Known Issue: acceptLicenseTerms Bug (CLI v0.7.0)

The published clawhub CLI v0.7.0 is missing the `acceptLicenseTerms` field in the publish payload. CI patches this before publishing:

```bash
CLAWHUB_CLI=$(find ~/.npm/_npx -name "cli.js" -path "*/clawhub/dist/*" 2>/dev/null | head -1)
sed -i 's/"version"/"acceptLicenseTerms": true, "version"/' "$CLAWHUB_CLI"
```

This is applied only when the bug is detected (the sed is idempotent so it can always run).

## Version Bumping

### Version Source

Version is stored in `deno.json` under a `version` key:

```json
{
  "version": "0.1.0",
  "imports": { ... },
  "tasks": { ... }
}
```

### Bump Type Determination

Parse commits since the last git tag on `main`:

| Signal                              | Bump Type           |
| ----------------------------------- | ------------------- |
| `BREAKING CHANGE:` in commit body   | major               |
| `!:` in commit type (e.g. `feat!:`) | major               |
| `feat:` in commit type              | minor               |
| `fix:` or any other commit type     | patch               |
| No conventional commits found       | none (skip publish) |

### Bump Script

`scripts/bump_version.ts` — Deno script that:

1. Reads current version from `deno.json`
2. Parses commits since last tag to determine bump type
3. Computes new version
4. Updates `deno.json` with new version
5. Appends changelog entry to `CHANGELOG.md`
6. Emits `NEW_VERSION=<version>` and `BUMP_TYPE=<type>` for CI consumption
7. Exits 0 if no bump needed (no-op publish)

### Changelog Format

Keep a Changelog format, appended to `CHANGELOG.md`:

```md
## [0.x.y] - YYYY-MM-DD

### Features

- desc of feat commit

### Bug Fixes

- desc of fix commit
```

## CI Pipeline

**File:** `.github/workflows/publish.yml`

**Trigger:** push to `main`

**Steps:**

```
1. Checkout code
2. Fetch all tags
3. Run bump_version.ts → determine if publish needed
   - If BUMP_TYPE is "none" → exit 0 (no-op)
4. Run tests: deno task test && deno task verify
5. Run clawhub publish:
   - Set CLAWDHUB_TOKEN env var
   - Patch acceptLicenseTerms bug
   - npx clawhub publish ...
6. Commit version bump + changelog changes
7. Create git tag v<version>
8. Push tag to origin
```

## Files to Add/Modify

### New Files

- `.github/workflows/publish.yml` — CI workflow
- `scripts/bump_version.ts` — version bump script
- `CHANGELOG.md` — changelog (empty initial file with header)

### Modified Files

- `deno.json` — add `version` field, update tasks

## Security

- `CLAWDHUB_TOKEN` stored as a GitHub Actions secret
- Token is write-only — only used for publishing, never read back
- `GITHUB_TOKEN` used for git push with tag

## Error Handling

- **No bump needed:** exit 0, no publish
- **Slug conflict (409):** CI fails with clear error message
- **Test failure:** CI fails before publish
- **acceptLicenseTerms error:** sed patch was not applied correctly — CI fails with diagnostic

## Testing the Publish Flow Locally

```bash
# Inspect slug availability
npx clawhub inspect openapi-skill-builder

# Dry-run publish (if supported)
npx clawhub publish --dry-run ...

# Full publish
CLAWDHUB_TOKEN=<token> npx clawhub publish . \
  --slug openapi-skill-builder \
  --name "OpenAPI Skill Builder" \
  --version 0.1.0 \
  --changelog "Initial release"
```
