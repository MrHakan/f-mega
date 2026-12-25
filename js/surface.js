// What you drive on and what you bump into: every track has its own road surface, barrier and lamp posts.
import * as THREE from 'three/webgpu';
import { Fn, vec2, vec3, float, mix, sin, abs, max, fract, floor, step, hash, length, uv, positionWorld, positionGeometry, normalWorld, mx_noise_float, instanceIndex } from 'three/tsl';
import { smoothstep } from './tsl-util.js';
import { U } from './sky.js';
import { rng, frameMatrix } from './road.js';
import { Kit, paint, crystal, many, rgb } from './kit.js';

/* ---------- road surface ---------- */
/** Weathered concrete: hard-edged stains, hairline cracks, streaks along the driving direction */
export const stained = (p) => Fn(() => {
  const q = positionWorld, n = mx_noise_float(q.mul(0.07)), b = mx_noise_float(q.mul(0.19).add(n.mul(1.6))), f = mx_noise_float(q.mul(0.8)), st = mx_noise_float(vec2(uv().x.mul(90), uv().y.mul(1.6)));
  const c = mix(rgb(p.deck), rgb(p.deck2), smoothstep(0.1, 0.15, b.add(f.mul(0.12))).mul(0.62)).toVar(); c.assign(mix(c, rgb(p.deck2), smoothstep(0.24, 0.28, n.add(f.mul(0.1))).mul(0.5)));
  c.mulAssign(st.mul(0.09).add(1)); const cr = smoothstep(0.014, 0.005, abs(mx_noise_float(q.mul(0.21).add(f.mul(0.35)).add(20)))).mul(step(0.2, mx_noise_float(q.mul(0.06).add(7)))); return mix(c, rgb(p.seam), cr.mul(0.6));
})();
export const concrete = (p, o = {}) => Object.assign(new THREE.MeshStandardNodeMaterial({ roughness: p.rough, metalness: 0, ...o }), { colorNode: stained(p) });

