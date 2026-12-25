// Scenery on top of the ground from waste.js: canyon mesas, wind turbines, ice peaks, rock arches and the crystal cave.
import * as THREE from 'three/webgpu';
import { Fn, vec3, mix, sin, abs, dot, normalize, positionWorld, normalWorld, mx_noise_float, uv, step, fract } from 'three/tsl';
import { smoothstep } from './tsl-util.js';
import { U } from './sky.js';
import { rng, frameMatrix, tunnelParts } from './road.js';
import { makeLand, buildWaste } from './waste.js';

function rockGeo(seed, kind) {
  const g = new THREE.IcosahedronGeometry(1, 9), p = g.attributes.position, r = rng(seed), a = [r() * 9, r() * 9, r() * 9], v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const { x, y, z } = v;
    let d = 1 + 0.2 * Math.sin(x * 3.1 + a[0]) * Math.cos(z * 2.7 + a[1]) + 0.12 * Math.sin(x * 7 + y * 5 + a[2]) + 0.08 * Math.sin(z * 11 + a[0]) * Math.sin(y * 9 + a[1]), h = y;
    if (kind === 'stack') { h = Math.sign(y) * Math.pow(Math.abs(y), 0.55); d *= 1 - 0.32 * Math.max(0, h) + 0.13 * Math.sin(h * 9 + a[1]); h = Math.round(h * 9) / 9 * 0.5 + h * 0.5; }
    else { h = y + 0.35 * Math.max(0, Math.sin(x * 2.3 + a[0])) * (y > 0 ? 1 : 0); d *= 1 + 0.14 * Math.sign(Math.sin(x * 4 + z * 3 + a[2])); }
    p.setXYZ(i, x * d, h, z * d);
  }
  g.computeVertexNormals(); return g;
}
const FLOOR = -58, CEIL = -3;
/** Around the glass tunnel: a cave with glowing veins, dripstone from floor and roof, and crystals */
function cavern(track, g, r) {
  const z = track.zones.find((q) => q.type === 'tunnel'), at = (k) => track.frame(z.s0 + (z.s1 - z.s0) * k), cave = new THREE.Group(), d = new THREE.Object3D(); g.add(cave);
  const rock = new THREE.MeshBasicNodeMaterial({ fog: true }); rock.colorNode = Fn(() => { const n = mx_noise_float(positionWorld.xz.mul(0.03)), v = smoothstep(0.05, 0, abs(mx_noise_float(positionWorld.xz.mul(0.045).add(n)))); return mix(vec3(0.02, 0.012, 0.045), vec3(0.06, 0.04, 0.12), n.add(0.5)).add(vec3(0.75, 0.2, 0.95).mul(v).mul(0.5)); })();
  for (const [y, a] of [[FLOOR, -1], [CEIL, 1]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2600).rotateX(a * Math.PI / 2), rock); m.position.set(-200, y, -100); cave.add(m); }
  const near = (x, q) => { let m = 1e9; for (let j = 0; j < track.n; j += 3) m = Math.min(m, Math.hypot(track.pos[j][0] - x, track.pos[j][2] - q)); return m; };
  const drip = new THREE.MeshStandardNodeMaterial({ color: '#3a2f5c', roughness: 0.9, flatShading: true, emissive: '#0c0718' });
  for (const up of [1, -1]) { // floor, roof
    const im = new THREE.InstancedMesh(rockGeo(91 + up, 'stack'), drip, 46);
    for (let i = 0; i < 46; i++) { const f = at(0.1 + r() * 0.8), sg = i % 2 ? 1 : -1, o = track.hw + 22 + r() * 60, q = 5 + r() * 9; d.position.set(f.p[0] + f.r[0] * sg * o, up > 0 ? FLOOR : CEIL, f.p[2] + f.r[2] * sg * o); d.rotation.set(up > 0 ? 0 : Math.PI, r() * 6, 0); d.scale.set(q, near(d.position.x, d.position.z) < track.hw + 14 ? 0.01 : 14 + r() * 24, q); d.updateMatrix(); im.setMatrixAt(i, d.matrix); }
    im.frustumCulled = false; cave.add(im);
  }
  const glow = new THREE.MeshBasicNodeMaterial({ fog: true }); glow.colorNode = Fn(() => { const k = mx_noise_float(positionWorld.xz.mul(0.013)), lit = dot(normalWorld, normalize(vec3(0.4, 0.75, 0.3))).mul(0.45).add(0.6), c = mix(mix(vec3(0.15, 1.3, 1.15), vec3(1.5, 0.28, 1.05), step(-0.08, k)), vec3(1.7, 0.95, 0.18), step(0.24, k)); return c.mul(lit).mul(sin(U.time.mul(0.9).add(k.mul(20))).mul(0.12).add(0.95)); })();
  const im = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1), glow, 240);
  for (let c = 0, i = 0; c < 60; c++) { const f = at(0.1 + 0.8 * (c + r()) / 60), sg = c % 2 ? 1 : -1, o = track.hw + 11 + r() * r() * 46, x = f.p[0] + f.r[0] * sg * o, y = f.p[2] + f.r[2] * sg * o, ok = near(x, y) > track.hw + 8; for (let k = 0; k < 4; k++, i++) { const h = ok ? (k ? 9 + r() * 10 : 20 + r() * 16) : 0.01; d.position.set(x + (r() - 0.5) * 9, FLOOR + h * 0.55, y + (r() - 0.5) * 9); d.rotation.set((r() - 0.5) * 0.8, r() * 6, (r() - 0.5) * 0.8); d.scale.set(h * 0.13, h, h * 0.13); d.updateMatrix(); im.setMatrixAt(i, d.matrix); } }
  im.frustumCulled = false; cave.add(im);
}

