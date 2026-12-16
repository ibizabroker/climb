export const REQUIRED_KEYS = ['CLOUDFLARE_ACCOUNT_ID', 'D1_DATABASE_ID', 'CLOUDFLARE_D1_TOKEN'] as const;

export interface Config {
  readonly accountId: string;
  readonly databaseId: string;
  readonly token: string;
}

/** The `KEY=value` lines of a `.env` file. A value may be quoted, and a line that starts with `#` is a comment. */
export function parseEnv(text: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match) continue;
    const [, key = '', raw = ''] = match;
    const quoted = /^(["'])(.*)\1$/.exec(raw);
    values[key] = quoted ? (quoted[2] ?? '') : raw.replace(/\s+#.*$/, '');
  }
  return values;
}

/**
 * The three keys, from the process environment first and then each file in order. Names every missing key and never
 * the token's value.
 */
export function configFrom(sources: readonly Record<string, string | undefined>[]): Config {
  const read = (key: string): string => sources.map((source) => source[key]).find((value) => value !== undefined && value !== '') ?? '';
  const missing = REQUIRED_KEYS.filter((key) => read(key) === '');
  if (missing.length > 0) throw new Error(`missing in .env: ${missing.join(', ')}. See scripts/standings-admin/README.md.`);
  return { accountId: read('CLOUDFLARE_ACCOUNT_ID'), databaseId: read('D1_DATABASE_ID'), token: read('CLOUDFLARE_D1_TOKEN') };
}
