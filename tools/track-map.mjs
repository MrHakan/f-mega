// Pistleri kuşbakışı SVG olarak çizer ve en dar yarıçapları yazar: node tools/track-map.mjs çıktı.svg
import { writeFileSync } from 'node:fs';
import { TRACKS, Track } from '../js/track.js';
let svg = '', ox = 0;
for (const d of TRACKS) {
  const t = new Track(d), xs = t.pos.map((p) => p[0]), zs = t.pos.map((p) => p[2]);
  const x0 = Math.min(...xs) - 60, z0 = Math.min(...zs) - 60;
  const kmax = Math.max(...t.k.map(Math.abs)), i = t.k.findIndex((k) => Math.abs(k) === kmax);
  // aynı kotta kesişme var mı
  let clash = 1e9, at = 0; for (let a = 0; a < t.n; a++) for (let b = a + 40; b < t.n && b - a < t.n - 40; b++) {
    const h = Math.hypot(xs[a] - xs[b], zs[a] - zs[b]); if (h < 32 && Math.abs(t.pos[a][1] - t.pos[b][1]) < clash) { clash = Math.abs(t.pos[a][1] - t.pos[b][1]); at = a / t.n; } }
  console.log(d.id, 'L', t.length.toFixed(0), 'Rmin', (1 / kmax).toFixed(0), '@', (i / t.n).toFixed(3), 'kesişme kotu', clash < 1e9 ? clash.toFixed(1) + '@' + at.toFixed(2) : '-');
  svg += `<g transform="translate(${ox - x0},${-z0})"><path d="M${t.pos.map((p) => p[0].toFixed(0) + ' ' + p[2].toFixed(0)).join('L')}Z" fill="none" stroke="#123" stroke-width="24"/>`;
  for (const f of t.features) { const s = t.frame((f.s0 + f.s1) / 2).p; svg += `<circle cx="${s[0]}" cy="${s[2]}" r="16" fill="#e33"/><text x="${s[0] + 20}" y="${s[2]}" font-size="34">${f.type}</text>`; }
  for (let q = 0; q < 10; q++) { const s = t.frame(q / 10 * t.length).p; svg += `<text x="${s[0] - 10}" y="${s[2] + 10}" font-size="30" fill="#0a0">${q}</text>`; }
  svg += '</g>'; ox += Math.max(...xs) - x0 + 150;
}
writeFileSync(process.argv[2] || 'track-map.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ox} 1700"><rect width="100%" height="100%" fill="#fff"/>${svg}</svg>`);
