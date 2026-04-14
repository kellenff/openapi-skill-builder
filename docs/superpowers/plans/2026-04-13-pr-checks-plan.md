# PR Checks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development
> (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use
> checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a GitHub Actions workflow that runs `deno lint`, `deno fmt --check`, and tests on
every pull request.

**Architecture:** Single new workflow file triggered on `pull_request` events. Uses Deno's built-in
linting and formatting (no extra packages). Steps run sequentially in one job.

**Tech Stack:** GitHub Actions, Deno (built-in `deno lint` and `deno fmt --check`)

---

### Task 1: Create PR checks workflow

**Files:**

- Create: `.github/workflows/pr-checks.yml`

- [ ] **Step 1: Create the workflow file**

Run: N/A (write file directly)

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

- [ ] **Step 2: Commit**

```bash
git add .github/workflows/pr-checks.yml
git commit -m "ci: add pr-checks workflow for lint, fmt, and tests"
```
