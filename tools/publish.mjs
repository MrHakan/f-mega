// Collects the site for GitHub Pages: node tools/publish.mjs <folder> <version>
// Browsers keep files for ten minutes, so every folder is published under an address that changes with its contents: a page can never mix files of two versions.
// The version also goes into the page and into version.txt. The page compares them when it opens and reloads itself once if it is an old copy (see the script in index.html).
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';

const [out, version] = process.argv.slice(2), DIRS = ['css', 'js', 'fonts', 'img', 'snd', 'vendor'], tag = {};
if (!out || !version) throw new Error('usage: node tools/publish.mjs <folder> <version>');
const files = (d) => readdirSync(d, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name)).sort();
mkdirSync(out, { recursive: true });
for (const d of DIRS) {
  if (d === 'css' || d === 'js') tag[d] = version; // these name the other folders, so they change with every version
  else { const h = createHash('sha256'); for (const f of files(d)) h.update(f).update(readFileSync(f)); tag[d] = h.digest('hex').slice(0, 12); }
  cpSync(d, join(out, `${d}-${tag[d]}`), { recursive: true }); cpSync(d, join(out, d), { recursive: true }); // the plain folder is for pages from before this script
}
for (const d of ['css', 'js']) cpSync(d, join(out, `${d}-9d73a1fa064f`), { recursive: true }); // the one version that had its own addresses but could not reload itself; can go after 2026

const ref = new RegExp(`(["'\`(]|\\./)(${DIRS.join('|')})/`, 'g'), renew = (s) => s.replace(ref, (_, a, d) => `${a}${d}-${tag[d]}/`);
const page = renew(readFileSync('index.html', 'utf8')).replace('<html lang="en">', `<html lang="en" data-v="${version}">`);
writeFileSync(join(out, 'index.html'), page); cpSync('icon.svg', join(out, 'icon.svg')); writeFileSync(join(out, 'version.txt'), version);
const code = [`js-${tag.js}`, `css-${tag.css}`].flatMap((d) => files(join(out, d))); for (const f of code) writeFileSync(f, renew(readFileSync(f, 'utf8')));

// Everything the page, the styles and the scripts name must be there, and nothing may still use a plain folder
if (!page.includes(`data-v="${version}"`)) throw new Error('index.html has no version');
let n = 0;
for (const f of [join(out, 'index.html'), ...code]) {
  const text = readFileSync(f, 'utf8'), plain = text.match(ref); if (plain) throw new Error(`${f} still uses a plain address: ${plain[0]}`);
  for (const [, css, name] of text.matchAll(/\burl\(([\w./-]+)\)|["'`]([\w./-]+\.(?:js|css|woff2|webp|mp3|svg))["'`]/g)) {
    const a = css || name, inPage = f.endsWith('.js') && !a.startsWith('.'); n++; // scripts name pictures and sounds from the page's folder
    if (!existsSync(join(inPage ? out : dirname(f), a))) throw new Error(`${f} names ${a}, which is not there`);
  }
}
console.log(`${version}: ${n} addresses checked`, tag);