/** rocks: [kind, count per shape, smallest and largest radius, height per radius]; arches: where the road runs through a rock arch */
const SET = {
  fener: { rocks: ['stack', 24, 14, 62, 1.25], arches: [0.3, 0.6] },
  burun: { rocks: ['stack', 12, 8, 34, 1.1], arches: [0.045, 0.79], turbines: 15 },
  kutup: { rocks: ['ice', 26, 16, 78, 1.35], arches: [0.25, 0.46, 0.83] },
  derin: { rocks: ['stack', 14, 10, 40, 1.3], arches: [0.72], cave: true },
};
export function buildWorld(track, p, id) {
  const g = new THREE.Group(), r = rng(id.length * 7919 + id.charCodeAt(0) * 31), anim = [], d = new THREE.Object3D(), land = makeLand(track), set = SET[id];
  g.add(buildWaste(track, p, land, tunnelParts(track)?.holes)); if (!set) return { group: g, land, update() {} };
  const xs = track.pos.map((q) => q[0]), zs = track.pos.map((q) => q[2]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  const clear = (x, z) => { let m = 1e9; for (let i = 0; i < track.n; i += 2) m = Math.min(m, Math.hypot(xs[i] - x, zs[i] - z)); return m - track.hw; };
  const taken = [], spot = (rad, near, far) => { for (let k = 0; k < 60; k++) { const x = x0 - far + r() * (x1 - x0 + 2 * far), z = z0 - far + r() * (z1 - z0 + 2 * far); if (clear(x, z) > rad + near && taken.every((t) => Math.hypot(t[0] - x, t[1] - z) > t[2] + rad)) { taken.push([x, z, rad]); return [x, z]; } } return null; };

  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, flatShading: true }), rk = new THREE.Color(p.rock), cp = new THREE.Color(p.cap);
  mat.colorNode = Fn(() => { const n = mx_noise_float(positionWorld.mul(0.08)), strata = sin(positionWorld.y.mul(0.55).add(n.mul(3))).mul(0.16).add(0.92); return mix(vec3(rk.r, rk.g, rk.b).mul(strata).mul(n.mul(0.25).add(1)), vec3(cp.r, cp.g, cp.b).mul(n.mul(0.3).add(1)), smoothstep(0.55, 0.8, normalWorld.y)); })();
  const [kind, count, small, large, tall] = set.rocks;
  for (let k = 0; k < 3; k++) {
    const list = []; for (let i = 0; i < count; i++) { const b = r(), rad = small + b * b * (large - small), q = spot(rad, 14, 460); if (q) list.push([...q, rad]); }
    const im = new THREE.InstancedMesh(rockGeo(id.length * 100 + k * 17 + 3, kind), mat, list.length);
    list.forEach(([x, z, rad], i) => { const h = rad * tall * (0.6 + r() * 0.7); d.position.set(x, land(x, z) + h * 0.45, z); d.rotation.set(0, r() * 6.28, 0); d.scale.set(rad * 0.8, h, rad * (0.65 + r() * 0.3)); d.updateMatrix(); im.setMatrixAt(i, d.matrix); }); im.frustumCulled = false; im.userData.ink = 0.6; g.add(im);
  }
  set.arches.forEach((at, ai) => {
    const R = track.hw + 13, t = new THREE.TorusGeometry(R, 7.5, 14, 40, Math.PI * 1.36).rotateZ(-Math.PI * 0.18).toNonIndexed(), q = t.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < q.count; i++) { v.fromBufferAttribute(q, i); const n = 1 + 0.1 * Math.sin(v.x * 0.55 + ai) * Math.cos(v.y * 0.42) + 0.06 * Math.sin(v.z * 0.9 + v.y * 0.7), m = Math.hypot(v.x, v.y), out = Math.max(0, m - R); q.setXYZ(i, v.x * (1 + out / m * 0.35 * n), v.y * (1 + out / m * 0.5 * n), v.z * n * (1.15 + 0.35 * Math.max(0, -v.y / R))); }
    t.computeVertexNormals(); const m = new THREE.Mesh(t, mat), f = track.frame(at * track.length); m.rotation.y = Math.atan2(f.t[0], f.t[2]); m.position.set(f.p[0], f.p[1] + 2, f.p[2]); m.scale.y = 1.15; m.castShadow = true; g.add(m);
  });

  const M = (c, o = {}) => new THREE.MeshStandardNodeMaterial({ color: c, roughness: 0.7, ...o }), mesh = (geo, m, x, y, z, par) => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); par.add(q); return q; };
  if (set.turbines) {
    const white = M('#d9e0de', { roughness: 0.5 }), blade = new THREE.CylinderGeometry(0.25, 1.5, 34, 6).scale(1, 1, 0.25).translate(0, 18, 0), red = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color('#ff3b2a').multiplyScalar(5) });
    for (let i = 0; i < set.turbines; i++) { const q = spot(16, 24, 200); if (!q) continue; const o = new THREE.Group(); o.position.set(q[0], land(...q), q[1]); mesh(new THREE.CylinderGeometry(1.1, 2.4, 82, 12), white, 0, 33, 0, o); mesh(new THREE.BoxGeometry(3, 3, 8), white, 0, 75, 0, o); mesh(new THREE.SphereGeometry(0.6), red, 0, 77.4, 0, o); const h = new THREE.Group(); h.position.set(0, 75, 5); for (let b = 0; b < 3; b++) { const m = new THREE.Mesh(blade, white); m.rotation.z = b * Math.PI * 2 / 3; h.add(m); } o.add(h); o.rotation.y = 0.9 + r() * 0.3; const sp = 1.5 + r(), ph = r() * 6; anim.push((t) => { h.rotation.z = t * sp + ph; }); g.add(o); }
  }
  if (set.cave) cavern(track, g, r);
  // windsocks where the crosswind blows
  for (const z of track.zones) if (z.type === 'cross') for (let s = z.s0; s < z.s1; s += 38) {
    const f = frameMatrix(track, s, -z.dir * (track.hw + 1.4), 0), o = new THREE.Group(); mesh(new THREE.CylinderGeometry(0.09, 0.12, 7, 6), M('#e9e2d0'), 0, 3, 0, o);
    const cm = M('#fff', { side: THREE.DoubleSide }); cm.colorNode = mix(vec3(1, 0.32, 0.05), vec3(0.95, 0.92, 0.85), step(0.5, fract(uv().y.mul(2.5)))); cm.emissiveNode = vec3(0.12, 0.05, 0.01);
    const w = mesh(new THREE.CylinderGeometry(0.28, 0.75, 4.4, 10, 4, true).translate(0, -2.2, 0), cm, 0, 6.3, 0, o), ph = s; anim.push((t) => { w.rotation.z = z.dir * (1.35 + Math.sin(t * 7 + ph) * 0.12); }); o.applyMatrix4(f); g.add(o);
  }
  return { group: g, land, update: (t) => anim.forEach((f) => f(t)) };
}
