#!/usr/bin/env -S deno run -A
// createPet — POST /pets  // Create pet
import { parseArgs } from "flags";
import { applyAuthHeaders, buildUrl, kvList } from "../shared.ts";
import { loadEnv } from "../env.ts";
const OPERATION_ID = "createPet";
const METHOD = "POST";
const ROUTE_PATH = "/pets";
const REQUIRED_PARAMS = [];
const HAS_BODY = true;
const args = parseArgs(Deno.args, {
  string: ["body", "server", "help"],
  collect: ["param", "header"],
  default: { help: false },
});
if (args.help) {
  console.log("Usage: deno task op:createPet \\");
  console.log("  [--param queryParam=value]... \\");
  console.log("  --body '{\"key\":\"value\"}' \\");
  console.log("  [--server https://api.example.com]");
  Deno.exit(0);
}
const env = await loadEnv(new URL('../../.env', import.meta.url));
const baseUrl = String(args.server ?? env.API_BASE_URL ?? '').replace(/\/$/, '');
if (!baseUrl) {
  console.error("Missing API_BASE_URL for createPet. Copy .env.example to .env or pass --server.");
  Deno.exit(1);
}
const params = kvList(args.param);
const headers = kvList(args.header);
const url = buildUrl(baseUrl, ROUTE_PATH, params);
const requestHeaders = new Headers(headers);
requestHeaders.set("accept", "application/json");
applyAuthHeaders(requestHeaders, env, {"authHints":[{"schemeName":"oauthMain","type":"oauth2","flows":{"clientCredentials":{"tokenUrl":"https://auth.example.com/oauth/token","scopes":{"pets:read":"Read pets","pets:write":"Write pets"}}},"scopes":["pets:read","pets:write"]},{"schemeName":"apiKeyHeader","type":"apiKey","in":"header","name":"x-api-key"}]});
let body: string | undefined;
if (args.body) {
  body = String(args.body);
  if (!requestHeaders.has("content-type")) requestHeaders.set("content-type", "application/json");
} else if (HAS_BODY && METHOD !== "GET" && METHOD !== "HEAD") {
  // Caller should supply --body; leave undefined until they do.
}
const res = await fetch(url, { method: METHOD, headers: requestHeaders, body });
const text = await res.text();
let parsedBody: unknown;
try { parsedBody = JSON.parse(text); } catch { parsedBody = text; }
console.log(JSON.stringify({ operationId: OPERATION_ID, ok: res.ok, status: res.status, statusText: res.statusText, body: parsedBody }, null, 2));