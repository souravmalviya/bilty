// Reads the repo root .env and writes new values back into it. Keys are never printed.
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

/** Raw 0x-prefixed secp256k1 key from raw hex or DER. */
export function rawKey(key: string): `0x${string}` {
  const clean = key.trim().replace(/^0x/i, '').toLowerCase();
  const der = '3030020100300706052b8104000a04220420';
  const raw = clean.startsWith(der) ? clean.slice(der.length) : clean;
  if (!/^[0-9a-f]{64}$/.test(raw)) throw new Error('Unrecognised private key format');
  return `0x${raw}`;
}
