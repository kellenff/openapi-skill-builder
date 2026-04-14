#!/usr/bin/env -S deno run -A
/**
 * Fixture verifier — regenerates expected outputs and diffs them against
 * stored fixtures. Detects regressions in the code generator.
 *
 * Usage:
 *   deno run -A scripts/verify_fixtures.ts           # verify all fixtures
 *   deno run -A scripts/verify_fixtures.ts --update   # regenerate expected/ from current output
 *   deno run -A scripts/verify_fixtures.ts --example basic/petstore-lite
 */

import * as path from "jsr:@std/path";
import { parseArgs } from "jsr:@std/cli@^1.0.19/parse-args";
import { emptyDir, ensureDir, walk } from "jsr:@std/fs";

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

const args = parseArgs(Deno.args, {
  boolean: ["update", "verbose", "help"],
  string: ["example"],
  default: { update: false, verbose: false, help: false },
});

if (args.help) {
  console.log(`Usage:
  deno run -A scripts/verify_fixtures.ts           # verify all fixtures
  deno run -A scripts/verify_fixtures.ts --update   # regenerate expected/ from current output
  deno run -A scripts/verify_fixtures.ts --example basic/petstore-lite [--verbose]

Options:
  --update    Write the current generator output to the expected/ dir.
  --verbose   Show full diffs on failure.
  --example   Only verify a single example (e.g. basic/petstore-lite).
`);
  Deno.exit(0);
}

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

const SKILL_BUILDER_DIR = path.dirname(path.fromFileUrl(import.meta.url));
const EXAMPLES_DIR = path.join(SKILL_BUILDER_DIR, "..", "examples");
const BUILDER_SCRIPT = path.join(SKILL_BUILDER_DIR, "build_skill.ts");

