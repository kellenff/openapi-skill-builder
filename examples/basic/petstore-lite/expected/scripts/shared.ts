#!/usr/bin/env -S deno run -A
/** Shared utilities for OpenAPI skill scripts. */
export async function loadOperations(): Promise<any[]> {
  return JSON.parse(await Deno.readTextFile(new URL('../generated/operations.json', import.meta.url)));
}

/** Build a typed example value from a schema definition. */
export function buildSchemaExample(schema: unknown, depth?: number): unknown {
  if (!schema || typeof schema !== 'object') return undefined;
  const s = schema as Record<string, unknown>;
  if (s.example !== undefined) return s.example;
  if (s.type === 'string') {
    if (s.format === 'date-time') return '2026-01-01T00:00:00Z';
    if (s.format === 'date') return '2026-01-01';
    if (s.format === 'email') return 'user@example.com';
    if (s.format === 'uuid') return '00000000-0000-0000-0000-000000000000';
    if (s.format === 'uri') return 'https://example.com';
    if (Array.isArray(s.enum) && s.enum.length) return s.enum[0];
    if (s.default !== undefined) return s.default;
    return 'string';
  }
  if (s.type === 'integer' || s.type === 'number') {
    if (Array.isArray(s.enum) && s.enum.length) return s.enum[0];
    if (s.default !== undefined) return s.default;
    if (s.minimum !== undefined) return s.minimum;
    return 0;
  }
  if (s.type === 'boolean') return s.default !== undefined ? s.default : true;
  if (s.type === 'array' && s.items) return [buildSchemaExample(s.items, (depth ?? 0) + 1)];
  if (s.type === 'object' && s.properties) {
    const required: string[] = Array.isArray(s.required) ? s.required : [];
    const result: Record<string, unknown> = {};
    for (const [pk, pv] of Object.entries(s.properties as Record<string, unknown>)) {
      if (required.includes(pk)) result[pk] = buildSchemaExample(pv, (depth ?? 0) + 1);
    }
    return result;
  }
  if (Array.isArray(s.allOf)) {
    return s.allOf.reduce<Record<string, unknown>>((acc, part) => {
      const ex = buildSchemaExample(part, (depth ?? 0) + 1);
      if (ex && typeof ex === 'object') Object.assign(acc, ex as Record<string, unknown>);
      return acc;
    }, {});
  }
  if (Array.isArray(s.oneOf) || Array.isArray(s.anyOf)) {
    const parts = (s.oneOf ?? s.anyOf) as unknown[];
    if (parts.length) return buildSchemaExample(parts[0], (depth ?? 0) + 1);
  }
  return undefined;
}

/** Format a pretty-printed example block for an operation. */
export function formatOperationExamples(op: Record<string, unknown>): string {
  const lines: string[] = [];
  lines.push(`# ${String(op.operationId)} -- ${String(op.method)} ${String(op.path)}`);
  if (op.summary) lines.push(`# ${String(op.summary)}`);
  lines.push('');
  const rb = op.requestBody as Record<string, unknown> | undefined;
  if (rb?.schema) {
    const ex = buildSchemaExample(rb.schema as Record<string, unknown>);
    if (ex !== undefined) {
      lines.push('# Request body example:');
      lines.push(JSON.stringify(ex, null, 2));
      lines.push('');
    }
  }
  const responses = op.responses as Record<string, Record<string, unknown>> | undefined;
  if (responses) {
    for (const [code, resp] of Object.entries(responses)) {
      if (resp.schema) {
        const ex = buildSchemaExample(resp.schema as Record<string, unknown>);
        if (ex !== undefined) {
          lines.push(`# ${code} response example:`);
          lines.push(JSON.stringify(ex, null, 2));
        } else {
          lines.push(`# ${code} response: (no example available)`);
        }
      } else {
        lines.push(`# ${code}: ${String(resp.description ?? '')}`);
      }
    }
  }
  return lines.join('\\n');
}

/** Parse --param key=value arguments into a Record<string,string>. */
export function kvList(values: unknown): Record<string, string> {
  const items = Array.isArray(values) ? values : values ? [values] : [];
  const out: Record<string, string> = {};
  for (const item of items) {
    const [k, ...rest] = String(item).split('=');
    if (k) out[k] = rest.join('=');
  }
  return out;
}

/** Replace {pathParam} tokens in routePath; push remaining params as URL search params. */
export function buildUrl(base: string, routePath: string, params: Record<string, string>): string {
  let resolved = routePath;
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    const token = `{${k}}`;
    if (resolved.includes(token)) {
      resolved = resolved.replaceAll(token, encodeURIComponent(v));
    } else {
      query.set(k, v);
    }
  }
  const url = new URL(base + resolved);
  for (const [k, v] of query.entries()) url.searchParams.set(k, v);
  return url.toString();
}

/** Wrap a fetch response body as parsed JSON or raw text. */
export function safeJson(text: string): unknown {
  try { return JSON.parse(text); }
  catch { return text; }
}

/** Apply auth headers based on operation auth hints and env vars. */
export function applyAuthHeaders(requestHeaders: Headers, env: Record<string, string>, op: any): void {
  const hints = Array.isArray(op?.authHints) ? op.authHints : [];
  for (const hint of hints) {
    if (hint.type === 'http' && hint.scheme === 'bearer' && env.API_TOKEN) {
      requestHeaders.set('authorization', `Bearer ${env.API_TOKEN}`);
    } else if (hint.type === 'http' && hint.scheme === 'basic' && env.API_USERNAME) {
      const creds = btoa(`${env.API_USERNAME}:${env.API_PASSWORD ?? ''}`);
      requestHeaders.set('authorization', `Basic ${creds}`);
    } else if (hint.type === 'apiKey' && hint.in === 'header' && hint.name && env.API_KEY) {
      requestHeaders.set(hint.name, env.API_KEY);
    }
  }
}

/** Fetch an OAuth2 access token using client_credentials flow. */
export async function fetchOAuth2Token(
  tokenUrl: string,
  clientId: string,
  clientSecret: string,
  scope?: string,
): Promise<string> {
  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: clientId,
    client_secret: clientSecret,
    ...(scope ? { scope } : {}),
  });
  const res = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`OAuth2 token fetch failed ${res.status}: ${text}`);
  }
  const json = JSON.parse(await res.text()) as { access_token: string; token_type?: string };
  return `${json.token_type ?? 'Bearer'} ${json.access_token}`;
}
