#!/usr/bin/env -S deno run -A
// deno-lint-ignore-file no-explicit-any

/**
 * Tests for the OpenAPI skill builder.
 * Run with: deno test -A scripts/build_skill_test.ts
 */

import * as path from "path";
import { fromFileUrl } from "jsr:@std/path@^1.1.2";
import { assertEquals, assertExists, assertStringIncludes } from "jsr:@std/assert@^1.0.5";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const SPEC_DIR = new URL("../examples/", import.meta.url);
const OUT_DIR = await Deno.makeTempDir({ prefix: "openapi-builder-test-" });
const PETSTORE_SIMPLE = new URL("petstore-openapi.json", SPEC_DIR);
const PETSTORE_COMPLEX = new URL("petstore-complex.json", SPEC_DIR);

// Always resolve build_skill.ts relative to this file's location.
const SCRIPTS_DIR = path.dirname(fromFileUrl(import.meta.url));
const BUILDER_SCRIPT = path.join(SCRIPTS_DIR, "build_skill.ts");

async function runBuild(inputUrl: URL, name: string): Promise<string> {
  const out = path.join(OUT_DIR, name);
  const inputPath = path.resolve(inputUrl.pathname);
  const cmd = new Deno.Command(Deno.execPath(), {
    args: [
      "run",
      "-A",
      BUILDER_SCRIPT,
      "--input",
      inputPath,
      "--name",
      name,
      "--out",
      out,
    ],
  });
  const { code } = await (await cmd.spawn()).status;
  if (code !== 0) throw new Error(`build_skill.ts exited with code ${code}`);
  return out;
}

// ---------------------------------------------------------------------------
// Ref resolution tests
// ---------------------------------------------------------------------------

Deno.test("ref resolution: $ref in parameters is expanded", async () => {
  const out = await runBuild(PETSTORE_COMPLEX, "ref-params");
  const ops = JSON.parse(
    await Deno.readTextFile(path.join(out, "generated", "operations.json")),
  ) as any[];
  const getPet = ops.find((o) => o.operationId === "getPet");
  assertExists(getPet, "getPet operation should exist");

  // PetId parameter comes from a $ref
  /* deno-lint-ignore no-explicit-any */
  const petIdParam = getPet.parameters.find((p: any) => p.name === "petId");
  assertExists(petIdParam, "petId param should be resolved");
  assertEquals(petIdParam.in, "path");
  assertEquals(petIdParam.required, true);
  assertEquals(petIdParam.schema?.type, "string");
  assertEquals(petIdParam.schema?.format, "uuid");
});

Deno.test(
  "ref resolution: $ref in requestBody schema is expanded",
  async () => {
    const out = await runBuild(PETSTORE_COMPLEX, "ref-body");
    const ops = JSON.parse(
      await Deno.readTextFile(path.join(out, "generated", "operations.json")),
    ) as any[];
    const createPet = ops.find((o) => o.operationId === "createPet");
    assertExists(createPet);
    assertExists(createPet.requestBody, "createPet should have a requestBody");
    assertEquals(createPet.requestBody.required, true);
    assertEquals(createPet.requestBody.contentTypes, ["application/json"]);
    assertExists(
      createPet.requestBody.schema,
      "schema should be resolved from $ref",
    );
    // CreatePetRequest is { required: ["name"], properties: { name, species, status } }
    assertEquals(createPet.requestBody.schema?.required, ["name"]);
    assertExists(createPet.requestBody.schema?.properties?.name);
  },
);

Deno.test("ref resolution: $ref in responses is expanded", async () => {
  const out = await runBuild(PETSTORE_COMPLEX, "ref-responses");
  const ops = JSON.parse(
    await Deno.readTextFile(path.join(out, "generated", "operations.json")),
  ) as any[];
  const listPets = ops.find((o) => o.operationId === "listPets");
  assertExists(listPets, "listPets should exist");
  assertExists(listPets.responses["200"], "200 response should exist");
  assertExists(
    listPets.responses["200"].schema,
    "200 schema should be resolved",
  );
  // PetListResponse has properties: data, total, limit, offset
  assertExists(listPets.responses["200"].schema?.properties?.data);
  assertExists(listPets.responses["200"].schema?.properties?.total);
});

Deno.test("ref resolution: allOf is preserved in schema", async () => {
  const out = await runBuild(PETSTORE_COMPLEX, "ref-allof");
  const ops = JSON.parse(
    await Deno.readTextFile(path.join(out, "generated", "operations.json")),
  ) as any[];
  const getPet = ops.find((o) => o.operationId === "getPet");
  // Pet is allOf[PetBase, { id, tags }]
  assertExists(
    getPet.responses["200"].schema?.allOf,
    "Pet schema should have allOf",
  );
  assertEquals(getPet.responses["200"].schema?.allOf?.length, 2);
});

// ---------------------------------------------------------------------------
// Auth scheme tests
// ---------------------------------------------------------------------------

