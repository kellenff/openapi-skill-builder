# PR Checks: Deno Lint, Fmt, and Tests

## Context

The project uses Deno with built-in linting and formatting, and has existing tasks in `deno.json`:

- `deno task test` — runs unit tests
- `deno task verify` — runs fixture verification

There is currently no CI check for pull requests. Contributors opening PRs may have style violations
or broken tests that only surface after merge.

## Design

Add a new GitHub Actions workflow `pr-checks.yml` that runs on every pull request.

```yaml
name: PR Checks

on:
  pull_request:

jobs:
  ci:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Setup Deno
        uses: denoland/setup-deno@v1
        with:
          deno-version: stable

      - name: Lint
        run: deno lint

      - name: Check formatting
        run: deno fmt --check

      - name: Test
        run: |
          deno task test
          deno task verify
```

## File

- **`.github/workflows/pr-checks.yml`** — new file

## Notes

- Uses `deno lint` and `deno fmt --check` (built-in to Deno, no extra packages needed)
- `deno fmt --check` exits non-zero if any file needs re-formatting, which fails the check
- The workflow does not run the bump/publish steps — those only run on merge to main
- No special exclusions needed beyond Deno's default ignore patterns (`.gitignore`, `deno.ignore`,
  etc.)
