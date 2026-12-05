// Reads the repo root .env and writes new values back into it.
// Setup scripts store generated keys and ids here so nothing secret is ever printed.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { config } from 'dotenv';

export const ENV_PATH = fileURLToPath(new URL('../../../.env', import.meta.url));

config({ path: ENV_PATH, quiet: true });

export function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is missing in .env`);
  return value;
}

export function optionalEnv(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

/** Sets `KEY=value` lines in .env: replaces a line that exists, appends one that does not. */
export function writeEnv(updates: Record<string, string>): void {
  let text = readFileSync(ENV_PATH, 'utf8');
  for (const [key, value] of Object.entries(updates)) {
    const line = `${key}=${value}`;
    const pattern = new RegExp(`^${key}=.*$`, 'm');
    text = pattern.test(text) ? text.replace(pattern, () => line) : `${text.trimEnd()}\n${line}\n`;
    process.env[key] = value;
  }
  writeFileSync(ENV_PATH, text);
}
