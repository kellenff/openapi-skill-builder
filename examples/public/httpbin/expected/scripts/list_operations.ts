#!/usr/bin/env -S deno run -A
const raw = await Deno.readTextFile(new URL('../generated/operations.json', import.meta.url));
const operations = JSON.parse(raw);
const hdr = 'operationId'.padEnd(34) + ' ' + 'method'.padEnd(7) + ' path';
console.log(hdr);
console.log('-'.repeat(70));
for (const op of operations) {
  const tag = op.tags?.length ? `[${op.tags.join(', ')}]` : '';
  const row = String(op.operationId).padEnd(34) + ' ' + String(op.method).padEnd(7) + ' ' + op.path;
  console.log(row, tag);
}
