// Four open-wheel racers on one arcade-machine recipe: a long wedge nose, shoulders that swell around an open cockpit, a spine that
// runs into a hoop wing, fat slicks with spikes on the hubs and two round exhausts. Bodywork is a height field over a plan outline;
// numbers, vents and panel lines are one canvas projected from above.
import * as THREE from 'three/webgpu';
import { Fn, vec3, float, mix, step, abs, positionGeometry, uniform, uv, mx_noise_float, vec2, fract, materialReference } from 'three/tsl';
import { smoothstep } from './tsl-util.js';
import { U } from './sky.js';

const cat = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

/** st: [z, x, y, yarıGenişlik, yarıYükseklik, üstel?] kesitleri; süperelips */
export function loft(st, { ring = 28, sub = 7 } = {}) {
  const rows = [], n = st.length;
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < sub + (i === n - 2 ? 1 : 0); j++) { const g = (k) => st[Math.max(0, Math.min(n - 1, k))]; rows.push([0, 1, 2, 3, 4, 5].map((q) => cat(g(i - 1)[q] ?? 2, g(i)[q] ?? 2, g(i + 1)[q] ?? 2, g(i + 2)[q] ?? 2, j / sub))); }
  const P = [], I = [], T = [];
  rows.forEach(([z, x, y, w, h, e], ri) => { for (let k = 0; k <= ring; k++) { const a = k / ring * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), f = 2 / Math.max(1, e); P.push(x + Math.sign(c) * Math.pow(Math.abs(c), f) * Math.max(0.004, w), y + Math.sign(s) * Math.pow(Math.abs(s), f) * Math.max(0.004, h), z); T.push(k / ring, ri / rows.length); } });
  for (let i = 0; i < rows.length - 1; i++) for (let k = 0; k < ring; k++) { const a = i * (ring + 1) + k, b = a + 1, c = a + ring + 1, d = c + 1; I.push(a, c, b, b, c, d); }
  for (const [ri, flip] of [[0, 0], [rows.length - 1, 1]]) { const o = P.length / 3, [z, x, y] = rows[ri]; P.push(x, y, z); T.push(0, 0); for (let k = 0; k < ring; k++) { const a = ri * (ring + 1) + k; flip ? I.push(o, a + 1, a) : I.push(o, a, a + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}
/** Kanat: s = [[x,y,z(hücum kenarı), veter, kalınlık], ...]; fin=true ise kalınlık x yönünde */
export function foil(s, fin = false) {
  const prof = [[0, 0], [0.12, 0.62], [0.4, 1], [0.75, 0.55], [1, 0.05], [1, -0.05], [0.75, -0.4], [0.4, -0.7], [0.12, -0.5]], n = prof.length, P = [], I = [], T = [];
  const rows = []; for (let i = 0; i < s.length - 1; i++) for (let j = 0; j < 6 + (i === s.length - 2 ? 1 : 0); j++) { const g = (k) => s[Math.max(0, Math.min(s.length - 1, k))]; rows.push([0, 1, 2, 3, 4].map((q) => cat(g(i - 1)[q], g(i)[q], g(i + 1)[q], g(i + 2)[q], j / 6))); }
  rows.forEach(([x, y, z, c, t], ri) => prof.forEach(([u, v]) => { P.push(x + (fin ? v * t : 0), y + (fin ? 0 : v * t), z + u * c); T.push(u, ri / rows.length); }));
  for (let i = 0; i < rows.length - 1; i++) for (let k = 0; k < n; k++) { const a = i * n + k, b = i * n + (k + 1) % n, c = a + n, d = b + n; I.push(a, b, c, b, d, c); }
  const o = (rows.length - 1) * n; for (let k = 1; k < n - 1; k++) I.push(o, o + k + 1, o + k, 0, k, k + 1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}
const mirror = (s) => s.map(([x, ...r]) => [-x, ...r]);

const band = (v, a, b) => step(a, v).mul(step(v, b));

// One set of shaders for all cars. three.js writes a shader for every new graph of nodes, so the graphs are made once, here, and what differs
// from car to car (colours, livery) is read from the material: tint('base') is material.userData.base.
const tint = (n) => materialReference('userData.' + n, 'color'), own = (fn) => uniform(0).onObjectUpdate(({ object }) => fn(object.userData) ?? 0), thrust = own((u) => u.fire?.th), power = own((u) => u.fire?.pw);
const LOOK = {
  // bodywork: the livery (material.map) over the base colour; solid 1 adds the cockpit and the works under the shoulders, 0 is a plain wing
  skin: Fn(() => {
    const p = positionGeometry, q = materialReference('map', 'texture'), base = tint('base'), low = base.mul(0.62), plain = mix(base, q.rgb, q.a);
    const pit = smoothstep(1, 0.86, vec2(p.x.div(0.31), p.z.add(0.22).div(0.6)).length()), c = mix(plain, vec3(0.012, 0.01, 0.016), pit);
    const flank = step(p.y, float(-0.1)).mul(step(0.3, abs(p.x))).mul(band(p.z, -1.15, 1.7)), slat = step(0.4, fract(p.z.mul(5.5)));
    const works = mix(c, mix(vec3(0.03, 0.03, 0.036), vec3(0.32, 0.33, 0.36), slat.mul(step(-0.33, p.y))), flank); return mix(plain, mix(works, low, step(p.y, -0.3).mul(flank.oneMinus())), materialReference('userData.solid', 'float'));
  })(),
  helmet: Fn(() => { const p = positionGeometry, A = tint('a'), B = tint('b'); let c = mix(A, B, step(abs(p.x), 0.045)); c = mix(c, B, band(p.y, -0.1, -0.07)); return mix(c, vec3(0.01, 0.015, 0.03), band(p.y, -0.06, 0.07).mul(step(p.z, -0.03))); })(),
  rubber: Fn(() => { const v = uv().y, groove = step(0.72, fract(v.mul(26))).mul(band(v, 0.33, 0.67)), scuff = step(0.6, mx_noise_float(vec2(uv().x.mul(60), v.mul(9)))).mul(band(v, 0.42, 0.58)); return vec3(0.026, 0.024, 0.032).mul(groove.mul(-0.55).add(1)).add(vec3(0.05).mul(scuff)); })(),
  rim: Fn(() => { const rc = tint('rim'), q = uv().sub(0.5).mul(2), r = q.length(), a = q.y.atan(q.x).div(6.28318).add(0.5), spoke = step(fract(a.mul(6).add(r.mul(0.3))), 0.55); return mix(mix(vec3(0.02, 0.02, 0.026), rc.mul(0.9), spoke), rc, step(0.84, r).add(step(r, 0.42))); })(),
  blade: tint('jet').mul(0.35), blur: mix(tint('jet'), vec3(1, 1, 1), 0.3).mul(1.5),
};
const varnish = (colorNode, o) => { const { userData, ...rest } = o, m = new THREE.MeshPhysicalNodeMaterial({ metalness: 0.08, side: THREE.DoubleSide, ...rest }); Object.assign(m.userData, userData); m.colorNode = colorNode; return m; };
/** Materials that are the same on every car */
const same = (() => {
  const std = (o, n = {}) => Object.assign(new THREE.MeshStandardNodeMaterial(o), n), basic = (o, n = {}) => Object.assign(new THREE.MeshBasicNodeMaterial(o), n), two = THREE.DoubleSide;
  const v = uv().y, a = uv().x.sub(0.5).abs(), t = U.time, seed = own((u) => u.seed), len = mx_noise_float(vec2(a.mul(17).add(seed), t.mul(13))).mul(0.55).add(mx_noise_float(vec2(a.mul(41), t.mul(21).add(5))).mul(0.3)).add(0.62).clamp(0.12, 1), q = uv().sub(0.5).length().mul(2);
  return {
    dark: std({ color: '#17151c', roughness: 0.5, metalness: 0.4, side: two }), steel: std({ color: '#8f939c', roughness: 0.4, metalness: 0.45, side: two }), white: std({ color: '#d9dde0', roughness: 0.35 }), rubber: std({ roughness: 0.78, side: two }, { colorNode: LOOK.rubber }),
    core: basic({ fog: false }, { colorNode: mix(vec3(2.6, 1.7, 0.45), vec3(1.5, 0.42, 0.08), smoothstep(0.35, 0.85, q)).mul(thrust.mul(0.7).add(power.mul(1.2)).add(0.45)) }),
    flame: basic({ side: two, fog: false, alphaTest: 0.5 }, { colorNode: mix(vec3(2.4, 1.75, 0.16), vec3(1.7, 0.42, 0.05), step(len.mul(0.72), v)), opacityNode: step(v, len).mul(step(0.03, thrust.add(power))) }),
    shadow: basic({ transparent: true, depthWrite: false, color: '#000', polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }, { opacityNode: smoothstep(1, 0.25, q).mul(0.55).mul(own((u) => u.fade ?? 1)) }),
    blur: smoothstep(0.42, 0.95, q).mul(smoothstep(1, 0.96, q)).mul(0.6),
  };
})();

/** Smooth curve through [[z, value], ...] */
const key = (k) => (z) => {
  const n = k.length; if (z <= k[0][0]) return k[0][1]; if (z >= k[n - 1][0]) return k[n - 1][1];
  let i = 0; while (z > k[i + 1][0]) i++; const [z0, a] = k[i], [z1, b] = k[i + 1], h = z1 - z0, t = (z - z0) / h, m = (j) => (j <= 0 || j >= n - 1 ? 0 : (k[j + 1][1] - k[j - 1][1]) / (k[j + 1][0] - k[j - 1][0]));
  const t2 = t * t, t3 = t2 * t; return a * (2 * t3 - 3 * t2 + 1) + m(i) * h * (t3 - 2 * t2 + t) + b * (3 * t2 - 2 * t3) + m(i + 1) * h * (t3 - t2);
};
const grid = (rows, close) => { // rows of equally many points -> smooth surface
  const w = rows[0].length, P = [], I = []; for (const r of rows) for (const p of r) P.push(...p);
  for (let i = 0; i < rows.length - 1; i++) for (let k = 0; k < w - (close ? 0 : 1); k++) { const a = i * w + k, b = i * w + (k + 1) % w; I.push(a, b, a + w, b, b + w, a + w); }
  if (close) for (const [ri, flip] of [[0, 1], [rows.length - 1, 0]]) { const r = rows[ri], o = P.length / 3; P.push(...[0, 1, 2].map((q) => r.reduce((t, p) => t + p[q], 0) / w)); for (let k = 0; k < w; k++) { const a = ri * w + k, b = ri * w + (k + 1) % w; flip ? I.push(o, b, a) : I.push(o, a, b); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(P.length / 3 * 2), 2)); g.setIndex(I); g.computeVertexNormals(); return g;
};
const FLOOR = -0.43;
/** One-piece bodywork. plan(z): half width, top(x, z): height */
function shell(z0, z1, plan, top, nz = 110, nx = 46) {
  const rows = []; for (let i = 0; i <= nz; i++) { const z = z0 + (z1 - z0) * i / nz, w = plan(z), r = []; for (let k = 0; k <= nx; k++) { const u = -1 + 2 * k / nx, x = u * w; r.push([x, Math.max(top(x, z), FLOOR + 0.05), z]); } const e = r[nx][1]; for (const [q, h] of [[1.01, 0.72], [0.98, 0.35], [0.86, 0.02], [0.8, 0]]) r.push([w * q, FLOOR + (e - FLOOR) * h, z]); for (const [q, h] of [[0.8, 0], [0.86, 0.02], [0.98, 0.35], [1.01, 0.72]]) r.push([-w * q, FLOOR + (e - FLOOR) * h, z]); rows.push(r); }
  return grid(rows, true);
}
/** The wing grows out of the spine. le/te(u): leading and trailing edge, y(u): height away from the spine */
function hoopWing({ span, le, te, y, spine, rw, t = 0.05 }) {
  const rows = [], nu = 48, nv = 12; for (let i = 0; i <= nu; i++) { const u = -1 + 2 * i / nu, a = Math.abs(u), x = u * span, z0 = le(a), z1 = te(a), r = [], at = (v, side) => { const z = z0 + (z1 - z0) * v, k = Math.exp(-Math.pow(Math.abs(x) / rw, 1.55)), th = t * (1 - Math.pow(a, 6) * 0.7) * Math.pow(Math.sin(Math.PI * Math.min(1, v * 0.9 + 0.06)), 0.6); return [x, y(a) + (spine(z) - y(a)) * k + side * th, z]; }; for (let k = 0; k <= nv; k++) r.push(at(k / nv, 1)); for (let k = nv; k >= 0; k--) r.push(at(k / nv, -1)); rows.push(r); }
  return grid(rows, true);
}
/** Flat blade swept along a path; it closes the wing into a hoop */
function blade(path, w, t) {
  const c = new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p))), n = 22, rows = [], T = new THREE.Vector3(), Z = new THREE.Vector3(), N = new THREE.Vector3(), p = new THREE.Vector3();
  for (let i = 0; i <= n; i++) { c.getPoint(i / n, p); c.getTangent(i / n, T); Z.set(0, 0.25, 1).addScaledVector(T, -T.z - 0.25 * T.y).normalize(); N.crossVectors(T, Z); const f = 0.75 + 0.5 * Math.pow(Math.abs(i / n * 2 - 1), 2), r = []; for (let k = 0; k < 12; k++) { const a = -k / 12 * 6.2832, q = p.clone().addScaledVector(Z, Math.cos(a) * w * f).addScaledVector(N, Math.sin(a) * t); r.push([q.x, q.y, q.z]); } rows.push(r); } return grid(rows, true);
}

