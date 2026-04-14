#!/usr/bin/env -S deno run -A
// httpGet — GET /get  // Echo query parameters
import { parseArgs } from "flags";
import { applyAuthHeaders, buildUrl, kvList } from "../shared.ts";
import { loadEnv } from "../env.ts";
const OPERATION_ID = "httpGet";
const METHOD = "GET";
const ROUTE_PATH = "/get";
const REQUIRED_PARAMS = [];
const HAS_BODY = false;
const args = parseArgs(Deno.args, {
  string: ["body", "server", "help"],
  collect: ["param", "header"],
  default: { help: false },
});
if (args.help) {
  console.log("Usage: deno task op:httpGet \\");
  console.log("  [--param queryParam=value]... \\");
  console.log("  [--server https://api.example.com]");
  Deno.exit(0);
}
const env = await loadEnv(new URL('../../.env', import.meta.url));
const baseUrl = String(args.server ?? env.API_BASE_URL ?? '').replace(/\/$/, '');
if (!baseUrl) {
  console.error("Missing API_BASE_URL for " + OPERATION_ID + ". Copy .env.example to .env or pass --server.");
  Deno.exit(1);
}
const params = kvList(args.param);
const headers = kvList(args.header);
const url = buildUrl(baseUrl, ROUTE_PATH, params);
const requestHeaders = new Headers(headers);
requestHeaders.set("accept", "application/json");
applyAuthHeaders(requestHeaders, env, {"authHints":[]});
let requestBody: string | undefined = undefined;
if (args.body) {
  requestBody = String(args.body);
  if (!requestHeaders.has("content-type")) requestHeaders.set("content-type", "application/json");
}
const res = await fetch(url, { method: METHOD, headers: requestHeaders, body: requestBody });
const text = await res.text();
let parsedBody: unknown;
try { parsedBody = JSON.parse(text); } catch { parsedBody = text; }
console.log(JSON.stringify({ operationId: OPERATION_ID, ok: res.ok, status: res.status, statusText: res.statusText, body: parsedBody }, null, 2));