Deno.test("auth: bearerAuth appears in global auth hints", async () => {
  const out = await runBuild(PETSTORE_SIMPLE, "auth-bearer");
  const manifest = JSON.parse(
    await Deno.readTextFile(path.join(out, "generated", "manifest.json")),
    /* deno-lint-ignore no-explicit-any */
  ) as any;

  /* deno-lint-ignore no-explicit-any */
  const bearer = manifest.authHints.find(
    (h: any) => h.schemeName === "bearerAuth",
  );
  assertExists(bearer, "bearerAuth should be in global auth hints");
  assertEquals(bearer.type, "http");
  assertEquals(bearer.scheme, "bearer");
});

Deno.test("auth: OAuth2 appears in per-operation hints when used", async () => {
  const out = await runBuild(PETSTORE_COMPLEX, "auth-oauth2");
  const ops = JSON.parse(
    await Deno.readTextFile(path.join(out, "generated", "operations.json")),
  ) as any[];
  const listOrders = ops.find((o) => o.operationId === "listOrders");
  assertExists(listOrders);
  /* deno-lint-ignore no-explicit-any */
  const oauth2 = listOrders.authHints.find((h: any) => h.type === "oauth2");
  assertExists(oauth2, "oauth2 should appear in listOrders auth hints");
  assertEquals(oauth2.scopes.length, 4, "Should have 4 OAuth2 scopes");
  assertEquals(oauth2.scopes, [
    "pets:read",
    "pets:write",
    "orders:read",
    "orders:write",
  ]);
});

Deno.test("auth: apiKey appears with correct in/name", async () => {
  const out = await runBuild(PETSTORE_COMPLEX, "auth-apikey");
  const ops = JSON.parse(
    await Deno.readTextFile(path.join(out, "generated", "operations.json")),
  ) as any[];
  const listPets = ops.find((o) => o.operationId === "listPets");
  /* deno-lint-ignore no-explicit-any */
  const apiKey = listPets.authHints.find((h: any) => h.type === "apiKey");
  assertExists(apiKey, "apiKeyAuth should appear");
  assertEquals(apiKey.name, "X-API-Key");
  assertEquals(apiKey.in, "header");
});

// ---------------------------------------------------------------------------
// Output file tests
// ---------------------------------------------------------------------------

Deno.test("output: all required files are generated", async () => {
  const out = await runBuild(PETSTORE_SIMPLE, "output-files");

  const required = [
    "SKILL.md",
    "README.md",
    "deno.json",
    ".env.example",
    "scripts/call_api.ts",
    "scripts/list_operations.ts",
    "scripts/shared.ts",
    "scripts/env.ts",
    "scripts/validate_env.ts",
    "generated/manifest.json",
    "generated/operations.json",
  ];

  for (const f of required) {
    const stat = await Deno.stat(path.join(out, f));
    assertEquals(stat.size > 0, true, `${f} should exist and be non-empty`);
  }
});

Deno.test(
  "output: per-operation wrapper exists for each operation",
  async () => {
    const out = await runBuild(PETSTORE_SIMPLE, "output-ops");
    const manifest = JSON.parse(
      await Deno.readTextFile(path.join(out, "generated", "manifest.json")),
    ) as any;
    for (const op of manifest.operations) {
      const filename = op.operationId.replace(/[^a-zA-Z0-9._-]+/g, "_") + ".ts";
      const filePath = path.join(out, "scripts", "operations", filename);
      const stat = await Deno.stat(filePath);
      assertEquals(
        stat.size > 0,
        true,
        `${filename} should exist and be non-empty`,
      );
    }
  },
);

Deno.test("output: deno.json contains all expected tasks", async () => {
  const out = await runBuild(PETSTORE_SIMPLE, "output-deno");
  const denoJson = JSON.parse(
    await Deno.readTextFile(path.join(out, "deno.json")),
    /* deno-lint-ignore no-explicit-any */
  ) as any;

  assertEquals(typeof denoJson.tasks, "object");
  assertExists(denoJson.tasks["list-operations"]);
  assertExists(denoJson.tasks["call"]);
  assertExists(denoJson.tasks["validate-env"]);
  for (
    const op of (
      JSON.parse(
        await Deno.readTextFile(path.join(out, "generated", "manifest.json")),
        /* deno-lint-ignore no-explicit-any */
      ) as any
    ).operations
  ) {
    assertExists(
      denoJson.tasks[`op:${op.operationId}`],
      `op:${op.operationId} task should exist`,
    );
  }
});

Deno.test("output: SKILL.md contains expected frontmatter fields", async () => {
  const out = await runBuild(PETSTORE_SIMPLE, "output-skillsmd");
  const content = await Deno.readTextFile(path.join(out, "SKILL.md"));

  assertStringIncludes(content, "name: output-skillsmd");
  assertStringIncludes(content, "allowed-tools:");
  assertStringIncludes(content, "## Operations");
  assertStringIncludes(content, "deno task list-operations");
});

Deno.test("output: .env.example contains API_BASE_URL", async () => {
  const out = await runBuild(PETSTORE_SIMPLE, "output-env");
  const content = await Deno.readTextFile(path.join(out, ".env.example"));

  assertStringIncludes(content, "API_BASE_URL=");
  assertStringIncludes(content, "API_TOKEN=");
});

// ---------------------------------------------------------------------------
// Parameter schema details
// ---------------------------------------------------------------------------

