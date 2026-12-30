// Building kit for scenery: boxes, tubes, beams and lattice masts merged into one painted geometry, and helpers to draw many copies.
import * as THREE from 'three/webgpu';
import { Fn, vec3, mat4, materialReference, mix, sin, dot, normalize, step, attribute, positionLocal, normalLocal, positionWorld, normalWorld, transformNormal, mx_noise_float } from 'three/tsl';
import { U } from './sky.js';

const V = (a) => new THREE.Vector3(...a), UP = new THREE.Vector3(0, 1, 0), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), ONE = new THREE.Vector3(1, 1, 1), cc = new THREE.Color();
export const rgb = (h) => { const c = new THREE.Color(h); return vec3(c.r, c.g, c.b); };

export class Kit {
  constructor() { this.P = []; this.N = []; this.C = []; this.L = []; }
  /** lit: how strongly the part glows in its own colour */
  put(geo, col, lit = 0, m = null) {
    const g = geo.index ? geo.toNonIndexed() : geo; if (m) g.applyMatrix4(m); const p = g.attributes.position, n = g.attributes.normal; cc.set(col);
    for (let i = 0; i < p.count; i++) { this.P.push(p.getX(i), p.getY(i), p.getZ(i)); this.N.push(n.getX(i), n.getY(i), n.getZ(i)); this.C.push(cc.r, cc.g, cc.b); this.L.push(lit); } return this;
  }
  at(geo, x, y, z, col, { rx = 0, ry = 0, rz = 0, lit = 0 } = {}) { return this.put(geo, col, lit, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), ONE)); }
  box(w, h, d, x, y, z, col, o) { return this.at(new THREE.BoxGeometry(w, h, d), x, y, z, col, o); }
  cyl(top, bottom, h, x, y, z, col, o = {}) { return this.at(new THREE.CylinderGeometry(top, bottom, h, o.seg ?? 8), x, y, z, col, o); }
  beam(a, b, t, col, lit = 0) { const p = V(a), d = V(b).sub(p), l = d.length(); return this.put(new THREE.BoxGeometry(t, l, t), col, lit, new THREE.Matrix4().compose(p.addScaledVector(d, 0.5), new THREE.Quaternion().setFromUnitVectors(UP, d.divideScalar(l)), ONE)); }
  /** square lattice from a to b, w0 wide at a and w1 wide at b */
  truss(a, b, w0, w1, t, col, n = 5) {
    const p = V(a), d = V(b).sub(p), dir = d.clone().normalize(), u = Math.abs(dir.y) > 0.7 ? new THREE.Vector3(1, 0, 0) : UP.clone(); u.addScaledVector(dir, -u.dot(dir)).normalize(); const v = dir.clone().cross(u);
    const c = (k, i) => { const w = (w0 + (w1 - w0) * k) / 2, [e, f] = [[1, 1], [1, -1], [-1, -1], [-1, 1]][i % 4]; return p.clone().addScaledVector(d, k).addScaledVector(u, e * w).addScaledVector(v, f * w).toArray(); };
    for (let i = 0; i < 4; i++) { this.beam(c(0, i), c(1, i), t, col); for (let j = 0; j < n; j++) this.beam(c(j / n, i + (j % 2)), c((j + 1) / n, i + 1 - (j % 2)), t * 0.6, col); } return this;
  }
  done() { const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', this.P, 3], ['normal', this.N, 3], ['color', this.C, 3], ['lit', this.L, 1]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); return g; }
}
// three.js writes a shader for every new graph of nodes, tens of milliseconds each. So graphs are made once and shared by all materials that look alike, on every track;
// colours that differ are read from the material: tint('rock') is material.userData.rock.
export const tint = (n) => materialReference('userData.' + n, 'color');
const PAINT = attribute('color', 'vec3'), WORN = PAINT.mul(mx_noise_float(positionWorld.mul(0.3)).mul(0.3).add(1)), LIT = PAINT.mul(attribute('lit', 'float'));
/** Material for kit geometry: painted and a little weathered */
export function paint(o = {}) { const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.8, ...o }); m.colorNode = WORN; m.emissiveNode = LIT; return m; }
const GLOW = Fn(() => { const k = mx_noise_float(positionWorld.xz.mul(0.013)), lit = dot(normalWorld, normalize(vec3(0.4, 0.75, 0.3))).mul(0.45).add(0.6), c = mix(mix(vec3(0.15, 1.3, 1.15), vec3(1.5, 0.28, 1.05), step(-0.08, k)), vec3(1.7, 0.95, 0.18), step(0.24, k)); return c.mul(lit).mul(sin(U.time.mul(0.9).add(k.mul(20))).mul(0.12).add(0.95)); })();
/** Glowing crystal; the colour drifts from place to place */
export function crystal() { const m = new THREE.MeshBasicNodeMaterial({ fog: true }); m.colorNode = GLOW; return m; }
const ROWS = ['instA', 'instB', 'instC', 'instD'], INST = mat4(...ROWS.map((n) => attribute(n, 'vec4')));
const PLACED = new Map();
/** Lets a material draw copies() as well as plain meshes */
function placed(mat) {
  if (mat.userData.placed) return mat; mat.userData.placed = true; const own = mat.positionNode; if (PLACED.has(own)) { mat.positionNode = PLACED.get(own); return mat; }
  mat.positionNode = Fn((b) => { if (own) positionLocal.assign(own); if (b.geometry.attributes.instA) { positionLocal.assign(INST.mul(positionLocal).xyz); if (b.geometry.attributes.normal) normalLocal.assign(transformNormal(normalLocal, INST)); } return positionLocal; })(); PLACED.set(own, mat.positionNode); return mat;
}
/** Many copies of one shape in a single draw. three.js writes a new shader for every InstancedMesh; here the matrices are vertex data, so all copies in one material share one shader. */
export function copies(geo, mat, list, { ink, cull = true } = {}) {
  const g = new THREE.InstancedBufferGeometry(), a = new Float32Array(list.length * 16), buf = new THREE.InstancedInterleavedBuffer(a, 16, 1), ball = new THREE.Sphere(), one = new THREE.Sphere(); if (!geo.boundingSphere) geo.computeBoundingSphere();
  g.index = geo.index; Object.assign(g.attributes, geo.attributes); ROWS.forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(buf, 4, i * 4))); g.instanceCount = list.length; g.boundingSphere = geo.boundingSphere;
  ball.makeEmpty(); list.forEach((m, i) => { m.toArray(a, i * 16); ball.union(one.copy(geo.boundingSphere).applyMatrix4(m)); });
  const o = new THREE.Mesh(g, placed(mat)); o.boundingSphere = ball; o.frustumCulled = cull; if (ink !== undefined) o.userData.ink = ink; return o;
}
/** Copies in groups of neighbours: groups out of view are skipped */
export function many(geo, mat, list, { ink = 0.7, size = 96 } = {}) { const g = new THREE.Group(); for (let i = 0; i < list.length; i += size) g.add(copies(geo, mat, list.slice(i, i + size), { ink })); return g; }
/** Hanging cables. spans: [from, to, sag] */
export function wires(spans, col, w = 0.09) {
  const P = [], I = []; for (const [a, b, sag] of spans) { const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, sx = -(b[2] - a[2]) / l * w, sz = (b[0] - a[0]) / l * w; for (let k = 0; k <= 10; k++) { const t = k / 10, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), z = a[2] + (b[2] - a[2]) * t, o = P.length / 3; P.push(x, y - w, z, x, y + w, z, x - sx, y, z - sz, x + sx, y, z + sz); if (k) for (const e of [0, 2]) I.push(o + e - 4, o + e - 3, o + e, o + e - 3, o + e + 1, o + e); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); const m = new THREE.Mesh(g, new THREE.MeshBasicNodeMaterial({ color: col, side: THREE.DoubleSide })); m.userData.ink = 0.15; return m;
}
