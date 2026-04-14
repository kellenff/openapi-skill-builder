#!/usr/bin/env -S deno run -A

import { parseArgs } from "flags";
import * as yaml from "yaml";
import * as path from "path";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface SchemaDetail {
  type?: string;
  format?: string;
  enum?: unknown[];
  default?: unknown;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  description?: string;
  items?: SchemaDetail;
  properties?: Record<string, SchemaDetail>;
  required?: string[];
  $ref?: string;
  example?: unknown;
  examples?: unknown[];
  allOf?: SchemaDetail[];
  oneOf?: SchemaDetail[];
  anyOf?: SchemaDetail[];
  nullable?: boolean;
  additionalProperties?: boolean | SchemaDetail;
}

interface ParameterRecord {
  name: string;
  in: "query" | "path" | "header" | "cookie";
  required: boolean;
  description?: string;
  schema?: SchemaDetail;
}

interface RequestBodyRecord {
  required: boolean;
  contentTypes: string[];
  schema?: SchemaDetail;
  example?: unknown;
}

interface AuthHint {
  schemeName: string;
  type: string;
  scheme?: string;
  bearerFormat?: string;
  in?: string;
  name?: string;
  flows?: Record<string, unknown>;
  scopes?: string[];
}

interface OperationRecord {
  operationId: string;
  method: string;
  path: string;
  summary?: string;
  description?: string;
  tags: string[];
  parameters: ParameterRecord[];
  requestBody?: RequestBodyRecord;
  responses: Record<string, { description: string; schema?: SchemaDetail }>;
  security: unknown;
  authHints: AuthHint[];
}