Deno.test("parameter schema: enum values are captured", async () => {
  const out = await runBuild(PETSTORE_COMPLEX, "param-enum");
  const ops = JSON.parse(
    await Deno.readTextFile(path.join(out, "generated", "operations.json")),
  ) as any[];
  const listPets = ops.find((o) => o.operationId === "listPets");
  /* deno-lint-ignore no-explicit-any */
  const statusParam = listPets.parameters.find((p: any) => p.name === "status");
  assertEquals(statusParam.schema?.enum, ["available", "pending", "sold"]);
  assertEquals(statusParam.schema?.default, "available");
});

Deno.test("parameter schema: numeric constraints are captured", async () => {
  const out = await runBuild(PETSTORE_COMPLEX, "param-numeric");
  const ops = JSON.parse(
    await Deno.readTextFile(path.join(out, "generated", "operations.json")),
  ) as any[];
  const listPets = ops.find((o) => o.operationId === "listPets");
  /* deno-lint-ignore no-explicit-any */
  const limitParam = listPets.parameters.find((p: any) => p.name === "limit");
  assertEquals(limitParam.schema?.minimum, 1);
  assertEquals(limitParam.schema?.maximum, 100);
  assertEquals(limitParam.schema?.default, 20);
});

// ---------------------------------------------------------------------------
// Fixture comparison tests — verify generated output matches stored fixtures
// ---------------------------------------------------------------------------

interface FixtureExample {
  name: string;
  input: URL;
  expectedDir: URL;
}

const FIXTURE_EXAMPLES: FixtureExample[] = [
  {
    name: "petstore-lite",
    input: new URL(
      "../examples/basic/petstore-lite/input/openapi.json",
      import.meta.url,
    ),
    expectedDir: new URL(
      "../examples/basic/petstore-lite/expected",
      import.meta.url,
    ),
  },
  {
    name: "petstore-complex",
    input: new URL(
      "../examples/advanced/petstore-complex/input/openapi.json",
      import.meta.url,
    ),
    expectedDir: new URL(
      "../examples/advanced/petstore-complex/expected",
      import.meta.url,
    ),
  },
  {
    name: "httpbin",
    input: new URL(
      "../examples/public/httpbin/input/openapi.json",
      import.meta.url,
    ),
    expectedDir: new URL(
      "../examples/public/httpbin/expected",
      import.meta.url,
    ),
  },
];

/** Recursively collect all file entries (relative paths → content) under a directory. */
async function dirFiles(dirUrl: URL): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  const dirPath = dirUrl.pathname;
  for await (const entry of Deno.readDir(dirPath)) {
    const entryPath = path.join(dirPath, entry.name);
    if (entry.isDirectory) {
      const sub = await dirFiles(new URL(`file://${entryPath}`));
      for (const [rel, content] of sub) {
        files.set(path.join(entry.name, rel), content);
      }
    } else if (entry.isFile) {
      const rel = entry.name;
      files.set(rel, await Deno.readTextFile(entryPath));
    }
  }
  return files;
}

/** Assert two directory trees are identical; reports first difference. */
async function assertDirIdentical(
  expectedUrl: URL,
  actualUrl: URL,
  label: string,
): Promise<void> {
  const expectedFiles = await dirFiles(expectedUrl);
  const actualFiles = await dirFiles(actualUrl);

  const allKeys = new Set([...expectedFiles.keys(), ...actualFiles.keys()]);
  for (const rel of allKeys) {
    if (!expectedFiles.has(rel)) {
      assertEquals(
        actualFiles.get(rel),
        undefined,
        `${label}: unexpected file ${rel}`,
      );
    } else if (!actualFiles.has(rel)) {
      assertEquals(
        expectedFiles.get(rel),
        undefined,
        `${label}: missing file ${rel}`,
      );
    } else {
      assertEquals(
        actualFiles.get(rel),
        expectedFiles.get(rel),
        `${label}: content mismatch for ${rel}`,
      );
    }
  }
}

for (const fixture of FIXTURE_EXAMPLES) {
  Deno.test(`fixture: ${fixture.name} generates identical output`, async () => {
    const out = await runBuild(fixture.input, fixture.name);
    await assertDirIdentical(
      fixture.expectedDir,
      new URL(`file://${out}`),
      fixture.name,
    );
    await Deno.remove(out, { recursive: true });
  });

  Deno.test(
    `fixture: ${fixture.name} produces non-empty snapshots.md`,
    async () => {
      const out = await runBuild(fixture.input, fixture.name);
      const snapPath = path.join(out, "generated", "snapshots.md");
      const stat = await Deno.stat(snapPath);
      assertEquals(stat.size > 0, true, "snapshots.md should be non-empty");
      await Deno.remove(out, { recursive: true });
    },
  );
}

// ---------------------------------------------------------------------------
// Cleanup
// ---------------------------------------------------------------------------

Deno.test("cleanup: remove temp output dir", async () => {
  await Deno.remove(OUT_DIR, { recursive: true });
});

// ---------------------------------------------------------------------------
// Re-exports for asserts used
// ---------------------------------------------------------------------------
