// Every script the page loads has to be named in index.html, so that the browser fetches them all at once.
import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { posix } from 'node:path';
const page = readFileSync('index.html', 'utf8'), map = JSON.parse(page.match(/<script type="importmap">(.*?)<\/script>/)[1]).imports, listed = [...page.matchAll(/rel="modulepreload" href="([^"]+)"/g)].map((m) => m[1]), found = new Set();
const visit = (f) => { if (found.has(f)) return; found.add(f); for (const [, , from] of readFileSync(f, 'utf8').matchAll(/(?:^|[;}\n])\s*(?:import|export)\b([^'"();]*?from)?\s*["']([^"']+)["']/g)) visit(from.startsWith('.') ? posix.join(posix.dirname(f), from) : posix.normalize(map[from])); };
for (const [, f] of page.matchAll(/<script type="module" src="([^"]+)"/g)) visit(f);
assert.deepEqual([...listed].sort(), [...found].sort()); assert.ok(found.size > 20); console.log('preload ok');
