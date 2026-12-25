// Four original open-wheel racers, each shaped after a sea animal. Bodies are lofted from cross-sections, wings from foil profiles;
// paint patterns are computed from position in the shader. Wheel rims are little ship propellers.
import * as THREE from 'three/webgpu';
import { Fn, vec3, float, mix, step, abs, positionGeometry, uniform, uv, sin, mx_noise_float, vec2, fract } from 'three/tsl';
import { smoothstep } from './tsl-util.js';
import { U } from './sky.js';

const H = (h) => { const c = new THREE.Color(h); return vec3(c.r, c.g, c.b); };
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

const paint = (fn, o = {}) => { const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.34, metalness: 0.08, clearcoat: 1, clearcoatRoughness: 0.08, side: THREE.DoubleSide, ...o }); m.colorNode = Fn(() => fn(positionGeometry))(); return m; };
const band = (v, a, b) => step(a, v).mul(step(v, b));

// Coordinates: -z is forward, the road is at y = -0.6.
const BUILD = {
  marti(add, P) { // Gull: white and cobalt, cranked gull-wing aerofoils
    const W = H('#fbf8ef'), B = H('#1546a0'), Y = H('#ffb400'), K = H('#1a2330');
    const body = paint((p) => { let c = mix(W, B, step(abs(p.x), 0.11).mul(step(0, p.y)).mul(step(-2.7, p.z))); c = mix(c, B, band(p.z.add(p.y.mul(0.6)), 0.95, 1.35)); c = mix(c, Y, step(p.z, -3)); return mix(c, K, step(p.y, -0.3)); });
    add(loft([[-3.75, 0, -0.27, 0.03, 0.02], [-3.1, 0, -0.2, 0.17, 0.1], [-2, 0, -0.1, 0.28, 0.2, 2.4], [-0.9, 0, -0.03, 0.42, 0.31, 2.6], [0.3, 0, 0, 0.46, 0.38, 2.6], [1.4, 0, 0.02, 0.36, 0.36, 2.4], [2.45, 0, -0.02, 0.2, 0.2]]), body);
    add(loft([[0.1, 0, 0.42, 0.12, 0.12], [0.5, 0, 0.5, 0.17, 0.2], [1.3, 0, 0.34, 0.13, 0.17], [2.2, 0, 0.14, 0.05, 0.06]]), body);
    const pod = paint((p) => { let c = mix(W, B, step(0.35, fract(p.z.mul(0.9).add(p.y))).mul(step(0.5, p.z))); return mix(c, K, step(p.y, -0.36)); });
    for (const s of [-1, 1]) add(loft([[-0.65, s * 0.72, -0.18, 0.24, 0.2, 3.4], [0.1, s * 0.76, -0.17, 0.33, 0.24, 3], [1, s * 0.68, -0.18, 0.28, 0.2, 2.8], [1.8, s * 0.5, -0.2, 0.1, 0.1]]), pod);
    const wing = paint((p) => { let c = mix(W, B, band(abs(p.x), 0.72, 0.98)); return mix(c, K, step(1.32, abs(p.x))); });
    P.pair([[0, -0.3, -3.35, 0.62, 0.05], [0.65, -0.24, -3.2, 0.6, 0.05], [1.1, -0.34, -3, 0.5, 0.04], [1.62, -0.42, -2.75, 0.36, 0.03]], wing);
    P.pair([[0, 0.72, 2.05, 0.7, 0.05], [0.55, 0.98, 1.95, 0.72, 0.05], [1.05, 0.86, 2.1, 0.62, 0.04], [1.5, 0.52, 2.35, 0.4, 0.03]], wing);
    P.pair([[0.2, 0.05, 1.8, 0.6, 0.03], [0.3, 0.5, 1.95, 0.55, 0.03], [0.36, 0.86, 2.05, 0.5, 0.025]], P.dark, true);
    P.driver(0, 0.36, -0.12, '#ffc917', '#1546a0'); P.jet(-0.24, 0.02, 2.35, 0.17); P.jet(0.24, 0.02, 2.35, 0.17); P.can(-0.24, 0.02, 1.6, 2.36, 0.18); P.can(0.24, 0.02, 1.6, 2.36, 0.18);
    P.wheels({ fx: 1.36, fz: -2.05, fr: 0.44, fw: 0.42, rx: 1.42, rz: 1.72, rr: 0.54, rw: 0.62, rim: '#fbf8ef', band: '#1546a0' }); P.tips.push([1.5, 0.52, 2.7], [-1.5, 0.52, 2.7]);
  },
  vatoz(add, P) { // Manta: violet, one wide disc of a body between the wheels
    const D = H('#2c1d4f'), A = H('#7a3ff2'), T = H('#19e0c4'), L = H('#d9d0f0');
    const skin = paint((p) => { const x = abs(p.x), v = p.z.add(x.mul(0.8)); let c = mix(D, A, smoothstep(0.15, 0.95, fract(v.mul(0.7)))); c = mix(c, T, band(x, 0.3, 0.36).mul(step(0, p.y))); c = mix(c, T, band(v, 1.55, 1.68)); return mix(c, L, step(p.y, -0.32)); }, { roughness: 0.28 });
    add(loft([[-3.1, 0, -0.28, 0.4, 0.05], [-2.4, 0, -0.2, 0.44, 0.14, 2.2], [-1.2, 0, -0.1, 0.56, 0.26, 2.2], [0.2, 0, -0.03, 0.62, 0.35, 2.2], [1.4, 0, -0.03, 0.46, 0.32], [2.5, 0, -0.08, 0.2, 0.16], [3.6, 0, 0.02, 0.03, 0.03]]), skin);
    P.pair([[0.25, -0.2, -1.45, 2.9, 0.2], [0.75, -0.2, -1.2, 2.5, 0.16], [1.15, -0.25, -0.65, 1.5, 0.1], [1.45, -0.32, 0, 0.45, 0.03]], skin);
    P.pair([[0.3, -0.27, -2.95, 0.7, 0.07], [0.62, -0.24, -3.45, 0.6, 0.06], [0.5, -0.3, -3.95, 0.24, 0.03]], skin);
    P.pair([[0.5, -0.26, -2.95, 0.45, 0.05], [1.1, -0.36, -2.8, 0.4, 0.04], [1.6, -0.44, -2.55, 0.25, 0.03]], skin);
    P.pair([[0, 0.5, 1.75, 1.05, 0.06], [0.7, 0.56, 1.85, 0.95, 0.055], [1.3, 0.38, 2.15, 0.65, 0.04], [1.66, 0.02, 2.5, 0.2, 0.02]], skin);
    P.pair([[0.26, 0.05, 1.5, 0.7, 0.04], [0.38, 0.5, 1.85, 0.7, 0.03]], P.dark, true);
    add(loft([[0.1, 0, 0.36, 0.2, 0.08], [0.6, 0, 0.42, 0.28, 0.11], [1.5, 0, 0.26, 0.16, 0.1], [2.2, 0, 0.1, 0.05, 0.05]]), skin);
    P.driver(0, 0.31, -0.2, '#19e0c4', '#2c1d4f'); for (const s of [-1, 1]) { P.jet(s * 0.42, -0.04, 2.35, 0.2, 0.6); P.can(s * 0.42, -0.04, 1.5, 2.36, 0.21, 0.6); }
    P.wheels({ fx: 1.4, fz: -1.95, fr: 0.42, fw: 0.44, rx: 1.46, rz: 1.62, rr: 0.52, rw: 0.62, rim: '#19e0c4', band: '#7a3ff2' }); P.tips.push([1.66, 0.02, 2.6], [-1.66, 0.02, 2.6]);
  },
  kilic(add, P) { // Swordfish: saffron needle with a tall dorsal sail
    const Y = H('#ffc917'), N = H('#0f2547'), S = H('#cfd8e2'), O = H('#2f8fe0');
    const body = paint((p) => { let c = mix(Y, N, step(p.y, -0.24)); c = mix(c, N, step(0, sin(p.z.mul(6).add(abs(p.x).mul(5)))).mul(band(p.z, 0.4, 2.2)).mul(step(p.y, 0.2))); c = mix(c, S, step(p.z, -3.6)); return mix(c, O, band(p.z, -3.6, -3.42)); });
    add(loft([[-5.2, 0, -0.2, 0.012, 0.012], [-4.4, 0, -0.2, 0.045, 0.035], [-3.5, 0, -0.18, 0.12, 0.09], [-2.3, 0, -0.1, 0.22, 0.17], [-0.9, 0, -0.03, 0.36, 0.28], [0.4, 0, 0, 0.42, 0.36, 2.3], [1.6, 0, 0.02, 0.36, 0.34], [2.5, 0, 0.02, 0.28, 0.28]]), body);
    const fin = paint((p) => { const v = fract(p.z.mul(1.7).sub(p.y.mul(0.6))); return mix(mix(N, H('#2466c4'), step(0.5, v)), Y, step(1.12, p.y)); }); P.solo([[0, 0.28, 0.35, 2.3, 0.05], [0, 0.7, 0.75, 2.05, 0.04], [0, 1.1, 1.4, 1.5, 0.03], [0, 1.36, 2.3, 0.65, 0.02]], fin, true);
    for (const s of [-1, 1]) add(loft([[-0.2, s * 0.6, -0.2, 0.14, 0.16, 3], [0.5, s * 0.64, -0.2, 0.22, 0.2, 3], [1.5, s * 0.52, -0.2, 0.12, 0.12]]), body);
    const wing = paint((p) => mix(Y, N, step(0.95, abs(p.x)))); P.pair([[0.05, -0.2, -3.5, 0.62, 0.05], [0.8, -0.34, -3.15, 0.45, 0.04], [1.5, -0.42, -2.75, 0.24, 0.025]], wing);
    P.pair([[0.12, 0.42, 2.0, 0.72, 0.05], [0.85, 0.42, 2.2, 0.55, 0.04], [1.36, 0.62, 2.55, 0.3, 0.025]], wing);
    P.driver(0, 0.32, -0.35, '#fbf8ef', '#2f8fe0'); P.jet(0, 0.03, 2.62, 0.29); P.can(0, 0.03, 1.9, 2.63, 0.31);
    P.wheels({ fx: 1.3, fz: -2.3, fr: 0.42, fw: 0.36, rx: 1.36, rz: 1.75, rr: 0.55, rw: 0.52, rim: '#ffc917', band: '#fbf8ef' }); P.tips.push([1.36, 0.62, 2.8], [-1.36, 0.62, 2.8]);
  },
  yengec(add, P) { // Crab: broad orange shell, pincer nose, fat tyres
    const O = H('#ff7a1a'), C = H('#ffe9cf'), K = H('#26313a'), D = H('#a8430a');
    const shell = paint((p) => { let c = mix(O, D, smoothstep(0, -0.3, p.y)); c = mix(c, C, band(p.z, -0.75, -0.42).add(band(p.z, -0.3, -0.2))); return mix(c, K, step(p.y, -0.36)); }, { roughness: 0.42 });
    const claw = paint((p) => { const c = mix(O, C, step(p.z, -2.95)); return mix(c, K, band(p.z, -2.95, -2.82).add(step(p.y, -0.42))); }, { roughness: 0.42 });
    add(loft([[-2.6, 0, -0.24, 0.3, 0.1, 2.6], [-1.7, 0, -0.12, 0.52, 0.24, 2.8], [-0.4, 0, -0.05, 0.8, 0.34, 3], [0.9, 0, -0.04, 0.86, 0.36, 3], [2.1, 0, -0.04, 0.56, 0.3, 2.8]]), shell);
    for (const s of [-1, 1]) {
      add(loft([[-3.9, s * 0.2, -0.3, 0.03, 0.03], [-3.4, s * 0.52, -0.28, 0.17, 0.1, 2.4], [-2.9, s * 0.62, -0.26, 0.24, 0.14, 2.6], [-2.2, s * 0.46, -0.22, 0.2, 0.14, 2.6], [-1.5, s * 0.4, -0.16, 0.16, 0.14]]), claw);
      add(loft([[-3.55, s * 0.98, -0.32, 0.03, 0.03], [-3.1, s * 0.96, -0.29, 0.1, 0.08], [-2.6, s * 0.74, -0.26, 0.12, 0.1], [-2.2, s * 0.56, -0.24, 0.08, 0.08]]), claw);
    }
    const wing = paint((p) => mix(O, C, band(abs(p.x), 0.9, 1.15))); P.pair([[0, 0.56, 1.8, 0.8, 0.07], [0.8, 0.56, 1.8, 0.8, 0.07], [1.45, 0.5, 1.9, 0.7, 0.06]], wing); P.pair([[0, 0.88, 2.15, 0.45, 0.045], [1.45, 0.82, 2.2, 0.42, 0.04]], wing); P.pair([[1.46, 0.2, 1.75, 0.95, 0.03], [1.46, 0.95, 1.95, 0.75, 0.03]], P.dark, true); P.pair([[0.5, 0.15, 1.6, 0.6, 0.04], [0.5, 0.56, 1.85, 0.5, 0.03]], P.dark, true);
    add(loft([[0.05, 0, 0.42, 0.28, 0.16, 3], [0.6, 0, 0.46, 0.34, 0.18, 3], [1.4, 0, 0.36, 0.26, 0.14, 3]]), shell);
    P.driver(0, 0.42, -0.28, '#26313a', '#ffe9cf'); for (const s of [-1, 1]) { P.jet(s * 0.38, 0.02, 2.45, 0.24); P.can(s * 0.38, 0.02, 1.6, 2.46, 0.26); }
    P.wheels({ fx: 1.42, fz: -1.8, fr: 0.5, fw: 0.54, rx: 1.46, rz: 1.62, rr: 0.6, rw: 0.76, rim: '#ffe9cf', band: '#ff7a1a' }); P.tips.push([1.46, 0.9, 2.6], [-1.46, 0.9, 2.6]);
  },
};
function tyre(r, w) { // yuvarlatılmış lastik profili
  const p = [[r * 0.6, -w / 2 + 0.02], [r * 0.72, -w / 2], [r * 0.93, -w / 2 + 0.015], [r, -w / 2 + 0.08], [r, w / 2 - 0.08], [r * 0.93, w / 2 - 0.015], [r * 0.72, w / 2], [r * 0.6, w / 2 - 0.02]];
  return new THREE.LatheGeometry(p.map(([a, b]) => new THREE.Vector2(a, b)), 36).rotateZ(Math.PI / 2);
}
export const JET = { marti: '#5fd0ff', vatoz: '#4dffd8', kilic: '#ffb340', yengec: '#ff8a3c' };