interface BuildManifest {
  skillName: string;
  source: string;
  title?: string;
  version?: string;
  openapi?: string;
  servers: string[];
  operations: OperationRecord[];
  securitySchemes: Record<string, unknown>;
  authHints: AuthHint[];
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

const args = parseArgs(Deno.args, {
  string: ["input", "name", "out"],
  boolean: ["help"],
  default: { help: false },
});

if (args.help || !args.input || !args.name || !args.out) {
  console.log(`Usage:
  deno run -A skills/openapi-skill-builder/scripts/build_skill.ts \\
    --input <file-or-url> \\
    --name <skill-name> \\
    --out <output-dir>`);
  Deno.exit(args.help ? 0 : 1);
}

const source = String(args.input);
const skillName = String(args.name);
const outDir = path.resolve(String(args.out));

// Resolve the input to an absolute path, then normalize to a relative one
// if it lives under the examples/ directory so that fixture paths are stable
// across different workspace locations.
const absSource = path.resolve(source);
const scriptsDir = path.dirname(path.fromFileUrl(import.meta.url));
const examplesDir = path.join(scriptsDir, "..", "examples");
// Use "/" as path separator (works on Unix; on Windows path.join always uses backslash anyway).
const relSource = absSource.startsWith(examplesDir + "/")
  ? path.relative(path.dirname(examplesDir), absSource)
  : absSource;

const raw = await loadText(absSource);
const spec = parseSpec(raw, absSource);
const manifest = buildManifest(skillName, relSource, spec);
await emitSkill(outDir, manifest);
console.log(`Generated skill at ${outDir}`);

// ---------------------------------------------------------------------------
// Loader / parser
// ---------------------------------------------------------------------------

async function loadText(input: string): Promise<string> {
  if (/^https?:\/\//i.test(input)) {
    const res = await fetch(input);
    if (!res.ok) {
      throw new Error(`Failed to fetch spec: ${res.status} ${res.statusText}`);
    }
    return await res.text();
  }
  return await Deno.readTextFile(path.resolve(input));
}

function parseSpec(raw: string, sourceName: string): Record<string, unknown> {
  const trimmed = raw.trim();
  try {
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      return JSON.parse(raw);
    }
    return yaml.parse(raw) as Record<string, unknown>;
  } catch (error) {
    throw new Error(
      `Failed to parse OpenAPI spec (${sourceName}): ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
}

// ---------------------------------------------------------------------------
// $ref resolution
// ---------------------------------------------------------------------------

/** Resolve a JSON Pointer string like "#/components/schemas/Foo" against the spec root. */
function resolveRef<T = unknown>(
  spec: Record<string, unknown>,
  ref: string,
): T | undefined {
  if (!ref.startsWith("#/")) return undefined;
  const parts = ref
    .slice(2)
    .split("/")
    .map((p) => p.replace(/~1/g, "/").replace(/~0/g, "~"));
  let current: unknown = spec;
  for (const part of parts) {
    if (current === null || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current as T;
}

/** Recursively resolve all $ref nodes in an object/array tree. */
function resolveRefsInTree<T>(spec: Record<string, unknown>, node: T): T {
  if (node === null || typeof node !== "object") return node;
  if (Array.isArray(node)) {
    return node.map((v) => resolveRefsInTree(spec, v)) as T;
  }
  const obj = node as Record<string, unknown>;
  if (typeof obj.$ref === "string") {
    const resolved = resolveRef(spec, obj.$ref);
    if (resolved !== undefined) return resolveRefsInTree(spec, resolved as T);
  }
  const result: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    result[k] = resolveRefsInTree(spec, v);
  }
  return result as T;
}

/** One-level $ref resolution — expands { $ref: "#/..." } to the referenced value. */
function resolveRefOnce<T>(spec: Record<string, unknown>, node: T): T {
  if (node === null || typeof node !== "object") return node;
  const obj = node as Record<string, unknown>;
  if (typeof obj.$ref === "string") {
    const resolved = resolveRef(spec, obj.$ref);
    if (resolved !== undefined) return resolveRefsInTree(spec, resolved as T);
  }
  return node;
}

// ---------------------------------------------------------------------------
// Schema normalization
// ---------------------------------------------------------------------------

function normalizeSchema(schema: unknown): SchemaDetail | undefined {
  if (!schema || typeof schema !== "object") return undefined;
  const s = schema as Record<string, unknown>;
  const out: SchemaDetail = {};
  if (typeof s.type === "string") out.type = s.type;
  if (typeof s.format === "string") out.format = s.format;
  if (Array.isArray(s.enum)) out.enum = s.enum;
  if (s.default !== undefined) out.default = s.default;
  if (typeof s.minimum === "number") out.minimum = s.minimum;
  if (typeof s.maximum === "number") out.maximum = s.maximum;
  if (typeof s.minLength === "number") out.minLength = s.minLength;
  if (typeof s.maxLength === "number") out.maxLength = s.maxLength;
  if (typeof s.pattern === "string") out.pattern = s.pattern;
  if (typeof s.description === "string") out.description = s.description;
  if (s.example !== undefined) out.example = s.example;
  if (Array.isArray(s.examples)) out.examples = s.examples;
  if (typeof s.nullable === "boolean") out.nullable = s.nullable;
  if (s.additionalProperties !== undefined) {
    out.additionalProperties = s.additionalProperties === true
      ? true
      : typeof s.additionalProperties === "object"
      ? normalizeSchema(s.additionalProperties)
      : false;
  }
  if (s.items && typeof s.items === "object") {
    out.items = normalizeSchema(s.items);
  }
  if (s.properties && typeof s.properties === "object") {
    out.properties = {};
    for (
      const [pk, pv] of Object.entries(
        s.properties as Record<string, unknown>,
      )
    ) {
      (out.properties as Record<string, SchemaDetail>)[pk] = normalizeSchema(pv) ?? {};
    }
  }
  if (Array.isArray(s.required)) out.required = s.required.map(String);
  if (Array.isArray(s.allOf)) {
    out.allOf = s.allOf.map((v) => normalizeSchema(v) ?? {});
  }
  if (Array.isArray(s.oneOf)) {
    out.oneOf = s.oneOf.map((v) => normalizeSchema(v) ?? {});
  }
  if (Array.isArray(s.anyOf)) {
    out.anyOf = s.anyOf.map((v) => normalizeSchema(v) ?? {});
  }
  return out;
}

// ---------------------------------------------------------------------------
// Manifest builder
// ---------------------------------------------------------------------------

function buildManifest(
  skillName: string,
  source: string,
  spec: Record<string, unknown>,
): BuildManifest {
  // Fully resolve all $refs in the spec once for cheap subsequent lookups.
  const resolved = resolveRefsInTree<Record<string, unknown>>(
    spec,
    spec,
  ) as Record<string, unknown>;

  const securitySchemes = (resolved.components as Record<string, unknown> | undefined)
    ?.securitySchemes ?? ({} as Record<string, unknown>);
  // Global security from the RAW spec so $ref keys are preserved.
  const rawGlobalSecurity = (spec.security as Array<Record<string, unknown>> | undefined) ?? [];
  const resolvedGlobalSecurity =
    (resolved.security as Array<Record<string, unknown>> | undefined) ?? [];
  const paths = (resolved.paths as Record<string, unknown>) ?? {};

  const operations: OperationRecord[] = [];

  for (const [routePath, methods] of Object.entries(paths)) {
    if (!methods || typeof methods !== "object") continue;
    const methodsObj = methods as Record<string, unknown>;
    // Path-level params from the resolved view.
    const pathLevelParams = (
      (methodsObj.parameters as Array<Record<string, unknown>> | undefined) ??
        []
    ).map((p) => normalizeParameter(resolved, p));
    // Path-level params from the raw spec (to preserve $ref keys for auth resolution).
    const _rawPathParams = (
      (methodsObj.parameters as Array<Record<string, unknown>> | undefined) ??
        []
    ).map((p) => ((p as Record<string, unknown>).name ? p : p));

    for (const [method, op] of Object.entries(methodsObj)) {
      const normalizedMethod = method.toUpperCase();
      if (
        !["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"].includes(
          normalizedMethod,
        )
      ) {
        continue;
      }

      const operation = op as Record<string, unknown>;
      // Raw operation from spec (preserves $ref keys in security).
      const rawOp = (spec.paths as Record<string, Record<string, unknown>>)?.[
        routePath
      ]?.[method] as Record<string, unknown> | undefined;

      const parameters: ParameterRecord[] = [
        ...pathLevelParams,
        ...(
          (operation.parameters as
            | Array<Record<string, unknown>>
            | undefined) ?? []
        ).map((p) => normalizeParameter(resolved, p)),
      ];

      // Use raw security so that $ref keys are not lost after resolution.
      const rawSecurity: Array<Record<string, unknown>> =
        (rawOp?.security as Array<Record<string, unknown>> | undefined) ??
          rawGlobalSecurity;
      const effectiveSecurity = operation.security ?? resolvedGlobalSecurity;

      operations.push({
        operationId: String(
          operation.operationId ?? makeOperationId(normalizedMethod, routePath),
        ),
        method: normalizedMethod,
        path: routePath,
        summary: operation.summary ? String(operation.summary) : undefined,
        description: operation.description ? String(operation.description) : undefined,
        tags: Array.isArray(operation.tags) ? operation.tags.map(String) : [],
        parameters,
        requestBody: normalizeRequestBody(
          resolved,
          operation.requestBody as Record<string, unknown> | undefined,
        ),
        responses: normalizeResponses(
          resolved,
          operation.responses as Record<string, unknown> | undefined,
        ),
        security: effectiveSecurity,
        authHints: resolveAuthHints(
          rawSecurity,
          securitySchemes as Record<string, unknown>,
        ),
      });
    }
  }

  return {
    skillName,
    source,
    title: resolved.info ? String((resolved.info as Record<string, unknown>).title) : undefined,
    version: resolved.info ? String((resolved.info as Record<string, unknown>).version) : undefined,
    openapi: resolved.openapi ? String(resolved.openapi) : undefined,
    servers: Array.isArray(resolved.servers)
      ? resolved.servers
        .map((s: unknown) => {
          const server = s as Record<string, unknown>;
          return server?.url ? String(server.url) : "";
        })
        .filter(Boolean)
      : [],
    operations,
    securitySchemes: securitySchemes as Record<string, unknown>,
    authHints: uniqueAuthHints(
      resolveAuthHints(
        rawGlobalSecurity,
        securitySchemes as Record<string, unknown>,
      ),
    ),
  };
}

function resolveAuthHints(
  rawSecurity: Array<Record<string, unknown>>,
  securitySchemes: Record<string, unknown>,
): AuthHint[] {
  const out: AuthHint[] = [];
  for (const requirement of rawSecurity) {
    // Handle { "$ref": "#/components/securitySchemes/oauth2" } directly in security.
    if ("$ref" in requirement && typeof requirement["$ref"] === "string") {
      const ref = requirement["$ref"] as string;
      const schemeName = ref.split("/").pop() ?? "";
      const scheme = securitySchemes[schemeName] as
        | Record<string, unknown>
        | undefined;
      if (scheme) {
        out.push(makeAuthHint(schemeName, scheme));
      }
      continue;
    }
    for (const [schemeName, _scopes] of Object.entries(requirement)) {
      if (typeof schemeName !== "string") continue;
      // Skip synthetic keys that leaked from resolved refs.
      if (
        schemeName === "$ref" ||
        schemeName === "type" ||
        schemeName === "flows"
      ) {
        continue;
      }
      const scheme = securitySchemes[schemeName] as
        | Record<string, unknown>
        | undefined;
      if (!scheme) continue;
      out.push(makeAuthHint(schemeName, scheme));
    }
  }
  return uniqueAuthHints(out);
}

function makeAuthHint(
  schemeName: string,
  scheme: Record<string, unknown>,
): AuthHint {
  const hint: AuthHint = {
    schemeName,
    type: String(scheme.type ?? "unknown"),
    scheme: scheme.scheme as string | undefined,
    bearerFormat: scheme.bearerFormat as string | undefined,
    in: scheme.in as string | undefined,
    name: scheme.name as string | undefined,
  };
  if (scheme.type === "oauth2") {
    hint.flows = scheme.flows as Record<string, unknown>;
    hint.scopes = collectScopes({ [schemeName]: scheme });
  }
  return hint;
}

function uniqueAuthHints(hints: AuthHint[]): AuthHint[] {
  const seen = new Set<string>();
  return hints.filter((h) => {
    const key = `${h.schemeName}:${h.type}:${h.scheme ?? ""}:${h.in ?? ""}:${h.name ?? ""}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function collectScopes(schemes: Record<string, unknown>): string[] {
  const scopes: string[] = [];
  for (const [, scheme] of Object.entries(schemes)) {
    if (!scheme || typeof scheme !== "object") continue;
    const s = scheme as Record<string, unknown>;
    if (s.type !== "oauth2" || !s.flows || typeof s.flows !== "object") {
      continue;
    }
    for (const [, flow] of Object.entries(s.flows as Record<string, unknown>)) {
      if (!flow || typeof flow !== "object") continue;
      const f = flow as Record<string, unknown>;
      // Scopes can be an array of strings OR a map of scope→description.
      if (Array.isArray(f.scopes)) {
        for (const scope of f.scopes) {
          if (typeof scope === "string") scopes.push(scope);
        }
      } else if (f.scopes && typeof f.scopes === "object") {
        // Object form: { "pets:read": "Read pets", ... } — keys are scope names.
        for (
          const scopeName of Object.keys(
            f.scopes as Record<string, unknown>,
          )
        ) {
          scopes.push(scopeName);
        }
      }
    }
  }
  return [...new Set(scopes)];
}

function makeOperationId(method: string, routePath: string): string {
  return `${method.toLowerCase()}_${
    routePath.replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_+|_+$/g, "")
  }`;
}

function toScriptFileName(operationId: string): string {
  return operationId.replace(/[^a-zA-Z0-9._-]+/g, "_") + ".ts";
}

function normalizeParameter(
  spec: Record<string, unknown>,
  parameter: Record<string, unknown>,
): ParameterRecord {
  const raw = resolveRefOnce(spec, parameter) as Record<string, unknown>;
  return {
    name: String(raw.name ?? raw.$ref ?? "unknown"),
    in: String(raw.in ?? "query") as ParameterRecord["in"],
    required: Boolean(raw.required),
    description: typeof raw.description === "string" ? raw.description : undefined,
    schema: normalizeSchema(raw.schema),
  };
}

function normalizeRequestBody(
  spec: Record<string, unknown>,
  requestBody: Record<string, unknown> | undefined,
): RequestBodyRecord | undefined {
  if (!requestBody || typeof requestBody !== "object") return undefined;
  const raw = resolveRefOnce(spec, requestBody) as Record<string, unknown>;
  const content = (raw.content ?? {}) as Record<
    string,
    Record<string, unknown>
  >;
  const contentTypes = Object.keys(content);
  if (!contentTypes.length) return undefined;
  let schema: SchemaDetail | undefined;
  let example: unknown;
  let examples: unknown[] | undefined;
  for (const [, ctEntry] of Object.entries(content)) {
    if (!ctEntry || typeof ctEntry !== "object") continue;
    if (ctEntry.schema) {
      schema = normalizeSchema(resolveRefOnce(spec, ctEntry.schema));
    }
    if ("example" in ctEntry) {
      example = (ctEntry as Record<string, unknown>).example;
    }
    if (Array.isArray((ctEntry as Record<string, unknown>).examples)) {
      examples = (ctEntry as Record<string, unknown>).examples as unknown[];
    }
    break;
  }
  return {
    required: Boolean(raw.required),
    contentTypes,
    schema,
    example: example ?? examples,
  };
}

function normalizeResponses(
  spec: Record<string, unknown>,
  responses: Record<string, unknown> | undefined,
): Record<string, { description: string; schema?: SchemaDetail }> {
  if (!responses || typeof responses !== "object") return {};
  const out: Record<string, { description: string; schema?: SchemaDetail }> = {};
  for (const [code, resp] of Object.entries(responses)) {
    if (!resp || typeof resp !== "object") continue;
    const r = resolveRefOnce(spec, resp) as Record<string, unknown>;
    const content = (r.content ?? {}) as Record<
      string,
      Record<string, unknown>
    >;
    let schema: SchemaDetail | undefined;
    for (const [, ctEntry] of Object.entries(content)) {
      if (ctEntry && typeof ctEntry === "object" && ctEntry.schema) {
        schema = normalizeSchema(resolveRefOnce(spec, ctEntry.schema));
        break;
      }
    }
    out[code] = {
      description: typeof r.description === "string" ? r.description : "",
      schema,
    };
  }
  return out;
}

// ---------------------------------------------------------------------------
// File emission
// ---------------------------------------------------------------------------

async function emitSkill(
  outDir: string,
  manifest: BuildManifest,
): Promise<void> {
  await Deno.mkdir(path.join(outDir, "scripts", "operations"), {
    recursive: true,
  });
  await Deno.mkdir(path.join(outDir, "generated"), { recursive: true });

  await Deno.writeTextFile(
    path.join(outDir, "generated", "manifest.json"),
    JSON.stringify(manifest, null, 2) + "\n",
  );
  await Deno.writeTextFile(
    path.join(outDir, "generated", "operations.json"),
    JSON.stringify(manifest.operations, null, 2) + "\n",
  );
  await Deno.writeTextFile(
    path.join(outDir, "generated", "snapshots.md"),
    renderSnapshotsMd(manifest),
  );

  await Deno.writeTextFile(
    path.join(outDir, "SKILL.md"),
    renderSkillMd(manifest),
  );
  await Deno.writeTextFile(
    path.join(outDir, "README.md"),
    renderReadme(manifest),
  );
  await Deno.writeTextFile(
    path.join(outDir, "deno.json"),
    renderDenoJson(manifest),
  );
  await Deno.writeTextFile(
    path.join(outDir, ".env.example"),
    renderEnvExample(manifest),
  );
  await Deno.writeTextFile(
    path.join(outDir, "scripts", "call_api.ts"),
    renderCallApiTs(),
  );
  await Deno.writeTextFile(
    path.join(outDir, "scripts", "list_operations.ts"),
    renderListOpsTs(),
  );
  await Deno.writeTextFile(
    path.join(outDir, "scripts", "shared.ts"),
    renderSharedTs(),
  );
  await Deno.writeTextFile(
    path.join(outDir, "scripts", "env.ts"),
    renderEnvTs(),
  );
  await Deno.writeTextFile(
    path.join(outDir, "scripts", "validate_env.ts"),
    renderValidateEnvTs(manifest),
  );

  for (const operation of manifest.operations) {
    await Deno.writeTextFile(
      path.join(
        outDir,
        "scripts",
        "operations",
        toScriptFileName(operation.operationId),
      ),
      renderOperationWrapper(operation),
    );
  }
}

// ---------------------------------------------------------------------------
// Human-readable example snapshots
// ---------------------------------------------------------------------------

/** Render a human-readable markdown snapshot of all operations with example HTTP requests/responses. */
function renderSnapshotsMd(manifest: BuildManifest): string {
  const lines: string[] = [
    `# ${manifest.skillName} — Example Snapshots`,
    "",
    `_Generated from: ${manifest.source}_`,
    "",
  ];

  for (const op of manifest.operations) {
    const opExample = exampleForOperation(op);
    lines.push(
      ...renderOperationSnapshot(
        op,
        opExample,
        manifest.servers[0] ?? "https://example.com",
      ),
    );
  }

  return lines.join("\n") + "\n";
}

function exampleForOperation(op: OperationRecord): Record<string, unknown> {
  const example: Record<string, unknown> = {};

  // Parameters → example query/path segments
  for (const p of op.parameters) {
    const schema = p.schema;
    if (!schema) continue;
    if (p.in === "query" || p.in === "path") {
      if (schema.example !== undefined) {
        example[p.name] = schema.example;
      } else if (schema.enum?.length) {
        example[p.name] = schema.enum[0];
      } else if (schema.type === "integer" || schema.type === "number") {
        example[p.name] = schema.default ?? schema.minimum ?? 1;
      } else if (schema.type === "boolean") {
        example[p.name] = true;
      } else {
        example[p.name] = schema.default ?? `<${p.name}>`;
      }
    }
  }

  // requestBody example
  if (op.requestBody?.schema) {
    const bodyEx = exampleFromSchema(op.requestBody.schema);
    if (Object.keys(bodyEx).length > 0) example["__body"] = bodyEx;
  }

  return example;
}

function exampleFromSchema(
  schema: SchemaDetail | undefined,
): Record<string, unknown> {
  if (!schema) return {};
  if (schema.example !== undefined && typeof schema.example === "object") {
    return schema.example as Record<string, unknown>;
  }
  if (schema.$ref) return {}; // shouldn't happen post-resolution
  if (schema.type === "object" && schema.properties) {
    const obj: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(schema.properties)) {
      if (v.example !== undefined) {
        obj[k] = v.example;
      } else if (v.enum?.length) {
        obj[k] = v.enum[0];
      } else if (v.type === "integer" || v.type === "number") {
        obj[k] = v.default ?? v.minimum ?? 1;
      } else if (v.type === "boolean") {
        obj[k] = v.default ?? true;
      } else if (v.type === "array") {
        obj[k] = [];
      } else {
        obj[k] = v.default ?? `<${k}>`;
      }
    }
    return obj;
  }
  return {};
}

function renderOperationSnapshot(
  op: OperationRecord,
  example: Record<string, unknown>,
  server: string,
): string[] {
  const lines: string[] = [];

  // Operation header
  lines.push(`---`);
  lines.push("");
  lines.push(`## ${op.method} ${op.path}`);
  if (op.summary) lines.push(`_${op.summary}_`);
  lines.push("");

  // Quick-ref metadata table
  lines.push("| Field | Value |");
  lines.push("| --- | --- |");
  lines.push(`| operationId | \`${op.operationId}\` |`);
  lines.push(`| method | \`${op.method}\` |`);
  lines.push(`| path | \`${op.path}\` |`);
  if (op.summary) lines.push(`| summary | ${op.summary} |`);
  if (op.authHints.length) {
    const schemes = op.authHints.map((h) => h.schemeName).join(", ");
    lines.push(`| auth | ${schemes} |`);
  }
  lines.push("");

  // Parameters
  if (op.parameters.length) {
    lines.push(`### Parameters`);
    lines.push("");
    lines.push(
      "| Name | In | Required | Type | Default | Enum | Description |",
    );
    lines.push("| --- | --- | --- | --- | --- | --- | --- |");
    for (const p of op.parameters) {
      const s = p.schema;
      const type = s?.format ? `${s.type ?? "?"}/${s.format}` : (s?.type ?? "?");
      const def = s?.default !== undefined ? String(s.default) : "—";
      const en = s?.enum ? s.enum.join(", ") : "—";
      const desc = p.description ? p.description.replace(/\|/g, "\\|") : "—";
      lines.push(
        `| \`${p.name}\` | ${p.in} | ${
          p.required ? "yes" : "no"
        } | ${type} | ${def} | ${en} | ${desc} |`,
      );
    }
    lines.push("");
  }

  // Example HTTP request
  lines.push(`### Example Request`);
  lines.push("");
  lines.push("```http");
  const reqLines: string[] = [];

  // Build the request path, including query string from example params
  const { __body: _body, ...queryExample } = example;
  const qPairs = Object.entries(queryExample).filter(
    ([, v]) => v !== undefined,
  );
  const qStr = qPairs
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join("&");
  const reqPath = qPairs.length ? `${op.path}?${qStr}` : op.path;

  reqLines.push(`${op.method} ${reqPath} HTTP/1.1`);
  reqLines.push(`Host: ${server.replace(/^https?:\/\//, "")}`);

  // Auth header
  for (const h of op.authHints) {
    if (h.type === "http" && h.scheme === "bearer") {
      reqLines.push(`Authorization: Bearer <API_TOKEN>`);
    }
    if (h.type === "apiKey" && h.in === "header" && h.name) {
      reqLines.push(`${h.name}: <API_KEY>`);
    }
  }

  // Content-Type
  const contentType = op.requestBody ? "application/json" : undefined;
  if (contentType) reqLines.push(`Content-Type: ${contentType}`);

  if (op.requestBody?.schema) {
    const bodyEx = exampleFromSchema(op.requestBody.schema);
    if (Object.keys(bodyEx).length > 0) {
      reqLines.push("");
      reqLines.push(JSON.stringify(bodyEx, null, 2));
    }
  }
  lines.push(reqLines.join("\n"));
  lines.push("```");
  lines.push("");

  // Example responses
  const responseCodes = Object.keys(op.responses).filter(
    (c) => c.startsWith("2") || c === "default",
  );
  for (const code of responseCodes) {
    const resp = op.responses[code];
    const bodyExample = exampleFromSchema(resp.schema);
    lines.push(`### Example Response — ${code}`);
    lines.push("");
    lines.push("```http");
    lines.push(`HTTP/1.1 ${code} ${resp.description}`);
    lines.push("Content-Type: application/json");
    lines.push("");
    if (Object.keys(bodyExample).length > 0) {
      lines.push(JSON.stringify(bodyExample, null, 2));
    } else {
      lines.push(`// ${resp.description}`);
    }
    lines.push("```");
    lines.push("");
  }

  return lines;
}

// ---------------------------------------------------------------------------
// Template renderers
// ---------------------------------------------------------------------------

function renderSkillMd(manifest: BuildManifest): string {
  const servers = manifest.servers.length
    ? manifest.servers.map((s) => `- \`${s}\``).join("\n")
    : "- No servers declared";
  const authLines = manifest.authHints.map((h) => {
    if (h.type === "oauth2" && h.scopes?.length) {
      return `- **${h.schemeName}** (OAuth2): \`${h.scopes.join("`, `")}\``;
    }
    if (h.in && h.name) {
      return `- **${h.schemeName}** (${h.type}/${h.in}: ${h.name})`;
    }
    return `- **${h.schemeName}** (${h.type}${h.scheme ? `/${h.scheme}` : ""})`;
  });
  const opsTable = manifest.operations
    .map(
      (op) => `${String(op.operationId).padEnd(34)} ${op.method.padEnd(7)} ${op.path}`,
    )
    .join("\n");

  return [
    "---",
    `name: ${manifest.skillName}`,
    `description: ${
      manifest.title ? `${manifest.title} — ` : ""
    }Generated from OpenAPI spec. Uses Deno scripts for API interaction.`,
    "license: MIT",
    'allowed-tools: ["exec", "read"]',
    "---",
    "",
    `# ${manifest.skillName}`,
    "",
    "## Spec source",
    "",
    `- ${manifest.source}`,
    manifest.openapi ? `- OpenAPI ${manifest.openapi}` : "",
    "",
    "## Servers",
    servers,
    "",
    "## Auth schemes",
    authLines.length ? authLines.join("\n") : "- No auth required",
    "",
    "## Operations",
    "",
    "```",
    opsTable,
    "```",
    "",
    "## Usage",
    "",
    "### List operations",
    "`deno task list-operations`",
    "",
    "### Call the generic API runner",
    "`deno task call -- --operation <operationId> [--param key=value]...`",
    "",
    "### Per-operation wrappers",
    manifest.operations
      .map((op) => `\`deno task op:${op.operationId} -- --param key=value\``)
      .join("\n"),
    "",
    "### Validate environment",
    "`deno task validate-env`",
    "",
    "## Notes",
    "",
    "- Copy `.env.example` → `.env` and fill in auth values before first use.",
    "- Review `generated/operations.json` for full operation metadata.",
    "- Run `deno task validate-env` to check env readiness.",
    "",
  ]
    .filter(Boolean)
    .join("\n");
}

function renderReadme(manifest: BuildManifest): string {
  const sampleOps = manifest.operations
    .slice(0, 10)
    .map(
      (op) => `- **${op.operationId}** — ${op.summary ?? `${op.method} ${op.path}`}`,
    )
    .join("\n");
  return [
    `# ${manifest.skillName}`,
    "",
    "Generated from:",
    `- ${manifest.source}`,
    "",
    "## Summary",
    "",
    `- Title: ${manifest.title ?? "Unknown"}`,
    `- Version: ${manifest.version ?? "Unknown"}`,
    `- OpenAPI: ${manifest.openapi ?? "Unknown"}`,
    `- Servers: ${manifest.servers.length}`,
    `- Operations: ${manifest.operations.length}`,
    `- Auth schemes: ${manifest.authHints.length}`,
    "",
    "## Servers",
    manifest.servers.length
      ? manifest.servers.map((s) => `- ${s}`).join("\n")
      : "- No explicit servers found",
    "",
    "## Security schemes",
    manifest.authHints.length
      ? manifest.authHints
        .map((h) => {
          let extra = "";
          if (h.type === "oauth2" && h.scopes?.length) {
            extra = ` — scopes: \`${h.scopes.join("`, `")}\``;
          }
          if (h.in && h.name) extra = ` (${h.in}: ${h.name})`;
          return `- ${h.schemeName}: ${h.type}${h.scheme ? `/${h.scheme}` : ""}${extra}`;
        })
        .join("\n")
      : "- No security schemes declared",
    "",
    "## Operations",
    sampleOps || "- No operations found",
    manifest.operations.length > 10 ? `\n_...and ${manifest.operations.length - 10} more_\n` : "",
    "## Quickstart",
    "",
    "1. Copy `.env.example` to `.env`",
    "2. Fill in auth values as guided by comments",
    "3. Validate your env:",
    "`deno task validate-env`",
    "",
    "4. List operations:",
    "`deno task list-operations`",
    "",
    "5. Call an operation through the generic runner:",
    "`deno task call -- --operation <operationId> --param key=value`",
    "",
    "6. Or call directly via a generated wrapper:",
    "`deno task op:<operationId> -- --param key=value`",
    "",
  ]
    .filter(Boolean)
    .join("\n");
}

function renderDenoJson(manifest: BuildManifest): string {
  const tasks: Record<string, string> = {
    "list-operations": "deno run -A scripts/list_operations.ts",
    call: "deno run -A scripts/call_api.ts",
    "validate-env": "deno run -A scripts/validate_env.ts",
  };
  for (const operation of manifest.operations) {
    tasks[`op:${operation.operationId}`] = `deno run -A scripts/operations/${
      toScriptFileName(operation.operationId)
    }`;
  }
  return (
    JSON.stringify(
      {
        imports: { flags: "jsr:@std/cli@^1.0.19/parse-args" },
        tasks,
      },
      null,
      2,
    ) + "\n"
  );
}

function renderEnvExample(manifest: BuildManifest): string {
  const defaultServer = manifest.servers[0] ?? "https://example.com";
  const lines: string[] = [
    `API_BASE_URL=${defaultServer}`,
    "API_TOKEN=",
    "API_USERNAME=",
    "API_PASSWORD=",
    "API_KEY=",
    "# OAuth2 client credentials",
    "OAUTH_CLIENT_ID=",
    "OAUTH_CLIENT_SECRET=",
    "OAUTH_TOKEN_URL=",
  ];
  for (const hint of manifest.authHints) {
    if (hint.type === "apiKey" && hint.name) {
      lines.push(
        `# ${hint.schemeName}: api-key "${hint.name}" in ${hint.in ?? "header"} → API_KEY`,
      );
    }
    if (hint.type === "http") {
      if (hint.scheme === "bearer") {
        lines.push(`# ${hint.schemeName}: bearer → API_TOKEN`);
      }
      if (hint.scheme === "basic") {
        lines.push(`# ${hint.schemeName}: basic → API_USERNAME / API_PASSWORD`);
      }
    }
    if (hint.type === "oauth2") {
      lines.push(
        `# ${hint.schemeName}: OAuth2 → OAUTH_CLIENT_ID / OAUTH_CLIENT_SECRET / OAUTH_TOKEN_URL`,
      );
    }
  }
  return lines.join("\n") + "\n";
}

function renderEnvTs(): string {
  return [
    "#!/usr/bin/env -S deno run -A",
    "/** Parse a .env file into a Record<string,string>. Skips blank/comment lines. */",
    "export async function loadEnv(envPath: URL): Promise<Record<string, string>> {",
    "  try {",
    "    const text = await Deno.readTextFile(envPath);",
    "    return Object.fromEntries(",
    "      text",
    "        .split(/\\r?\\n/)",
    "        .map((line) => line.trim())",
    "        .filter((line) => line && !line.startsWith('#'))",
    "        .map((line) => {",
    "          const idx = line.indexOf('=');",
    "          if (idx < 0) return [line, ''];",
    "          return [line.slice(0, idx), line.slice(idx + 1)];",
    "        })",
    "        .filter(([k]) => k.length > 0),",
    "    );",
    "  } catch {",
    "    return {};",
    "  }",
    "}",
    "",
  ].join("\n");
}

function renderValidateEnvTs(manifest: BuildManifest): string {
  const checks: string[] = [];
  checks.push(
    "  if (!env.API_BASE_URL) errors.push('API_BASE_URL is required');",
  );

  for (const h of manifest.authHints) {
    if (h.type === "http" && h.scheme === "bearer") {
      checks.push(`  // ${h.schemeName}: bearer → API_TOKEN`);
      checks.push(
        `  if (!env.API_TOKEN) errors.push(\`\${h.schemeName} requires API_TOKEN\`);`,
      );
    }
    if (h.type === "http" && h.scheme === "basic") {
      checks.push(`  // ${h.schemeName}: basic → API_USERNAME`);
      checks.push(
        `  if (!env.API_USERNAME) errors.push(\`\${h.schemeName} requires API_USERNAME\`);`,
      );
    }
    if (h.type === "apiKey") {
      checks.push(
        `  // ${h.schemeName}: apiKey (${h.in}: ${h.name}) → API_KEY`,
      );
      checks.push(
        `  if (!env.API_KEY) errors.push(\`\${h.schemeName} requires API_KEY\`);`,
      );
    }
    if (h.type === "oauth2") {
      checks.push(`  // ${h.schemeName}: OAuth2`);
      checks.push(
        `  if (!env.OAUTH_CLIENT_ID) errors.push(\`\${h.schemeName} requires OAUTH_CLIENT_ID\`);`,
      );
      checks.push(
        `  if (!env.OAUTH_CLIENT_SECRET) errors.push(\`\${h.schemeName} requires OAUTH_CLIENT_SECRET\`);`,
      );
      checks.push(
        `  if (!env.OAUTH_TOKEN_URL) errors.push(\`\${h.schemeName} requires OAUTH_TOKEN_URL\`);`,
      );
    }
  }

  return [
    "#!/usr/bin/env -S deno run -A",
    'import { loadEnv } from "./env.ts";',
    "",
    "const env = await loadEnv(new URL('../.env', import.meta.url));",
    "const errors: string[] = [];",
    ...checks,
    "",
    "if (errors.length) {",
    "  console.error('Environment validation failed:');",
    "  for (const e of errors) console.error('  -', e);",
    "  Deno.exit(1);",
    "}",
    "",
    "console.log('Environment OK — all required variables are present.');",
    "",
  ].join("\n");
}

function renderListOpsTs(): string {
  // NOTE: backtick inside string requires outer quotes to be single.
  return [
    "#!/usr/bin/env -S deno run -A",
    "const raw = await Deno.readTextFile(new URL('../generated/operations.json', import.meta.url));",
    "const operations = JSON.parse(raw);",
    "const hdr = 'operationId'.padEnd(34) + ' ' + 'method'.padEnd(7) + ' path';",
    "console.log(hdr);",
    "console.log('-'.repeat(70));",
    "for (const op of operations) {",
    "  const tag = op.tags?.length ? `[${op.tags.join(', ')}]` : '';",
    "  const row = String(op.operationId).padEnd(34) + ' ' + String(op.method).padEnd(7) + ' ' + op.path;",
    "  console.log(row, tag);",
    "}",
    "",
  ].join("\n");
}

function renderSharedTs(): string {
  return [
    "#!/usr/bin/env -S deno run -A",
    "/** Shared utilities for OpenAPI skill scripts. */",
    "export async function loadOperations(): Promise<any[]> {",
    "  return JSON.parse(await Deno.readTextFile(new URL('../generated/operations.json', import.meta.url)));",
    "}",
    "",
    "/** Build a typed example value from a schema definition. */",
    "export function buildSchemaExample(schema: unknown, depth?: number): unknown {",
    "  if (!schema || typeof schema !== 'object') return undefined;",
    "  const s = schema as Record<string, unknown>;",
    "  if (s.example !== undefined) return s.example;",
    "  if (s.type === 'string') {",
    "    if (s.format === 'date-time') return '2026-01-01T00:00:00Z';",
    "    if (s.format === 'date') return '2026-01-01';",
    "    if (s.format === 'email') return 'user@example.com';",
    "    if (s.format === 'uuid') return '00000000-0000-0000-0000-000000000000';",
    "    if (s.format === 'uri') return 'https://example.com';",
    "    if (Array.isArray(s.enum) && s.enum.length) return s.enum[0];",
    "    if (s.default !== undefined) return s.default;",
    "    return 'string';",
    "  }",
    "  if (s.type === 'integer' || s.type === 'number') {",
    "    if (Array.isArray(s.enum) && s.enum.length) return s.enum[0];",
    "    if (s.default !== undefined) return s.default;",
    "    if (s.minimum !== undefined) return s.minimum;",
    "    return 0;",
    "  }",
    "  if (s.type === 'boolean') return s.default !== undefined ? s.default : true;",
    "  if (s.type === 'array' && s.items) return [buildSchemaExample(s.items, (depth ?? 0) + 1)];",
    "  if (s.type === 'object' && s.properties) {",
    "    const required: string[] = Array.isArray(s.required) ? s.required : [];",
    "    const result: Record<string, unknown> = {};",
    "    for (const [pk, pv] of Object.entries(s.properties as Record<string, unknown>)) {",
    "      if (required.includes(pk)) result[pk] = buildSchemaExample(pv, (depth ?? 0) + 1);",
    "    }",
    "    return result;",
    "  }",
    "  if (Array.isArray(s.allOf)) {",
    "    return s.allOf.reduce<Record<string, unknown>>((acc, part) => {",
    "      const ex = buildSchemaExample(part, (depth ?? 0) + 1);",
    "      if (ex && typeof ex === 'object') Object.assign(acc, ex as Record<string, unknown>);",
    "      return acc;",
    "    }, {});",
    "  }",
    "  if (Array.isArray(s.oneOf) || Array.isArray(s.anyOf)) {",
    "    const parts = (s.oneOf ?? s.anyOf) as unknown[];",
    "    if (parts.length) return buildSchemaExample(parts[0], (depth ?? 0) + 1);",
    "  }",
    "  return undefined;",
    "}",
    "",
    "/** Format a pretty-printed example block for an operation. */",
    "export function formatOperationExamples(op: Record<string, unknown>): string {",
    "  const lines: string[] = [];",
    "  lines.push(`# ${String(op.operationId)} -- ${String(op.method)} ${String(op.path)}`);",
    "  if (op.summary) lines.push(`# ${String(op.summary)}`);",
    "  lines.push('');",
    "  const rb = op.requestBody as Record<string, unknown> | undefined;",
    "  if (rb?.schema) {",
    "    const ex = buildSchemaExample(rb.schema as Record<string, unknown>);",
    "    if (ex !== undefined) {",
    "      lines.push('# Request body example:');",
    "      lines.push(JSON.stringify(ex, null, 2));",
    "      lines.push('');",
    "    }",
    "  }",
    "  const responses = op.responses as Record<string, Record<string, unknown>> | undefined;",
    "  if (responses) {",
    "    for (const [code, resp] of Object.entries(responses)) {",
    "      if (resp.schema) {",
    "        const ex = buildSchemaExample(resp.schema as Record<string, unknown>);",
    "        if (ex !== undefined) {",
    "          lines.push(`# ${code} response example:`);",
    "          lines.push(JSON.stringify(ex, null, 2));",
    "        } else {",
    "          lines.push(`# ${code} response: (no example available)`);",
    "        }",
    "      } else {",
    "        lines.push(`# ${code}: ${String(resp.description ?? '')}`);",
    "      }",
    "    }",
    "  }",
    "  return lines.join('\\\\n');",
    "}",
    "",
    "/** Parse --param key=value arguments into a Record<string,string>. */",
    "export function kvList(values: unknown): Record<string, string> {",
    "  const items = Array.isArray(values) ? values : values ? [values] : [];",
    "  const out: Record<string, string> = {};",
    "  for (const item of items) {",
    "    const [k, ...rest] = String(item).split('=');",
    "    if (k) out[k] = rest.join('=');",
    "  }",
    "  return out;",
    "}",
    "",
    "/** Replace {pathParam} tokens in routePath; push remaining params as URL search params. */",
    "export function buildUrl(base: string, routePath: string, params: Record<string, string>): string {",
    "  let resolved = routePath;",
    "  const query = new URLSearchParams();",
    "  for (const [k, v] of Object.entries(params)) {",
    "    const token = `{${k}}`;",
    "    if (resolved.includes(token)) {",
    "      resolved = resolved.replaceAll(token, encodeURIComponent(v));",
    "    } else {",
    "      query.set(k, v);",
    "    }",
    "  }",
    "  const url = new URL(base + resolved);",
    "  for (const [k, v] of query.entries()) url.searchParams.set(k, v);",
    "  return url.toString();",
    "}",
    "",
    "/** Wrap a fetch response body as parsed JSON or raw text. */",
    "export function safeJson(text: string): unknown {",
    "  try { return JSON.parse(text); }",
    "  catch { return text; }",
    "}",
    "",
    "/** Apply auth headers based on operation auth hints and env vars. */",
    "export function applyAuthHeaders(requestHeaders: Headers, env: Record<string, string>, op: any): void {",
    "  const hints = Array.isArray(op?.authHints) ? op.authHints : [];",
    "  for (const hint of hints) {",
    "    if (hint.type === 'http' && hint.scheme === 'bearer' && env.API_TOKEN) {",
    "      requestHeaders.set('authorization', `Bearer ${env.API_TOKEN}`);",
    "    } else if (hint.type === 'http' && hint.scheme === 'basic' && env.API_USERNAME) {",
    "      const creds = btoa(`${env.API_USERNAME}:${env.API_PASSWORD ?? ''}`);",
    "      requestHeaders.set('authorization', `Basic ${creds}`);",
    "    } else if (hint.type === 'apiKey' && hint.in === 'header' && hint.name && env.API_KEY) {",
    "      requestHeaders.set(hint.name, env.API_KEY);",
    "    }",
    "  }",
    "}",
    "",
    "/** Fetch an OAuth2 access token using client_credentials flow. */",
    "export async function fetchOAuth2Token(",
    "  tokenUrl: string,",
    "  clientId: string,",
    "  clientSecret: string,",
    "  scope?: string,",
    "): Promise<string> {",
    "  const body = new URLSearchParams({",
    "    grant_type: 'client_credentials',",
    "    client_id: clientId,",
    "    client_secret: clientSecret,",
    "    ...(scope ? { scope } : {}),",
    "  });",
    "  const res = await fetch(tokenUrl, {",
    "    method: 'POST',",
    "    headers: { 'content-type': 'application/x-www-form-urlencoded' },",
    "    body: body.toString(),",
    "  });",
    "  if (!res.ok) {",
    "    const text = await res.text();",
    "    throw new Error(`OAuth2 token fetch failed ${res.status}: ${text}`);",
    "  }",
    "  const json = JSON.parse(await res.text()) as { access_token: string; token_type?: string };",
    "  return `${json.token_type ?? 'Bearer'} ${json.access_token}`;",
    "}",
    "",
  ].join("\n");
}
function renderCallApiTs(): string {
  return [
    "#!/usr/bin/env -S deno run -A",
    'import { parseArgs } from "flags";',
    'import { applyAuthHeaders, buildUrl, kvList } from "./shared.ts";',
    'import { loadEnv } from "./env.ts";',
    "",
    "const args = parseArgs(Deno.args, {",
    '  string: ["operation", "method", "body", "server"],',
    '  collect: ["param", "header"],',
    "});",
    "",
    "if (!args.operation) {",
    '  console.error("Usage: deno task call -- --operation <operationId> [--param k=v]... [--header h=v]... [--body <json>] [--server <url>]");',
    '  console.error("Run: deno task list-operations");',
    "  Deno.exit(1);",
    "}",
    "",
    "const ops = JSON.parse(await Deno.readTextFile(new URL('../generated/operations.json', import.meta.url)));",
    "const op = ops.find((e: any) => e.operationId === args.operation);",
    "if (!op) {",
    "  console.error(`Unknown operation: ${args.operation}`);",
    '  console.error("Run: deno task list-operations");',
    "  Deno.exit(1);",
    "}",
    "",
    "const env = await loadEnv(new URL('../.env', import.meta.url));",
    "const baseUrl = String(args.server ?? env.API_BASE_URL ?? '').replace(/\\/$/, '');",
    "if (!baseUrl) {",
    '  console.error("Missing API_BASE_URL. Copy .env.example → .env or pass --server.");',
    "  Deno.exit(1);",
    "}",
    "",
    "const params = kvList(args.param);",
    "const headers = kvList(args.header);",
    "const url = buildUrl(baseUrl, op.path, params);",
    "",
    "const requestHeaders = new Headers(headers);",
    'requestHeaders.set("accept", "application/json");',
    "applyAuthHeaders(requestHeaders, env, op);",
    "",
    "let body: string | undefined;",
    "if (args.body) {",
    "  body = String(args.body);",
    '  if (!requestHeaders.has("content-type")) requestHeaders.set("content-type", "application/json");',
    "} else if (op.requestBody?.contentTypes?.length) {",
    "  requestHeaders.set('content-type', op.requestBody.contentTypes[0]);",
    "}",
    "",
    "const res = await fetch(url, {",
    "  method: args.method ? String(args.method).toUpperCase() : op.method,",
    "  headers: requestHeaders,",
    "  body,",
    "});",
    "",
    "const text = await res.text();",
    "const parsedBody = safeJson(text);",
    "console.log(JSON.stringify({ ok: res.ok, status: res.status, statusText: res.statusText, body: parsedBody }, null, 2));",
    "",
    "function safeJson(text: string): unknown {",
    "  try { return JSON.parse(text); }",
    "  catch { return text; }",
    "}",
    "",
  ].join("\n");
}

function renderOperationWrapper(operation: OperationRecord): string {
  const requiredParams = operation.parameters
    .filter((p) => p.required)
    .map((p) => p.name);
  const pathParams = operation.parameters
    .filter((p) => p.in === "path")
    .map((p) => p.name);
  const hasBody = Boolean(operation.requestBody);

  const usageLines: string[] = [];
  usageLines.push(`Usage: deno task op:${operation.operationId} \\`);
  if (pathParams.length) {
    usageLines.push(
      `  --param ${pathParams.map((p) => `${p}=<${p}>`).join(" ")} \\`,
    );
  }
  usageLines.push("  [--param queryParam=value]... \\");
  if (hasBody) usageLines.push('  --body \'{"key":"value"}\' \\');
  usageLines.push("  [--server https://api.example.com]");

  const paramChecks = requiredParams.length
    ? [
      "  for (const required of REQUIRED_PARAMS) {",
      "    if (!(required in params)) {",
      `      console.error(` +
      "`Missing required --param \${required}=... for \${OPERATION_ID}`);",
      "      console.error(`Run: deno task op:\${OPERATION_ID} -- --help`);",
      "      Deno.exit(1);",
      "    }",
      "  }",
    ]
    : [];

  const summaryComment = operation.summary ? `  // ${operation.summary}` : "";

  const bodyBlock = [
    "let requestBody: string | undefined = undefined;",
    "if (args.body) {",
    "  requestBody = String(args.body);",
    '  if (!requestHeaders.has("content-type")) requestHeaders.set("content-type", "application/json");',
    "}",
  ].join("\n");

  return [
    "#!/usr/bin/env -S deno run -A",
    `// ${operation.operationId} — ${operation.method} ${operation.path}${summaryComment}`,
    'import { parseArgs } from "flags";',
    'import { applyAuthHeaders, buildUrl, kvList } from "../shared.ts";',
    'import { loadEnv } from "../env.ts";',
    "",
    `const OPERATION_ID = ${JSON.stringify(operation.operationId)};`,
    `const METHOD = ${JSON.stringify(operation.method)};`,
    `const ROUTE_PATH = ${JSON.stringify(operation.path)};`,
    `const REQUIRED_PARAMS = ${JSON.stringify(requiredParams)};`,
    `const HAS_BODY = ${JSON.stringify(hasBody)};`,
    "",
    "const args = parseArgs(Deno.args, {",
    '  string: ["body", "server", "help"],',
    '  collect: ["param", "header"],',
    "  default: { help: false },",
    "});",
    "",
    "if (args.help) {",
    ...usageLines.map((l) => `  console.log(${JSON.stringify(l)});`),
    "  Deno.exit(0);",
    "}",
    "",
    "const env = await loadEnv(new URL('../../.env', import.meta.url));",
    "const baseUrl = String(args.server ?? env.API_BASE_URL ?? '').replace(/\\/$/, '');",
    "if (!baseUrl) {",
    `  console.error("Missing API_BASE_URL for " + OPERATION_ID + ". Copy .env.example to .env or pass --server.");`,
    "  Deno.exit(1);",
    "}",
    "",
    "const params = kvList(args.param);",
    ...paramChecks,
    "",
    "const headers = kvList(args.header);",
    "const url = buildUrl(baseUrl, ROUTE_PATH, params);",
    "const requestHeaders = new Headers(headers);",
    'requestHeaders.set("accept", "application/json");',
    `applyAuthHeaders(requestHeaders, env, ${JSON.stringify({ authHints: operation.authHints })});`,
    "",
    bodyBlock,
    "",
    "const res = await fetch(url, { method: METHOD, headers: requestHeaders, body: requestBody });",
    "const text = await res.text();",
    "let parsedBody: unknown;",
    "try { parsedBody = JSON.parse(text); } catch { parsedBody = text; }",
    `console.log(JSON.stringify({ operationId: OPERATION_ID, ok: res.ok, status: res.status, statusText: res.statusText, body: parsedBody }, null, 2));`,
    "",
  ]
    .filter(Boolean)
    .join("\n");
}