// x: metres from the centre line, s: metres along the track
const drift = (x, s) => mx_noise_float(vec2(x.mul(0.28), s.mul(0.045))), grain = () => mx_noise_float(positionWorld.mul(0.9)), chipped = () => step(-0.14, mx_noise_float(positionWorld.mul(0.6).add(3)));
const ruts = (x, s, hw) => smoothstep(1.25, 0.25, abs(abs(x.sub(sin(s.mul(0.011)).mul(hw * 0.32))).sub(2.1)));
const repairs = (x, s, w, l) => { const cell = floor(x.div(w)).add(40).add(floor(s.div(l)).mul(17)); return { on: step(0.8, hash(cell)), rim: max(step(0.488, abs(fract(x.div(w)).sub(0.5))), step(0.494, abs(fract(s.div(l)).sub(0.5)))) }; };
const TOPS = {
  concrete: (p) => ({ color: stained(p) }),
  /** sun-baked slabs, tyre marks, sand blown in from the edges */
  dust(p, x, s, hw) {
    const fix = repairs(x, s, 5.2, 13), n = drift(x, s), joint = step(fract(s.div(9)), 0.012), c = mix(stained(p), rgb(p.deck2).mul(0.72), fix.on.mul(0.6)), lines = step(abs(abs(x).sub(hw - 1.1)), 0.13).mul(chipped());
    const worn = mix(c.mul(ruts(x, s, hw).mul(mx_noise_float(vec2(x.mul(3), s.mul(0.06))).mul(0.5).add(0.6)).mul(-0.42).add(1)), rgb(p.seam), max(joint, fix.rim.mul(fix.on)).mul(0.55));
    return { color: mix(mix(worn, rgb(p.mark), lines.mul(0.9)), rgb(p.cap).mul(0.86), step(0.66, abs(x).div(hw).mul(0.78).add(n.mul(0.62)).add(grain().mul(0.13)))) };
  },
  /** rain-soaked tarmac: sealed cracks, a double centre line, moss creeping in */
  tar(p, x, s, hw) {
    const fix = repairs(x, s, 6, 17), n = drift(x, s), snake = step(abs(mx_noise_float(vec2(x.mul(0.17), s.mul(0.05))).add(grain().mul(0.03))), 0.011), keep = chipped(), lines = max(step(abs(abs(x).sub(0.3)), 0.1), step(abs(abs(x).sub(hw - 1)), 0.12)).mul(keep);
    const c = mix(mix(stained(p), rgb(p.deck2).mul(0.66), fix.on.mul(0.7)).mul(ruts(x, s, hw).mul(-0.24).add(1)), rgb(p.seam), max(snake, fix.rim.mul(fix.on)).mul(0.85));
    return { color: mix(mix(c, rgb(p.mark), lines), rgb(p.cap).mul(vec3(0.42, 0.62, 0.4)), step(0.8, abs(x).div(hw).mul(0.8).add(n.mul(0.5)).add(grain().mul(0.2)))) };
  },
  /** blue ice with white cracks under packed snow; the driving line is swept clean */
  snow(p, x, s, hw) {
    const q = positionWorld, f = grain(), slab = hash(floor(x.div(4.6)).add(40).add(floor(s.div(7)).mul(17))), crack = smoothstep(0.02, 0.006, abs(mx_noise_float(q.mul(0.14).add(f.mul(0.2))))), fine = smoothstep(0.02, 0.008, abs(mx_noise_float(q.mul(0.42).add(9)))).mul(0.5), line = step(abs(abs(x).sub(hw - 0.9)), 0.14);
    const ice = mix(mix(rgb(p.deck), rgb(p.deck2), slab.mul(0.9)), vec3(0.9, 1, 1), max(crack, fine).mul(0.8)), pack = step(0.42, abs(x).div(hw).mul(0.62).add(drift(x, s).mul(0.6)).add(f.mul(0.16)).sub(ruts(x, s, hw).mul(0.34))), comb = step(0.72, fract(x.mul(1.4).add(f.mul(0.2)))).mul(0.09);
    return { color: mix(mix(ice, vec3(0.86, 0.92, 1).sub(comb), pack), rgb(p.mark), line), rough: mix(float(0.16), float(0.9), pack) };
  },
  /** bolted steel plates with crystal veins breaking through the joints */
  plate(p, x, s, hw) {
    const row = floor(s.div(6)), px = x.div(3).add(fract(row.mul(0.5))), fx = fract(px), fy = fract(s.div(6)), tone = hash(floor(px).add(40).add(row.mul(23))), gap = max(step(0.488, abs(fx.sub(0.5))), step(0.494, abs(fy.sub(0.5)))), bolt = step(length(vec2(abs(fx.sub(0.5)).sub(0.43).mul(3), abs(fy.sub(0.5)).sub(0.465).mul(6))), 0.085);
    const tread = step(0.7, tone).mul(step(0.55, fract(x.mul(2.2).add(s.mul(2.2)))).mul(0.12)), warn = step(0.93, hash(row.add(900))).mul(step(0.5, fract(x.add(s).mul(0.42)))), c = mix(rgb(p.deck), rgb(p.deck2), tone.mul(1.1)).mul(drift(x, s).mul(0.3).add(1).sub(tread)).mul(ruts(x, s, hw).mul(-0.18).add(1));
    const vein = smoothstep(0.03, 0.004, abs(mx_noise_float(vec2(x.mul(0.13), s.mul(0.035)).add(grain().mul(0.06))))).mul(step(0.12, mx_noise_float(vec2(x.mul(0.05), s.mul(0.02)).add(30)))), edge = step(abs(abs(x).sub(hw - 0.9)), 0.12), run = smoothstep(0.7, 1, fract(s.mul(0.02).sub(U.time.mul(1.1))));
    return { color: mix(mix(mix(c, rgb('#ffb01c').mul(0.7), warn.mul(0.55)), rgb(p.seam), gap.mul(0.9)), vec3(0.75, 0.78, 0.95), bolt.mul(0.8)), glow: vec3(1.5, 0.22, 1.2).mul(vein).add(rgb(p.mark).mul(edge).mul(run.mul(2.2).add(0.7))) };
  },
};
export function deckMaterial(p, hw) {
  const t = TOPS[p.top](p, uv().x.sub(0.5).mul(hw * 2), uv().y.mul(32), hw), m = new THREE.MeshStandardNodeMaterial({ roughness: p.rough, metalness: 0 }); m.colorNode = t.color; if (t.rough) m.roughnessNode = t.rough; if (t.glow) m.emissiveNode = t.glow; return m;
}