export function buildCraft(id) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const thrust = uniform(0), power = uniform(0), jc = H(JET[id]);
  const P = {
    dark: new THREE.MeshStandardNodeMaterial({ color: '#1a2129', roughness: 0.42, metalness: 0.75, side: THREE.DoubleSide }),
    glass: new THREE.MeshPhysicalNodeMaterial({ color: '#081018', roughness: 0.06, metalness: 0.2, clearcoat: 1 }), tips: [],
    jet(x, y, z, r, squash = 1) {
      const core = new THREE.MeshBasicNodeMaterial({ fog: false }); core.colorNode = mix(jc, vec3(1, 1, 1), 0.35).mul(thrust.mul(1.3).add(power.mul(4)).add(0.15));
      const d = new THREE.Mesh(new THREE.CircleGeometry(r * 0.86, 18), core); d.position.set(x, y, z + 0.05); d.scale.y = squash; body.add(d);
      const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
      const v = uv().y, fl = mx_noise_float(vec2(v.mul(5).add(U.time.mul(26)), U.time.mul(9).add(x * 7))).mul(0.4).add(0.85);
      m.colorNode = mix(jc, vec3(1, 1, 1), v.pow(3).mul(0.8)).mul(power.mul(3.4).add(1.5)).mul(fl); m.opacityNode = v.pow(1.7).mul(thrust.mul(0.35).add(power.mul(0.65)));
      const c = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.12, r * 0.92, 1, 16, 6, true).rotateX(-Math.PI / 2).rotateZ(0).translate(0, 0, 0.5), m); // y+ uç → z-
      c.geometry.rotateY(Math.PI).translate(0, 0, 1); { const t = c.geometry.attributes.uv, q = c.geometry.attributes.position; for (let i = 0; i < t.count; i++) t.setY(i, 1 - q.getZ(i)); for (let i = 0; i < q.count; i++) { const z0 = q.getZ(i), rr = (1 - z0 * 0.88) * r * 0.92, l = Math.hypot(q.getX(i), q.getY(i)) || 1; q.setX(i, q.getX(i) / l * rr); q.setY(i, q.getY(i) / l * rr * squash); } }
      c.position.set(x, y, z); c.renderOrder = 5; c.frustumCulled = false; body.add(c); P.flames.push(c);
    }, flames: [], wheelsets: [],
    pair(sec, mat, fin = false) { part(foil(sec, fin), mat); part(foil(mirror(sec), fin), mat); },
    solo(sec, mat, fin = false) { part(foil(sec, fin), mat); },
    can(x, y, z0, z1, r, sq = 1) { part(loft([[z0, x, y, r * 0.8, r * 0.8 * sq], [(z0 + z1) / 2, x, y, r * 1.15, r * 1.15 * sq], [z1, x, y, r, r * sq]], { ring: 18 }), P.dark); },
    driver(x, y, z, a, b) {
      const A = H(a), B = H(b), hel = paint((p) => { let c = mix(A, B, step(abs(p.x), 0.05)); c = mix(c, B, band(p.y, -0.09, -0.06)); return mix(c, vec3(0.01, 0.015, 0.03), band(p.y, -0.05, 0.07).mul(step(p.z, -0.03))); }, { roughness: 0.2 });
      part(new THREE.SphereGeometry(0.185, 24, 16), hel).position.set(x, y, z); part(new THREE.TorusGeometry(0.3, 0.045, 8, 28).rotateX(Math.PI / 2).scale(0.92, 1, 1.35), P.dark).position.set(x, y - 0.1, z - 0.06);
      const ws = part(loft([[z - 0.75, x, y - 0.06, 0.12, 0.02], [z - 0.62, x, y + 0.02, 0.2, 0.03]], { ring: 12 }), P.glass); return ws;
    },
    wheels(o) {
      const rub = new THREE.MeshStandardNodeMaterial({ roughness: 0.82, side: THREE.DoubleSide }), bc = H(o.band), rc = H(o.rim); rub.colorNode = Fn(() => { const v = uv().y, side = smoothstep(0.17, 0.19, v).mul(smoothstep(0.23, 0.21, v)).add(smoothstep(0.83, 0.81, v).mul(smoothstep(0.77, 0.79, v))), tread = step(0.86, fract(uv().x.mul(26))).mul(band(v, 0.4, 0.6)); return mix(vec3(0.028, 0.03, 0.035).mul(tread.mul(-0.6).add(1)), bc, side.mul(0.85)); })();
      const rim = new THREE.MeshStandardNodeMaterial({ roughness: 0.3, metalness: 0.55, side: THREE.DoubleSide }); rim.colorNode = Fn(() => { const q = uv().sub(0.5).mul(2), r = q.length(), a = q.y.atan(q.x).div(6.28318).add(0.5), bl = fract(a.mul(5).add(r.mul(0.55))), blade = step(bl, 0.52).mul(step(r, 0.86)); return mix(mix(vec3(0.02, 0.025, 0.03), rc, blade), rc.mul(0.8), step(0.86, r).add(step(r, 0.24))); })();
      for (const [x, z, r, w, front] of [[o.fx, o.fz, o.fr, o.fw, 1], [o.rx, o.rz, o.rr, o.rw, 0]]) for (const s of [-1, 1]) {
        const piv = new THREE.Group(), spin = new THREE.Group(); piv.position.set(s * x, r - 0.6, z); piv.add(spin); const t = new THREE.Mesh(tyre(r, w), rub); t.castShadow = true; spin.add(t);
        for (const q of [-1, 1]) { const d = new THREE.Mesh(new THREE.CircleGeometry(r * 0.66, 28).rotateY(q * Math.PI / 2), rim); d.position.x = q * (w / 2 - 0.07); spin.add(d); } g.add(piv); P.wheelsets.push({ piv, spin, front, r });
        for (const [y0, y1, dz] of [[0.02, 0.1, -0.34], [0.02, 0.1, 0.34], [-0.2, -0.12, -0.3], [-0.2, -0.12, 0.3]]) { const a = new THREE.Vector3(s * (x - w * 0.4), r - 0.6 + y1, z), b = new THREE.Vector3(s * 0.28, -0.1 + y0, z + dz), m = part(new THREE.CylinderGeometry(0.03, 0.03, a.distanceTo(b), 6), P.dark); m.position.lerpVectors(a, b, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); }
      }
      P.rear = [o.rx, o.rz];
    },
  };
  function part(geo, mat) { const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; body.add(m); return m; }
  BUILD[id](part, P);
  // whirl: six spikes that shoot out of the wheels' plane, and the blur they leave
  const blades = new THREE.Group(), steel = new THREE.MeshStandardNodeMaterial({ color: '#dfe6ee', roughness: 0.25, metalness: 0.7, side: THREE.DoubleSide, flatShading: true }); steel.emissiveNode = jc.mul(0.35);
  for (let i = 0; i < 6; i++) { const h = new THREE.Group(), c = new THREE.Mesh(new THREE.ConeGeometry(0.2, 2.5, 4).rotateZ(-Math.PI / 2).translate(2.75, 0, 0), steel); c.scale.z = 1.7; c.castShadow = true; h.rotation.y = i * Math.PI / 3 + Math.PI / 6; h.add(c); blades.add(h); }
  const bm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }), br = uv().sub(0.5).length().mul(2); bm.colorNode = mix(jc, vec3(1, 1, 1), 0.3).mul(1.5); bm.opacityNode = smoothstep(0.42, 0.95, br).mul(smoothstep(1, 0.96, br)).mul(0.6);
  blades.add(new THREE.Mesh(new THREE.CircleGeometry(4, 40).rotateX(-Math.PI / 2), bm)); blades.position.y = -0.12; blades.visible = false; g.add(blades);
  const q = uv().sub(0.5).length().mul(2);
  const sh = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, color: '#000', polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), sf = uniform(1); sh.opacityNode = smoothstep(1, 0.25, q).mul(0.55).mul(sf);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(5, 8).rotateX(-Math.PI / 2), sh); shadow.renderOrder = 3; shadow.matrixAutoUpdate = false;
  g.userData = {
    body, blades, tips: P.tips, wheels: P.wheelsets, rear: P.rear, shadow, shadowFade: sf,
    set(th, pw) { thrust.value = th; power.value = pw; for (const f of P.flames) f.scale.set(1 + pw * 0.25, 1 + pw * 0.25, 0.25 + th * 1.1 + pw * 4.4); },
  };
  return g;
}
