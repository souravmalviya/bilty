// Fails if any text file in the repo contains an em dash (U+2014).
// Project rule: no em dashes in code comments, docs or UI copy.
// Run with `npm run lint` (it runs after ESLint).
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const EM_DASH = String.fromCharCode(0x2014);
const ROOT = fileURLToPath(new URL('..', import.meta.url));

const SKIP_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'build',
  '.next',
  'out',
  'coverage',
  'artifacts',
  'cache',
  'typechain-types',
]);
const SKIP_FILES = new Set(['package-lock.json', '.env']);
const TEXT_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.mjs',
  '.cjs',
  '.json',
  '.md',
  '.sol',
  '.css',
  '.html',
  '.yml',
  '.yaml',
  '.txt',
  '.example',
]);

function isTextFile(name) {
  return TEXT_EXTENSIONS.has(extname(name)) || name.startsWith('.') || name === 'LICENSE';
}

function findEmDashes(dir, hits) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) findEmDashes(path, hits);
      continue;
    }
    if (SKIP_FILES.has(entry.name) || !isTextFile(entry.name)) continue;
    const lines = readFileSync(path, 'utf8').split('\n');
    lines.forEach((line, i) => {
      if (line.includes(EM_DASH)) hits.push(`${relative(ROOT, path)}:${i + 1}`);
    });
  }
  return hits;
}

const hits = findEmDashes(ROOT, []);
if (hits.length > 0) {
  console.error('Em dash found (use a colon, comma or parentheses instead):');
  for (const hit of hits) console.error(`  ${hit}`);
  process.exit(1);
}
console.log('No em dashes found.');