/* ---------- barriers ---------- */
/** Width of the shoulder each barrier stands on, outside the driving line */
export const EDGE = { drums: 1.64, tyres: 1.7, blocks: 1.25, snow: 2.3, plates: 0.9 };
const FLIP = new THREE.Matrix4().makeRotationY(Math.PI), T = new THREE.Matrix4(), alt = (n) => step(0.5, fract(floor(float(instanceIndex).div(n)).mul(0.5)));
/** One matrix per piece along both edges; local +x points away from the road */
function row(track, ranges, pitch, off, tweak) {
  const list = [[], []]; for (const [a, b] of ranges) { const n = Math.floor((b - a) / pitch); for (let i = 0; i < n; i++) { const s = a + (i + 0.5) * (b - a) / n; for (const k of [0, 1]) { const m = frameMatrix(track, s, (k ? 1 : -1) * (track.lim(s) + off), -0.02); if (!k) m.multiply(FLIP); if (tweak?.(m, i, k) !== false) list[k].push(m); } } } return list;
}
const rows = (g, list, geo, mat, o) => { for (const l of list) g.add(many(geo, mat, l, o)); };
const EDGES = {
  /** oil drums shoulder to shoulder */
  drums(g, track, p, ranges, r) {
    const D = 0.82, geo = new THREE.CylinderGeometry(D, D, 1.05, 14, 1).translate(0, 0.52, 0), m = new THREE.MeshStandardNodeMaterial({ roughness: 0.55, metalness: 0.05 }), l = length(positionGeometry.xz), y = positionGeometry.y, a = rgb(p.kerb[0]), b = rgb(p.kerb[1]);
    const lid = step(1.04, y), hoop = step(abs(y.sub(0.36)), 0.045).add(step(abs(y.sub(0.7)), 0.045)), ring = step(abs(l.sub(D * 0.86)), 0.035), rust = step(0.2, mx_noise_float(positionWorld.mul(1.3))).mul(0.45);
    m.colorNode = mix(mix(mix(b, a, smoothstep(0.1, 0.95, y).mul(0.7)).mul(hoop.mul(-0.45).add(1)), a.mul(ring.mul(-0.5).add(1)), lid), vec3(0.2, 0.09, 0.03), rust);
    rows(g, row(track, ranges, D * 2.03, D, (q) => { q.multiply(T.makeRotationY(r() * 6)).multiply(T.makeRotationX((r() - 0.5) * 0.05)); }), geo, m);
  },
  /** stacks of painted tyres */
  tyres(g, track, p, ranges, r) {
    const pts = []; for (let i = 0; i < 3; i++) for (const [x, y] of [[0.6, 0.01], [0.8, 0.07], [0.84, 0.19], [0.8, 0.31], [0.6, 0.37]]) pts.push(new THREE.Vector2(x, y + i * 0.38)); pts.push(new THREE.Vector2(0.42, 1.12), new THREE.Vector2(0.36, 0.86), new THREE.Vector2(0.01, 0.84));
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.85 }), q = positionGeometry, hole = step(length(q.xz), 0.44), groove = step(abs(fract(q.y.div(0.38)).sub(0.5)), 0.37), scuff = step(0.16, mx_noise_float(positionWorld.mul(1.5)));
    m.colorNode = mix(mix(rgb(p.kerb[0]), rgb(p.kerb[1]), alt(4)).mul(groove.mul(0.55).add(0.45)), vec3(0.035, 0.03, 0.035), max(hole, scuff.mul(0.8)));
    rows(g, row(track, ranges, 1.7, 0.85, (o) => { o.multiply(T.makeRotationY(r() * 6)).multiply(T.makeScale(1, 0.92 + r() * 0.16, 1)); }), new THREE.LatheGeometry(pts, 12), m);
  },
  /** concrete blocks, every second one striped, with amber lights that run ahead */
  blocks(g, track, p, ranges) {
    const sh = new THREE.Shape([[-0.58, 0], [-0.58, 0.14], [-0.3, 0.5], [-0.22, 1.05], [0.22, 1.05], [0.3, 0.5], [0.58, 0.14], [0.58, 0]].map(([x, y]) => new THREE.Vector2(x, y))), geo = new THREE.ExtrudeGeometry(sh, { depth: 2.76, bevelEnabled: false }).translate(0, 0, -1.38), q = positionGeometry, m = new THREE.MeshStandardNodeMaterial({ roughness: 0.6 });
    const stripe = step(0.5, fract(q.z.add(q.y).mul(0.82))), stain = mx_noise_float(positionWorld.mul(vec3(0.7, 0.25, 0.7))).mul(0.3).add(1), moss = step(0.42, mx_noise_float(positionWorld.mul(1.1)).add(q.y.mul(-0.6)).add(0.4));
    m.colorNode = mix(mix(mix(vec3(0.42, 0.4, 0.47), rgb(p.kerb[0]), step(0.8, q.y)), mix(rgb(p.kerb[1]), rgb(p.kerb[0]), stripe), alt(1)).mul(stain), vec3(0.09, 0.2, 0.07), moss.mul(0.75)); rows(g, row(track, ranges, 2.9, 0.6), geo, m);
    const lamp = new THREE.MeshBasicNodeMaterial(); lamp.colorNode = vec3(3.4, 1.35, 0.12).mul(smoothstep(0.25, 1, sin(float(instanceIndex).mul(0.7).sub(U.time.mul(7)))).add(0.16)); rows(g, row(track, ranges, 17, 0.6), new THREE.CylinderGeometry(0.17, 0.2, 0.34, 8).translate(0, 1.2, 0), lamp, { ink: 0.3 });
  },
  /** ploughed snow, with striped marker poles */
  snow(g, track, p, ranges, r) {
    const geo = new THREE.IcosahedronGeometry(1, 2), a = geo.attributes.position; for (let i = 0; i < a.count; i++) { const [x, y, z] = [a.getX(i), a.getY(i), a.getZ(i)], n = 1 + 0.16 * Math.sin(x * 4 + y * 3) * Math.cos(z * 5) + 0.07 * Math.sin(x * 9 - z * 7); a.setXYZ(i, x * n, y * n, z * n); } geo.computeVertexNormals();
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.95 }), n = mx_noise_float(positionWorld.mul(0.8)); m.colorNode = mix(vec3(0.42, 0.58, 0.86), vec3(0.95, 0.97, 1), smoothstep(0.1, 0.5, normalWorld.y.add(n.mul(0.25))));
    rows(g, row(track, ranges, 2.1, 1.35, (o) => { o.multiply(T.makeRotationY((r() - 0.5) * 0.9)).multiply(T.makeScale(1.05 + r() * 0.35, 0.7 + r() * 0.75, 1.35 + r() * 0.4)); }), geo, m, { ink: 0.6 });
    const k = new Kit(); for (let i = 0; i < 6; i++) k.cyl(0.075, 0.075, 0.56, 0, 0.28 + i * 0.56, 0, i % 2 ? '#1a1430' : '#ff6a1a', { seg: 6, lit: i % 2 ? 0 : 0.5 }); k.cyl(0.13, 0.13, 0.26, 0, 3.45, 0, p.glow, { seg: 6, lit: 3 }); rows(g, row(track, ranges, 14, 1.2), k.done(), paint(), { ink: 0.5 });
  },
  /** riveted steel plates on posts, crystals growing behind them */
  plates(g, track, p, ranges, r) {
    const make = (warn) => { const k = new Kit(); k.box(0.12, 0.86, 2.44, 0.12, 0.55, 0, warn ? '#e8a416' : '#59609a', { rz: -0.14 }); if (warn) for (let i = 0; i < 4; i++) k.box(0.02, 0.98, 0.3, 0.045, 0.55, -0.9 + i * 0.6, '#14142a', { rz: -0.14, rx: 0.5 }); else k.box(0.05, 0.16, 2.44, 0.03, 0.42, 0, '#8d96d8', { rz: -0.14 }); for (const z of [-1.1, 1.1]) { k.box(0.24, 1.25, 0.16, 0.32, 0.45, z, '#23264a'); for (const y of [0.24, 0.86]) k.box(0.05, 0.1, 0.1, 0.03 + (y - 0.55) * 0.14, y, z, '#cfd4ff'); } return k.done(); };
    const all = row(track, ranges, 2.5, 0.05), mat = paint({ metalness: 0.35, roughness: 0.5 }); rows(g, all.map((l) => l.filter((_, i) => i % 6 !== 3)), make(false), mat); rows(g, all.map((l) => l.filter((_, i) => i % 6 === 3)), make(true), mat);
    const open = ranges.flatMap(([a, b]) => { const z = track.zones.find((q) => q.type === 'tunnel'); return z ? [[a, Math.min(b, z.s0)], [Math.max(a, z.s1), b]].filter(([c, d]) => d - c > 9) : [[a, b]]; });
    rows(g, row(track, open, 6.5, 1.7, (o) => { if (r() < 0.55) return false; const h = 0.8 + r() * r() * 2.6; o.multiply(T.makeRotationZ(-0.25 - r() * 0.5)).multiply(T.makeRotationX((r() - 0.5) * 1.1)).multiply(T.makeScale(h * 0.24, h, h * 0.24)); }), new THREE.OctahedronGeometry(1).translate(0, 0.45, 0), crystal());
  },
};
export function edging(track, p, ranges) { const g = new THREE.Group(); EDGES[p.edge](g, track, p, ranges, rng(9)); return g; }

