#!/usr/bin/env -S deno run -A
import { loadEnv } from "./env.ts";

const env = await loadEnv(new URL('../.env', import.meta.url));
const errors: string[] = [];
  if (!env.API_BASE_URL) errors.push('API_BASE_URL is required');
  // oauthMain: OAuth2
  if (!env.OAUTH_CLIENT_ID) errors.push(`${h.schemeName} requires OAUTH_CLIENT_ID`);
  if (!env.OAUTH_CLIENT_SECRET) errors.push(`${h.schemeName} requires OAUTH_CLIENT_SECRET`);
  if (!env.OAUTH_TOKEN_URL) errors.push(`${h.schemeName} requires OAUTH_TOKEN_URL`);
  // apiKeyHeader: apiKey (header: x-api-key) → API_KEY
  if (!env.API_KEY) errors.push(`${h.schemeName} requires API_KEY`);

if (errors.length) {
  console.error('Environment validation failed:');
  for (const e of errors) console.error('  -', e);
  Deno.exit(1);
}

console.log('Environment OK — all required variables are present.');
