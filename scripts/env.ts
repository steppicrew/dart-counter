// Reads .env (see .env.example). Real environment variables win.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const file = join(root, '.env');
const values = new Map<string, string>();
for (const line of existsSync(file) ? readFileSync(file, 'utf8').split('\n') : []) {
  const [, key = '', value = ''] = /^\s*([A-Z_][A-Z0-9_]*)=(.*)$/.exec(line) ?? [];
  if (key) values.set(key, value.trim().replace(/^["']|["']$/g, '').replace('$HOME', process.env.HOME ?? ''));
}

/** A setting that must be there. */
export function env(key: string): string {
  const value = process.env[key] ?? values.get(key);
  if (!value) throw new Error(`${key} is not set: copy .env.example to .env and fill it in`);
  return value;
}
