#!/usr/bin/env -S deno run --allow-all

import { parseArgs } from "jsr:@std/cli@^1.0.19/parse-args";

const cli = parseArgs(Deno.args);
const commitRange = cli["commit-range"] as string | undefined;

/**
 * Run a shell command and return its stdout.
 */
function run(cmd: string): string {
  const parts = cmd.split(" ");
  const output = new Deno.Command(parts[0], {
    args: parts.slice(1),
    stdout: "piped",
    stderr: "piped",
  }).outputSync();
  if (!output || !output.success) {
    const stderr = new TextDecoder().decode(output?.stderr);
    throw new Error(`Command failed: ${cmd}\n${stderr}`);
  }
  return new TextDecoder().decode(output.stdout).trim();
}

/**
 * Get the last version tag on main.
 * Returns null if no tags exist.
 */
function getLastTag(): string | null {
  try {
    const tags = run("git tag --list v* --sort=-v:refname")
      .split("\n")
      .filter(Boolean);
    return tags[0] ?? null;
  } catch {
    return null;
  }
}

/**
 * Get the commit range for parsing.
 * If commitRange is provided (from CI), use it directly.
 * Otherwise, from last tag to HEAD.
 */
function getCommitRange(): string | null {
  if (commitRange) return commitRange;
  const lastTag = getLastTag();
  if (!lastTag) return null;
  return `${lastTag}..HEAD`;
}

/**
 * Parse conventional commits from git log output.
 * Each commit is formatted as: type(scope): subject\nbody\n---
 */
function parseCommits(range: string): Array<{
  type: string;
  scope: string | null;
  subject: string;
  body: string;
  breaking: boolean;
}> {
  const format = "%s%n%b%n---";
  const raw = run(`git log ${range} --format=${format} --no-merges`);

  if (!raw) return [];

  const blocks = raw.split("\n---\n").filter(Boolean);
  return blocks.map(
    (
      block: string,
    ): {
      type: string;
      scope: string | null;
      subject: string;
      body: string;
      breaking: boolean;
    } => {
      const lines = block.trim().split("\n");
      const firstLine = lines[0];
      const body = lines.slice(1).join("\n");

      // Parse "type(scope): subject" or "type: subject"
      const match = firstLine.match(/^(\w+)(?:\(([^)]+)\))?!?:\s+(.+)$/);
      if (!match)
        return {
          type: "",
          scope: null,
          subject: firstLine,
          body,
          breaking: false,
        };

      const type = match[1];
      const scope = match[2] ?? null;
      const subject = match[3];
      const breaking =
        body.includes("BREAKING CHANGE:") || firstLine.includes("!");

      return { type, scope, subject, body, breaking };
    },
  );
}

/**
 * Determine bump type from commits.
 * Priority: major (breaking) > minor (feat) > patch (any conventional commit)
 */
function determineBumpType(
  commits: Array<{ type: string; breaking: boolean }>,
): "major" | "minor" | "patch" | "none" {
  let hasMajor = false;
  let hasMinor = false;

  for (const c of commits) {
    if (c.breaking) {
      hasMajor = true;
    } else if (c.type === "feat") {
      hasMinor = true;
    }
  }

  if (hasMajor) return "major";
  if (hasMinor) return "minor";
  if (commits.length > 0) return "patch";
  return "none";
}

/**
 * Bump a semver version.
 */
function bumpVersion(
  version: string,
  type: "major" | "minor" | "patch",
): string {
  const [major, minor, patch] = version.split(".").map(Number);
  if (type === "major") return `${major + 1}.0.0`;
  if (type === "minor") return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

/**
 * Read current version from deno.json.
 */
function readVersion(): string {
  const content = Deno.readTextFileSync("deno.json");
  const parsed = JSON.parse(content);
  return parsed.version as string;
}

/**
 * Write new version to deno.json.
 */
function writeVersion(version: string): void {
  const content = Deno.readTextFileSync("deno.json");
  const parsed = JSON.parse(content);
  parsed.version = version;
  Deno.writeTextFileSync("deno.json", JSON.stringify(parsed, null, 2) + "\n");
}

/**
 * Get today's date in YYYY-MM-DD format.
 */
function today(): string {
  return new Date().toISOString().split("T")[0];
}

/**
 * Format changelog entry.
 */
function formatChangelog(
  version: string,
  commits: Array<{ type: string; subject: string }>,
): string {
  const sections: Record<string, string[]> = {};

  for (const c of commits) {
    const section =
      c.type === "feat" ? "Features" : c.type === "fix" ? "Bug Fixes" : "Other";
    if (!sections[section]) sections[section] = [];
    sections[section].push(`- ${c.subject}`);
  }

  const lines: string[] = [];
  for (const [section, items] of Object.entries(sections)) {
    if (items.length > 0) {
      lines.push(`### ${section}`);
      lines.push(...items);
      lines.push("");
    }
  }

  return `## [${version}] - ${today()}

${lines.join("\n")}`;
}

/**
 * Append changelog entry after the [Unreleased] section.
 */
function appendChangelog(entry: string): void {
  const content = Deno.readTextFileSync("CHANGELOG.md");
  const unreleasedIdx = content.indexOf("## [Unreleased]");
  if (unreleasedIdx === -1) {
    // No unreleased section, append after header
    Deno.writeTextFileSync(
      "CHANGELOG.md",
      content.trimEnd() + "\n\n" + entry + "\n",
    );
  } else {
    const before = content.slice(0, unreleasedIdx);
    const after = content.slice(unreleasedIdx);
    Deno.writeTextFileSync("CHANGELOG.md", before + entry + "\n\n" + after);
  }
}

// Main execution
const range = getCommitRange();

if (!range) {
  // No previous tag — this is a first release, treat all commits as patch
  console.log("BUMP_TYPE=patch");
  console.log("NEW_VERSION=0.1.0");
  Deno.exit(0);
}

const commits = parseCommits(range);
const bumpType = determineBumpType(commits);

if (bumpType === "none") {
  console.log("BUMP_TYPE=none");
  Deno.exit(0);
}

const currentVersion = readVersion();
const newVersion = bumpVersion(currentVersion, bumpType);

writeVersion(newVersion);
appendChangelog(formatChangelog(newVersion, commits));

console.log(`BUMP_TYPE=${bumpType}`);
console.log(`NEW_VERSION=${newVersion}`);