/* ---------- lamp posts: local -x reaches over the road ---------- */
const LAMPS = {
  tyres(k, c, i) { const w = '#5a3324'; k.box(0.32, 7.4, 0.32, 0, 3.2, 0, w).box(3, 0.24, 0.24, -1.2, 6.4, 0, w).beam([0, 4.9, 0], [-1.6, 6.3, 0], 0.17, w).box(0.07, 0.6, 0.07, -2.4, 6, 0, '#241612').box(0.62, 0.12, 0.62, -2.4, 5.7, 0, '#241612').box(0.42, 0.62, 0.42, -2.4, 5.32, 0, c, { lit: i }).box(0.56, 0.1, 0.56, -2.4, 4.98, 0, '#241612'); },
  blocks(k, c, i) { const w = '#39404f'; k.cyl(0.12, 0.2, 9, 0, 4, 0, w).box(0.2, 0.2, 2.6, -0.2, 8.4, 0, w); for (const z of [-0.85, 0.85]) k.box(0.5, 0.85, 1.1, -0.45, 8.5, z, '#20242e', { rz: 0.5 }).box(0.1, 0.65, 0.9, -0.72, 8.36, z, c, { rz: 0.5, lit: i }); k.box(0.5, 1, 0.5, 0, 0.7, 0, '#ffc917'); },
  snow(k, c, i) { let a = [0, -0.4, 0]; for (let j = 1; j <= 7; j++) { const t = j / 7, b = [0.5 * Math.sin(t * 3.1) - 2.9 * t * t * t, 6.8 * Math.sin(t * 1.5), 0]; k.beam(a, b, 0.2 - t * 0.05, '#41308a'); a = b; } k.box(1.9, 0.12, 0.34, a[0] - 0.5, a[1] - 0.12, 0, c, { rz: 0.1, lit: i }).box(2.1, 0.2, 0.46, a[0] - 0.5, a[1] + 0.06, 0, '#f4f8ff', { rz: 0.1 }).cyl(0.3, 0.7, 0.6, 0, 0, 0, '#f4f8ff'); },
  plates(k, c, i) { const w = '#262a52'; k.truss([0, -0.4, 0], [0, 7, 0], 0.7, 0.4, 0.1, w, 6).box(0.12, 5.2, 0.12, -0.1, 3.6, 0, c, { lit: i * 0.8 }).beam([0, 6.9, 0], [-2.2, 7.5, 0], 0.16, w).cyl(0.2, 0.5, 0.35, -2.2, 7.35, 0, w).cyl(0.36, 0.3, 0.3, -2.2, 7.08, 0, '#ff9ad8', { lit: i }); },
};
export function lamps(track, p, ranges) {
  const make = LAMPS[p.edge]; if (!make) return new THREE.Group(); const k = new Kit(), L = track.length, n = Math.round(L / 44), list = []; make(k, p.glow, p.lamp * 1.5);
  for (let i = 0; i < n; i++) { const s = (i + 0.5) / n * L, sg = i % 2 ? 1 : -1; if (!ranges.some(([a, b]) => s > a + 3 && s < b - 3)) continue; const m = frameMatrix(track, s, sg * (track.hw + EDGE[p.edge] + 0.45), 0); if (sg < 0) m.multiply(FLIP); list.push(m); } return many(k.done(), paint({ metalness: 0.2 }), list, { size: 24 });
}