/** Livery: everything drawn on the car, seen from above. 1 unit = K px, x -1.8..1.8, z -4.9..2.9 */
const LX = 1.8, L0 = -4.9, L1 = 2.9;
function livery(o) {
  const K = 256, W = Math.round(LX * 2 * K), HH = Math.round((L1 - L0) * K), cv = document.createElement('canvas'); cv.width = W; cv.height = HH; const c = cv.getContext('2d'), INKC = 'rgba(16,10,18,.92)', at = (x, z, rot, fn) => { c.save(); c.translate((x + LX) * K, (z - L0) * K); c.rotate(rot); c.scale(K, K); fn(); c.restore(); };
  const text = (t, size, fill, line) => { c.font = `italic 900 ${size}px "M PLUS 1p", "Arial Black", sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; if (line) { c.lineWidth = size * 0.16; c.lineJoin = 'round'; c.strokeStyle = line; c.strokeText(t, 0, size * 0.04); } c.fillStyle = fill; c.fillText(t, 0, size * 0.04); };
  const path = (pts, fill, line, lw = 0.02) => { c.beginPath(); pts.forEach(([x, z], i) => (i ? c.lineTo(x, z) : c.moveTo(x, z))); c.closePath(); if (fill) { c.fillStyle = fill; c.fill(); } if (line) { c.strokeStyle = line; c.lineWidth = lw; c.stroke(); } };
  // nose plate, read from the front
  at(0, o.plate, Math.PI, () => { path([[-0.2, -0.24], [0.2, -0.24], [0.27, -0.02], [0, 0.3], [-0.27, -0.02]], '#cfd3d6', INKC, 0.026); c.translate(0, -0.05); text(o.no, 0.27, '#15101a'); });
  for (const s of [-1, 1]) {
    at(s * o.nx, -0.05, s * Math.PI / 2, () => text(o.no, 0.34, INKC, null)); // shoulder numbers
    for (let i = 0; i < 3; i++) at(s * (o.nx - 0.03), 0.62 + i * 0.12, 0, () => path([[-0.17, -0.028], [0.17, -0.028], [0.17, 0.028], [-0.17, 0.028]], INKC)); // vents
    at(s * 0.98, 1.62, 0, () => path([[0.05, -0.17], [-0.1, 0.03], [-0.01, 0.03], [-0.05, 0.17], [0.1, -0.04], [0.01, -0.04]], o.rod, INKC, 0.022)); // bolt
    at(s * 0.2, 1.62, 0, () => path([[-0.012, -0.6], [0.012, -0.6], [0.012, 0.6], [-0.012, 0.6]], 'rgba(16,10,18,.5)'));
  }
  at(0, 2.02, 0, () => text(o.no, 0.36, INKC)); // spine number, read from behind
  c.strokeStyle = 'rgba(16,10,18,.6)'; c.lineWidth = 0.018 * K; for (const z of [-2.86, -1.32]) { c.beginPath(); c.moveTo((LX - 0.6) * K, (z - L0) * K); c.lineTo((LX + 0.6) * K, (z - L0) * K); c.stroke(); }
  c.beginPath(); c.ellipse(LX * K, (o.pit[0] - L0) * K, (o.pit[2] + 0.035) * K, (o.pit[1] + 0.045) * K, 0, 0, 7); c.lineWidth = 0.045 * K; c.strokeStyle = INKC; c.stroke();
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/** The shared recipe. Coordinates: -z is forward, the road is at y = -0.6. */
function chassis(add, P, o) {
  const map = livery({ ...o, pit: [-0.22, 0.6, 0.31] }), nose = o.nose ?? -3.95, W = o.wide ?? 1, sh = o.shoulder ?? 0.16;
  const [body, wing] = [1, 0].map((solid) => varnish(LOOK.skin, { map, roughness: 0.38, clearcoat: 0.55, clearcoatRoughness: 0.2, userData: { base: new THREE.Color(o.col), solid, seenFromAbove: true } }));
  const plan = key([[nose, 0.13], [-3.2, 0.2], [-2.4, 0.3], [-1.6, 0.44], [-1.1, 0.68 * W], [-0.5, 0.94 * W], [0.15, 1.02 * W], [0.75, 0.88 * W], [1.15, 0.66], [1.6, 0.53], [2.5, 0.53]]);
  const spine = key([[nose, -0.32], [-3.2, -0.2], [-2.3, -0.02], [-1.5, 0.14], [-0.95, 0.27], [-0.3, 0.32], [0.3, 0.5], [0.72, o.hump ?? 0.9], [1.1, (o.hump ?? 0.9) + 0.04], [1.7, 0.72], [2.3, 0.42], [2.6, 0.3]]);
  const rim = key([[nose, -0.36], [-2.6, -0.24], [-1.5, -0.12], [-0.9, 0], [0, sh], [0.7, sh], [1.2, 0.08], [1.7, 0.1], [2.5, 0.12]]), rw = key([[nose, 0.1], [-2.6, 0.2], [-1.2, 0.3], [-0.2, 0.46], [0.4, 0.42], [1, 0.26], [1.8, 0.24], [2.5, 0.3]]);
  const top = (x, z) => { const w = plan(z), u = Math.min(1, Math.abs(x) / w), e = rim(z), y = e - 0.2 * Math.pow(u, 5) + (spine(z) - e) * Math.exp(-Math.pow(Math.abs(x) / rw(z), 1.7)), d = Math.hypot(x / 0.31, (z + 0.22) / 0.6), pit = 1 - Math.min(1, Math.max(0, (d - 0.86) / 0.14)); return y - pit * 0.46; };
  add(shell(nose, 2.5, plan, top), body);
  const w = o.wing, sp = (z) => spine(z) + 0.03; add(hoopWing({ span: w.span, le: key(w.le), te: key(w.te), y: key(w.y), spine: sp, rw: 0.3 }), wing);
  const tip = [w.span * 0.965, key(w.y)(0.965), (key(w.le)(0.965) + key(w.te)(0.965)) / 2], c1 = [[tip[0], tip[1], tip[2]], [tip[0] + 0.1, tip[1] - 0.1, tip[2] - 0.45], [tip[0] - 0.12, tip[1] - 0.36, tip[2] - 1.05], [0.88 * W, sh - 0.05, 0.02]];
  add(blade(c1, 0.15, 0.045), wing); add(blade(c1.map(([x, y, z]) => [-x, y, z]), 0.15, 0.045), wing);
  P.pair(o.front, wing); for (const f of o.extra || []) P.pair(f, wing);
  // rear face: two round exhausts in a dark frame, fins between them
  add(new THREE.BoxGeometry(0.98, 0.4, 0.05).translate(0, -0.17, 2.51), P.dark); for (let i = 0; i < 5; i++) add(new THREE.BoxGeometry(0.9, 0.025, 0.08).translate(0, -0.33 + i * 0.08, 2.53), P.steel);
  for (const s of [-1, 1]) { add(new THREE.CylinderGeometry(0.235, 0.21, 0.34, 22, 1, true).rotateX(Math.PI / 2).translate(s * 0.25, -0.13, 2.62), P.steel); add(new THREE.TorusGeometry(0.225, 0.028, 8, 24).translate(s * 0.25, -0.13, 2.79), P.steel); P.jet(s * 0.25, -0.13, 2.7, 0.2); }
  P.driver(0, 0.36, -0.12, ...o.pilot); P.wheels({ fx: 1.4, fz: -2.05, fr: 0.56, fw: 0.62, rx: 1.36, rz: 1.72, rr: 0.66, rw: 0.82, ...o.tyres, rod: o.rod, spike: o.spike });
  P.tips.push([tip[0], tip[1], tip[2] + 0.35], [-tip[0], tip[1], tip[2] + 0.35]);
}
const BUILD = {
  marti: (add, P) => chassis(add, P, { // Kestrel: cobalt, wing cranked like a falcon's
    col: '#2468e6', rod: '#ff9a2a', spike: '#e6ebf2', no: '04', plate: -1.98, nx: 0.7, pilot: ['#fbf8ef', '#ff9a2a', '#e9e2d0'],
    wing: { span: 1.62, le: [[0, 0.62], [0.4, 0.82], [1, 1.4]], te: [[0, 2.5], [0.28, 1.95], [0.6, 1.86], [1, 2.1]], y: [[0, 0.8], [0.45, 1.0], [0.8, 0.94], [1, 0.8]] },
    front: [[0, -0.4, -4.05, 0.62, 0.04], [0.7, -0.37, -3.94, 0.56, 0.04], [1.42, -0.42, -3.66, 0.4, 0.03]],
  }),
  vatoz: (add, P) => chassis(add, P, { // Viper: jade, the widest shoulders and long swept tips
    col: '#1fd873', rod: '#7a35d8', spike: '#cfd6de', no: '61', plate: -1.94, nx: 0.76, wide: 1.1, shoulder: 0.14, pilot: ['#7a35d8', '#d9ffe6', '#4b2a86'],
    wing: { span: 1.7, le: [[0, 0.55], [0.4, 0.86], [1, 1.62]], te: [[0, 2.5], [0.25, 1.9], [0.6, 1.95], [1, 2.46]], y: [[0, 0.84], [0.5, 0.9], [1, 0.8]] },
    front: [[0, -0.4, -4.05, 0.66, 0.04], [0.8, -0.4, -3.86, 0.52, 0.04], [1.46, -0.38, -3.5, 0.34, 0.03]],
  }),
  kilic: (add, P) => chassis(add, P, { // Rapier: saffron, a needle of a nose and a dorsal fin
    col: '#ffb70a', rod: '#1d3f8f', spike: '#dfe6ee', no: '09', plate: -2.1, nx: 0.64, wide: 0.88, nose: -4.55, pilot: ['#1d3f8f', '#fbf8ef', '#e9e2d0'], tyres: { fw: 0.54, rw: 0.74, fz: -2.2 },
    wing: { span: 1.5, le: [[0, 0.7], [0.4, 0.98], [1, 1.5]], te: [[0, 2.55], [0.25, 1.95], [0.6, 1.9], [1, 2.0]], y: [[0, 0.8], [0.6, 0.86], [1, 1.02]] },
    front: [[0, -0.4, -4.3, 0.6, 0.04], [0.7, -0.4, -4.06, 0.46, 0.035], [1.36, -0.36, -3.7, 0.28, 0.03]], extra: [[[0.02, 0.86, 0.75, 1.5, 0.035], [0.02, 1.12, 1.15, 1.2, 0.03], [0.01, 1.36, 1.75, 0.6, 0.02]].map(([x, y, z, c, t]) => [x, y, z, c, t])],
  }),
  yengec: (add, P) => chassis(add, P, { // Mammoth: crimson, blunt wing, tusks for a front wing, the fattest slicks
    col: '#d9184a', rod: '#2f4fd0', spike: '#eebb3c', no: '33', plate: -1.94, nx: 0.72, wide: 1.04, shoulder: 0.2, pilot: ['#ffe9cf', '#d9184a', '#c9a878'], tyres: { fr: 0.6, fw: 0.68, rr: 0.7, rw: 0.88 },
    wing: { span: 1.66, le: [[0, 0.6], [0.4, 0.74], [0.8, 0.98], [1, 1.34]], te: [[0, 2.5], [0.24, 2.0], [0.6, 1.92], [0.9, 2.14], [1, 1.9]], y: [[0, 0.88], [0.5, 0.94], [1, 0.9]] },
    front: [[0, -0.4, -4.02, 0.64, 0.045], [0.75, -0.4, -4.0, 0.62, 0.045], [1.3, -0.4, -4.12, 0.56, 0.04], [1.5, -0.4, -4.2, 0.3, 0.03]],
  }),
};
function tyre(r, w) { // fat slick with a rounded shoulder
  const p = [[r * 0.52, -w / 2 + 0.05], [r * 0.6, -w / 2], [r * 0.9, -w / 2 + 0.015], [r * 0.985, -w / 2 + 0.07], [r, -w / 2 + 0.13], [r, w / 2 - 0.13], [r * 0.985, w / 2 - 0.07], [r * 0.9, w / 2 - 0.015], [r * 0.6, w / 2], [r * 0.52, w / 2 - 0.05]];
  return new THREE.LatheGeometry(p.map(([a, b]) => new THREE.Vector2(a, b)), 36).rotateZ(Math.PI / 2);
}
export const JET = { marti: '#8fc4ff', vatoz: '#8dffc0', kilic: '#ffd75a', yengec: '#ff8d8a' };

/** What changes on a car while it drives. The numbers live on the meshes, so a second car of the same kind can use the same materials. */
function rig(g, u) {
  const fire = { th: 0, pw: 0 }; for (const m of u.fire) m.userData.fire = fire; u.shadow.userData.fade = 1; u.shadow.renderOrder = 3; u.shadow.matrixAutoUpdate = false;
  g.userData = { ...u, set(th, pw) { fire.th = th; fire.pw = pw; for (const f of u.flames) f.scale.set(0.75 + pw * 0.9, 0.75 + pw * 0.9, 0.2 + th * 0.75 + pw * 4.2); } }; return g;
}
/** The same car once more: shapes and materials are shared, so it needs no new shaders */
export function twin(g) {
  const u = g.userData, bare = [g, ...u.fire, u.shadow].map((o) => [o, o.userData]); for (const [o] of bare) o.userData = { ink: o.userData.ink, seed: o.userData.seed }; const c = g.clone(), shadow = u.shadow.clone(); for (const [o, was] of bare) o.userData = was;
  const a = [], b = []; g.traverse((o) => a.push(o)); c.traverse((o) => b.push(o)); const at = (o) => b[a.indexOf(o)];
  return rig(c, { ...u, shadow, body: at(u.body), blades: at(u.blades), flames: u.flames.map(at), fire: u.fire.map(at), wheels: u.wheels.map((w) => ({ ...w, piv: at(w.piv), spin: at(w.spin) })) });
}
export function buildCraft(id) {
  const g = new THREE.Group(), body = new THREE.Group(), jet = new THREE.Color(JET[id]); g.add(body);
  const P = {
    ...same, tips: [], flames: [], fire: [], wheelsets: [],
    jet(x, y, z, r) { // glowing nozzle and a flat, ragged comic flame
      const d = new THREE.Mesh(new THREE.CircleGeometry(r, 20), P.core); d.position.set(x, y, z); body.add(d);
      const geo = new THREE.CylinderGeometry(1, 1, 1, 30, 10, true).rotateX(Math.PI / 2).translate(0, 0, 0.5), pos = geo.attributes.position, t2 = geo.attributes.uv; for (let i = 0; i < pos.count; i++) { const k = pos.getZ(i), rr = r * (0.86 + 1.25 * Math.pow(k, 0.7)) * (1 - 0.35 * k * k), l = Math.hypot(pos.getX(i), pos.getY(i)) || 1; t2.setY(i, k); pos.setX(i, pos.getX(i) / l * rr); pos.setY(i, pos.getY(i) / l * rr); }
      const c = new THREE.Mesh(geo, P.flame); c.position.set(x, y, z + 0.06); c.frustumCulled = false; Object.assign(c.userData, { ink: 0.4, seed: x * 9 }); body.add(c); P.flames.push(c); P.fire.push(d, c);
    },
    pair(sec, mat, fin = false) { part(foil(sec, fin), mat); part(foil(mirror(sec), fin), mat); },
    driver(x, y, z, a, b, suit) {
      const hel = varnish(LOOK.helmet, { roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08, userData: { a: new THREE.Color(a), b: new THREE.Color(b) } }), cloth = new THREE.MeshStandardNodeMaterial({ color: suit, roughness: 0.85 });
      const put = (geo, mat, px, py, pz, rx = 0, ry = 0) => { const m = part(geo, mat); m.position.set(px, py, pz); m.rotation.set(rx, ry, 0); return m; };
      put(new THREE.SphereGeometry(0.175, 24, 16), hel, x, y, z); put(new THREE.SphereGeometry(0.2, 16, 12).scale(1.12, 0.95, 0.8), cloth, x, y - 0.27, z + 0.02);
      for (const s of [-1, 1]) { put(new THREE.CapsuleGeometry(0.062, 0.26, 4, 10), cloth, s * 0.17, y - 0.24, z - 0.2, -1.15, s * -0.28); put(new THREE.CapsuleGeometry(0.018, 0.12, 3, 6), P.steel, s * 0.42, 0.23, -0.72, 0, 0); put(new THREE.SphereGeometry(0.1, 14, 10).scale(1, 0.78, 0.7), P.white, s * 0.45, 0.35, -0.72); }
      put(new THREE.TorusGeometry(0.1, 0.018, 6, 18), P.dark, x, y - 0.18, z - 0.42, -0.5); part(loft([[-0.98, 0, 0.28, 0.13, 0.014], [-0.8, 0, 0.36, 0.2, 0.016], [-0.7, 0, 0.42, 0.22, 0.012]], { ring: 14 }), P.white);
    },
    wheels(o) {
      const rub = P.rubber, metal = new THREE.MeshStandardNodeMaterial({ color: o.spike, roughness: 0.32, metalness: 0.35, flatShading: true }), rod = new THREE.MeshStandardNodeMaterial({ color: o.rod, roughness: 0.5 });
      const rim = new THREE.MeshStandardNodeMaterial({ roughness: 0.4, metalness: 0.35, side: THREE.DoubleSide }); rim.colorNode = LOOK.rim; rim.userData.rim = new THREE.Color(o.spike);
      for (const [x, z, r, w, front] of [[o.fx, o.fz, o.fr, o.fw, 1], [o.rx, o.rz, o.rr, o.rw, 0]]) for (const s of [-1, 1]) {
        const piv = new THREE.Group(), spin = new THREE.Group(); piv.position.set(s * x, r - 0.6, z); piv.add(spin); const t = new THREE.Mesh(tyre(r, w), rub); t.castShadow = true; spin.add(t);
        for (const q of [-1, 1]) { const d = new THREE.Mesh(new THREE.CircleGeometry(r * 0.56, 28).rotateY(q * Math.PI / 2), rim); d.position.x = q * (w / 2 - 0.1); spin.add(d); }
        const k = r / 0.66, hub = new THREE.Mesh(new THREE.CylinderGeometry(0.15 * k, 0.2 * k, 0.16, 14).rotateZ(-s * Math.PI / 2).translate(s * (w / 2 - 0.04), 0, 0), metal), cone = new THREE.Mesh(new THREE.ConeGeometry(0.135 * k, 0.78 * k, 12).rotateZ(-s * Math.PI / 2).translate(s * (w / 2 + 0.36 * k), 0, 0), metal); hub.castShadow = cone.castShadow = true; spin.add(hub, cone); // the spike
        g.add(piv); P.wheelsets.push({ piv, spin, front, r });
        for (const [y0, y1, dz] of [[0.06, 0.13, -0.36], [0.06, 0.13, 0.36], [-0.17, -0.12, -0.34], [-0.17, -0.12, 0.34]]) { const a = new THREE.Vector3(s * (x - w * 0.3), r - 0.6 + y1, z), b = new THREE.Vector3(s * 0.26, -0.08 + y0, z + dz), m = part(new THREE.CylinderGeometry(0.036, 0.036, a.distanceTo(b), 8), rod); m.position.lerpVectors(a, b, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); }
      }
      P.rear = [o.rx, o.rz];
    },
  };
  function part(geo, mat) {
    if (mat.userData.seenFromAbove) { const p = geo.attributes.position, t = geo.attributes.uv; for (let i = 0; i < p.count; i++) t.setXY(i, p.getX(i) / (LX * 2) + 0.5, 1 - (p.getZ(i) - L0) / (L1 - L0)); } // where the livery sits
    const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; body.add(m); return m;
  }
  BUILD[id](part, P);
  // whirl: six spikes that shoot out of the wheels' plane, and the blur they leave
  const blades = new THREE.Group(), steel = new THREE.MeshStandardNodeMaterial({ color: '#dfe6ee', roughness: 0.25, metalness: 0.7, side: THREE.DoubleSide, flatShading: true }); steel.emissiveNode = LOOK.blade; steel.userData.jet = jet;
  for (let i = 0; i < 6; i++) { const h = new THREE.Group(), c = new THREE.Mesh(new THREE.ConeGeometry(0.2, 2.5, 4).rotateZ(-Math.PI / 2).translate(2.75, 0, 0), steel); c.scale.z = 1.7; c.castShadow = true; h.rotation.y = i * Math.PI / 3 + Math.PI / 6; h.add(c); blades.add(h); }
  const bm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }); bm.colorNode = LOOK.blur; bm.opacityNode = same.blur; bm.userData.jet = jet;
  blades.add(new THREE.Mesh(new THREE.CircleGeometry(4, 40).rotateX(-Math.PI / 2), bm)); blades.position.y = -0.12; blades.visible = false; g.add(blades);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(5, 8).rotateX(-Math.PI / 2), same.shadow);
  return rig(g, { body, blades, tips: P.tips, wheels: P.wheelsets, rear: P.rear, flames: P.flames, fire: P.fire, shadow });
}
