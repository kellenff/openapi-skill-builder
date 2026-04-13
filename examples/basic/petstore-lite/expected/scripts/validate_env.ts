#!/usr/bin/env -S deno run -A
import { loadEnv } from "./env.ts";

const env = await loadEnv(new URL('../.env', import.meta.url));
const errors: string[] = [];
  if (!env.API_BASE_URL) errors.push('API_BASE_URL is required');
  // bearerAuth: bearer → API_TOKEN
  if (!env.API_TOKEN) errors.push(`${h.schemeName} requires API_TOKEN`);

if (errors.length) {
  console.error('Environment validation failed:');
  for (const e of errors) console.error('  -', e);
  Deno.exit(1);
}

console.log('Environment OK — all required variables are present.');