interface Example {
  relPath: string; // "basic/petstore-lite"
  input: string; // absolute path to input openapi.json
  expected: string; // absolute path to expected/ dir
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Find all examples that have an expected/ directory. */
function findExamples(filter?: string): Example[] {
  const examples: Example[] = [];
  const entries = Deno.readDirSync(EXAMPLES_DIR);
  for (const top of entries) {
    if (!top.isDirectory) continue;
    // Handle sub-categories (basic/, advanced/, public/));
    const subEntries = Deno.readDirSync(path.join(EXAMPLES_DIR, top.name));
    for (const sub of subEntries) {
      if (!sub.isDirectory) continue;
      const relPath = `${top.name}/${sub.name}`;
      if (filter && relPath !== filter) continue;
      const inputPath = path.join(
        EXAMPLES_DIR,
        top.name,
        sub.name,
        "input",
        "openapi.json",
      );
      const expectedDir = path.join(
        EXAMPLES_DIR,
        top.name,
        sub.name,
        "expected",
      );
      if (Deno.statSync(inputPath) && Deno.statSync(expectedDir)) {
        examples.push({ relPath, input: inputPath, expected: expectedDir });
      }
    }
  }
  return examples;
}

/** Run the skill builder and return the temp output directory. */
async function buildExample(
  example: Example,
  skillName: string,
): Promise<string> {
  const outDir = await Deno.makeTempDir({ prefix: `openapi-fixture-verify-` });
  const cmd = new Deno.Command(Deno.execPath(), {
    args: [
      "run",
      "-A",
      BUILDER_SCRIPT,
      "--input",
      example.input,
      "--name",
      skillName,
      "--out",
      outDir,
    ],
  });
  const { code } = await cmd.spawn().then((p) => p.status);
  if (code !== 0)
    throw new Error(`build_skill.ts exited ${code} for ${example.relPath}`);
  return outDir;
}

/** Compare two directory trees. Returns diff report or null if identical. */
interface DiffEntry {
  status: "added" | "removed" | "changed";
  relPath: string;
  expected?: string;
  actual?: string;
}

async function diffDirectories(
  expected: string,
  actual: string,
): Promise<DiffEntry[]> {
  const diffs: DiffEntry[] = [];

  // Collect expected files
  const expectedFiles = new Map<string, string>();
  for await (const entry of walk(expected)) {
    if (entry.isFile) {
      const rel = path.relative(expected, entry.path);
      expectedFiles.set(rel, entry.path);
    }
  }

  // Collect actual files
  const actualFiles = new Map<string, string>();
  for await (const entry of walk(actual)) {
    if (entry.isFile) {
      const rel = path.relative(actual, entry.path);
      actualFiles.set(rel, entry.path);
    }
  }

  // Removed / changed
  for (const [rel, expPath] of expectedFiles) {
    if (!actualFiles.has(rel)) {
      diffs.push({ status: "removed", relPath: rel });
    } else {
      const expContent = await Deno.readTextFile(expPath);
      const actPath = actualFiles.get(rel)!;
      const actContent = await Deno.readTextFile(actPath);
      if (expContent !== actContent) {
        diffs.push({
          status: "changed",
          relPath: rel,
          expected: expContent,
          actual: actContent,
        });
      }
    }
  }

  // Added
  for (const [rel] of actualFiles) {
    if (!expectedFiles.has(rel)) {
      diffs.push({ status: "added", relPath: rel });
    }
  }

  return diffs;
}

/** Format a diff for console output. */
function formatDiff(diff: DiffEntry, verbose: boolean): string {
  const lines: string[] = [`  ${diff.relPath} — ${diff.status}`];
  if (verbose && diff.expected !== undefined) {
    const expLines = diff.expected.split("\n").slice(0, 10);
    const actLines = (diff.actual ?? "").split("\n").slice(0, 10);
    lines.push(`    EXPECTED (first 10 lines):`);
    for (const l of expLines) lines.push(`      ${l}`);
    lines.push(`    ACTUAL (first 10 lines):`);
    for (const l of actLines) lines.push(`      ${l}`);
    if (
      diff.expected.split("\n").length > 10 ||
      (diff.actual ?? "").split("\n").length > 10
    ) {
      lines.push(`    ... (truncated)`);
    }
  }
  return lines.join("\n");
}

/** Copy a file or directory tree from src to dst. */
async function copyTree(src: string, dst: string): Promise<void> {
  for await (const entry of walk(src)) {
    const rel = path.relative(src, entry.path);
    const dstPath = path.join(dst, rel);
    if (entry.isDirectory) {
      await Deno.mkdir(dstPath, { recursive: true });
    } else if (entry.isFile) {
      await Deno.mkdir(path.dirname(dstPath), { recursive: true });
      await Deno.copyFile(entry.path, dstPath);
    }
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const examples = findExamples(args.example ?? undefined);
  if (examples.length === 0) {
    console.error(
      `No examples found${args.example ? ` for filter: ${args.example}` : ""}`,
    );
    Deno.exit(1);
  }

  console.log(`\nOpenAPI Skill Builder — Fixture Verifier`);
  console.log(`========================================`);
  console.log(`Mode: ${args.update ? "UPDATE fixtures" : "VERIFY"}`);
  console.log(`Examples: ${examples.map((e) => e.relPath).join(", ")}\n`);

  let totalPass = 0;
  let totalFail = 0;
  const failures: Array<{ example: string; diffs: DiffEntry[] }> = [];

  for (const example of examples) {
    const skillName = example.relPath
      .replace(/^[^/]+\//, "")
      .replace(/[^a-zA-Z0-9_-]+/g, "_");
    await Deno.stdout.write(new TextEncoder().encode(`[${example.relPath}] `));

    try {
      const outDir = await buildExample(example, skillName);

      if (args.update) {
        // Clear and copy generated output to expected/
        await emptyDir(example.expected);
        await copyTree(outDir, example.expected);
        await Deno.remove(outDir, { recursive: true });
        console.log(`\u2705 updated`);
        continue;
      }

      // Compare
      const diffs = await diffDirectories(example.expected, outDir);
      await Deno.remove(outDir, { recursive: true });

      if (diffs.length === 0) {
        console.log(`\u2705 identical`);
        totalPass++;
      } else {
        console.log(`\u274c ${diffs.length} diff(s)`);
        totalFail++;
        failures.push({ example: example.relPath, diffs });
        for (const diff of diffs) {
          console.log(formatDiff(diff, args.verbose));
        }
      }
    } catch (err) {
      console.log(`\u274c error: ${err}`);
      totalFail++;
    }
  }

  console.log(`\n----------------------------------------`);
  console.log(`Results: ${totalPass} pass, ${totalFail} fail`);
  if (totalFail > 0) {
    console.log(`\nFailed: ${failures.map((f) => f.example).join(", ")}`);
    Deno.exit(1);
  } else {
    console.log(`\u2705 All fixtures match!`);
    Deno.exit(0);
  }
}

main();
