#!/usr/bin/env -S deno run -A
import { parseArgs } from "flags";
import { applyAuthHeaders, buildUrl, kvList } from "./shared.ts";
import { loadEnv } from "./env.ts";

const args = parseArgs(Deno.args, {
  string: ["operation", "method", "body", "server"],
  collect: ["param", "header"],
});

if (!args.operation) {
  console.error("Usage: deno task call -- --operation <operationId> [--param k=v]... [--header h=v]... [--body <json>] [--server <url>]");
  console.error("Run: deno task list-operations");
  Deno.exit(1);
}

const ops = JSON.parse(await Deno.readTextFile(new URL('../generated/operations.json', import.meta.url)));
const op = ops.find((e: any) => e.operationId === args.operation);
if (!op) {
  console.error(`Unknown operation: ${args.operation}`);
  console.error("Run: deno task list-operations");
  Deno.exit(1);
}

const env = await loadEnv(new URL('../.env', import.meta.url));
const baseUrl = String(args.server ?? env.API_BASE_URL ?? '').replace(/\/$/, '');
if (!baseUrl) {
  console.error("Missing API_BASE_URL. Copy .env.example → .env or pass --server.");
  Deno.exit(1);
}

const params = kvList(args.param);
const headers = kvList(args.header);
const url = buildUrl(baseUrl, op.path, params);

const requestHeaders = new Headers(headers);
requestHeaders.set("accept", "application/json");
applyAuthHeaders(requestHeaders, env, op);

let body: string | undefined;
if (args.body) {
  body = String(args.body);
  if (!requestHeaders.has("content-type")) requestHeaders.set("content-type", "application/json");
} else if (op.requestBody?.contentTypes?.length) {
  requestHeaders.set('content-type', op.requestBody.contentTypes[0]);
}

const res = await fetch(url, {
  method: args.method ? String(args.method).toUpperCase() : op.method,
  headers: requestHeaders,
  body,
});

const text = await res.text();
const parsedBody = safeJson(text);
console.log(JSON.stringify({ ok: res.ok, status: res.status, statusText: res.statusText, body: parsedBody }, null, 2));

function safeJson(text: string): unknown {
  try { return JSON.parse(text); }
  catch { return text; }
}
