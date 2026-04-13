#!/usr/bin/env -S deno run -A
/** Parse a .env file into a Record<string,string>. Skips blank/comment lines. */
export async function loadEnv(envPath: URL): Promise<Record<string, string>> {
  try {
    const text = await Deno.readTextFile(envPath);
    return Object.fromEntries(
      text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith('#'))
        .map((line) => {
          const idx = line.indexOf('=');
          if (idx < 0) return [line, ''];
          return [line.slice(0, idx), line.slice(idx + 1)];
        })
        .filter(([k]) => k.length > 0),
    );
  } catch {
    return {};
  }
}
