// The ground of every track: rubble plains that hug the road, ravines under gaps and open edges, a mountain over pipe and tunnel. Red Drop adds a dead city.
import * as THREE from 'three/webgpu';
import { Fn, vec2, vec3, float, mix, clamp, length, Discard, step, positionWorld, normalWorld, mx_noise_float, abs, fract, hash } from 'three/tsl';
import { smoothstep } from './tsl-util.js';
import { rng, frameMatrix } from './road.js';
import { TUBE_R } from './track.js';
import { copies } from './kit.js';

export const wave = (x, z) => Math.sin(x * 0.021 + 1.3) * Math.cos(z * 0.017) + 0.5 * Math.sin(x * 0.047 + z * 0.039) + 0.3 * Math.cos(z * 0.083 - x * 0.061);
export const crag = (x, z) => Math.abs(Math.sin(x * 0.11 + 2 * Math.sin(z * 0.05))) + Math.abs(Math.sin(z * 0.13 + 2 * Math.cos(x * 0.043))) - 1;
/** Ground height: just below the lowest road nearby, following the road's altitude further out. A generator, like everything that builds a track: see jobs.js */
export function* makeLand(track) {
  const open = [], pipe = [], hw = track.hw;
  for (let s = 0; s < track.length; s += 7) {
    if (track.zone('open', s)) yield;
    const f = track.frame(s), under = !!track.zone('tunnel', s), ravine = track.gaps.some((q) => s > q.s0 - 3 && s < q.s1 + 3) || (!track.tube && track.zone('open', s));
    const y = f.p[1] - 3 - hw * Math.sqrt(Math.max(0, 1 - f.u[1] * f.u[1])) - 11 * Math.max(0, 0.6 - f.u[1]) - (ravine ? 22 : 0); // lower where the road rolls over, falls away or has no rail
    (under || track.curl(s) > 0.97 ? pipe : open).push([f.p[0], f.p[2], y, under ? Math.max(2, f.p[1]) : f.p[1]]);
    // the leap: a canyon from the open edge down to the road below
    if (track.zone('open', s)) for (const sg of [-1, 1]) { let low = null, at = 0; for (let x = hw + 6; x < 190 && !low; x += 6) { const e = track.at(s, sg * x, 0).p.slice(); for (let j = 0; j < track.n; j += 3) { const q = track.pos[j]; if (q[1] < f.p[1] - 14 && Math.hypot(q[0] - e[0], q[2] - e[2]) < 9) { low = q[1]; at = x; break; } } } if (low !== null) for (let x = hw + 5; x <= at; x += 8) { const e = track.at(s, sg * x, 0).p; open.push([e[0], e[2], low - 4, low]); } }
  }
  const O = Float64Array.from(open.flat()), Q = Float64Array.from(pipe.flat()); // asked tens of thousands of times per track, so plain numbers in a row
  return (x, z) => {
    let cap = 1e9, wsum = 0, ysum = 0, near = 1e9, top = 0;
    for (let i = 0; i < O.length; i += 4) { const dx = O[i] - x, dz = O[i + 1] - z, d2 = dx * dx + dz * dz, d = Math.sqrt(d2) - hw - 13, lim = O[i + 2] + 1.5 * (d > 0 ? d : 0); if (lim < cap) cap = lim; const w = 1 / (d2 + 900); wsum += w; ysum += O[i + 3] * w; }
    for (let i = 0; i < Q.length; i += 4) { const dx = Q[i] - x, dz = Q[i + 1] - z, d2 = dx * dx + dz * dz, w = 1 / (d2 + 900); wsum += w; ysum += Q[i + 3] * w; if (d2 < near) { near = d2; top = Q[i + 3]; } }
    const n = wave(x, z), k = crag(x, z); let h = ysum / wsum - 8 + n * 4 + k * 1.6; const d = Math.sqrt(near);
    if (d < 150) h = Math.max(h, top + TUBE_R * 2 + 9 + n * 7 + k * 7 - Math.pow(Math.max(0, d - 16) / 15, 1.6) * 5); // mountain over the pipe
    return Math.min(h, cap - Math.max(0, k) * 0.8);
  };
}

const col = (h) => { const c = new THREE.Color(h); return vec3(c.r, c.g, c.b); };
/** dark ground with torn, lighter brush marks */
const dirt = (p, flat = 1, holes = [], hr = 0) => Fn(() => {
  for (const [ax, az, bx, bz, ay, by] of holes) { const dx = bx - ax, dz = bz - az, h = clamp(positionWorld.x.sub(ax).mul(dx).add(positionWorld.z.sub(az).mul(dz)).div(dx * dx + dz * dz), 0, 1); Discard(length(positionWorld.xz.sub(vec2(h.mul(dx).add(ax), h.mul(dz).add(az)))).lessThan(hr).and(positionWorld.y.lessThan(h.mul(by - ay).add(ay + 10.6)))); } // tunnel mouths
  const q = positionWorld, n = mx_noise_float(q.mul(0.035)), m = mx_noise_float(q.mul(vec3(0.16, 0.3, 0.09)).add(n.mul(2))), s = mx_noise_float(q.mul(vec3(0.5, 0.8, 0.22)).add(m)), up = smoothstep(0.55, 0.9, normalWorld.y);
  const c = mix(col(p.rock).mul(0.42), col(p.rock), smoothstep(-0.02, 0.06, m)); return mix(c, col(p.cap), step(0.24, s.add(m.mul(0.5))).mul(up).mul(flat)).mul(up.mul(0.4).add(0.6));
})();

/** Distance from the edge of the road */
export function clearance(track) { const P = Float64Array.from(track.pos.filter((_, i) => i % 2 === 0).flatMap((q) => [q[0], q[2]])); return (x, z) => { let m = 1e18; for (let i = 0; i < P.length; i += 2) { const dx = P[i] - x, dz = P[i + 1] - z, q = dx * dx + dz * dz; if (q < m) m = q; } return Math.sqrt(m) - track.hw; }; }

export function* buildWaste(track, p, land, holes = []) {
  const g = new THREE.Group(), r = rng(4711), d = new THREE.Object3D(), xs = track.pos.map((q) => q[0]), zs = track.pos.map((q) => q[2]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  const axis = (a, b, st) => { const o = []; for (let v = a - 90; v <= b + 90; v += st) o.push(v); for (let k = st, v = o[0]; v > a - 2600; k *= 1.35) o.unshift((v -= k)); for (let k = st, v = o[o.length - 1]; v < b + 2600; k *= 1.35) o.push((v += k)); return o; };
  const X = axis(x0, x1, 8), Z = axis(z0, z1, 8), P = [], I = []; for (const [i, z] of Z.entries()) { if (i % 3 === 0) yield; for (const x of X) P.push(x + Math.sin(z * 1.7 + x) * 1.6, land(x, z), z + Math.sin(x * 1.3 - z) * 1.6); }
  for (let j = 0; j < Z.length - 1; j++) for (let i = 0; i < X.length - 1; i++) { const a = j * X.length + i, b = a + 1, c = a + X.length, e = c + 1; (i + j) % 2 ? I.push(a, c, b, b, c, e) : I.push(a, e, b, a, c, e); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setIndex(I); yield; geo.computeVertexNormals(); yield;
  const earth = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, flatShading: true }); earth.colorNode = dirt(p, 1, holes, track.hw + 1.9); const gm = new THREE.Mesh(geo, earth); gm.userData.ink = 0.45; gm.frustumCulled = false; gm.receiveShadow = false; g.add(gm);

  // rubble along the road: slabs, blocks and the odd spike
  const clear = clearance(track);
  const stone = (seed, sharp) => { const q = new THREE.IcosahedronGeometry(1, 1), a = q.attributes.position, k = rng(seed), o = [k() * 9, k() * 9, k() * 9]; for (let i = 0; i < a.count; i++) { const [x, y, z] = [a.getX(i), a.getY(i), a.getZ(i)], n = 0.75 + 0.45 * Math.abs(Math.sin(x * 3.7 + o[0]) * Math.cos(y * 4.1 + o[1]) + 0.4 * Math.sin(z * 5.3 + o[2])); a.setXYZ(i, x * n * (sharp ? 1 - 0.8 * Math.max(0, y) : 1), y * n, z * n * (sharp ? 1 - 0.8 * Math.max(0, y) : 1)); } q.computeVertexNormals(); return q; };
  const rockM = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, flatShading: true }); rockM.colorNode = dirt(p, 0.7).mul(1.12);
  const lots = [[], [], []]; for (let i = 0; i < 2600; i++) { if (i % 300 === 0) yield; const s = r() * track.length; if (track.curl(s) > 0.9 || track.zone('tunnel', s)) continue; const f = track.frame(s), sg = r() > 0.5 ? 1 : -1, o = track.hw + 5 + r() * r() * 120, x = f.p[0] + f.r[0] * sg * o, z = f.p[2] + f.r[2] * sg * o, q = 0.7 + r() * r() * 4.6; if (clear(x, z) < q * 1.4 + 3.4) continue; const y = land(x, z); if (y > f.p[1] + 9) continue; lots[i % 3].push([x, y, z, q, s]); }
  // neighbours share a mesh: hidden groups are skipped
  lots.forEach((all, k) => { const shape = stone(31 + k * 7, k === 2); all.sort((a, b) => a[4] - b[4]); for (let from = 0; from < all.length; from += 90) { const l = all.slice(from, from + 90); g.add(copies(shape, rockM, l.map(([x, y, z, q]) => { d.position.set(x, y + q * 0.1, z); d.rotation.set(k === 2 ? (r() - 0.5) * 0.7 : r() * 3, r() * 6.3, k === 2 ? (r() - 0.5) * 0.7 : r() * 3); d.scale.set(q, q * (k === 2 ? 2.6 : 0.65 + r() * 0.5), q * (0.7 + r() * 0.7)); d.updateMatrix(); return d.matrix.clone(); }), { ink: 0.6 })); } });

  // collar of boulders around both mouths of the pipe
  if (track.tube) {
  const z = track.tube, big = []; for (const [s, sg] of [[z.s0 + 98, 1], [z.s1 - 98, -1]]) for (let i = 0; i < 26; i++) { const a = i / 26 * 6.283, R = TUBE_R + 6.5 + r() * 3 + (i % 2) * 5; if (Math.sin(a) * R + TUBE_R < -7) continue; big.push([s + sg * (1 + r() * 7 + (i % 2) * 5), Math.cos(a) * R, TUBE_R + Math.sin(a) * R, 5 + r() * 3.2]); }
  g.add(copies(stone(5, false), rockM, big.map(([s, x, y, q]) => { const f = track.frame(s), e = [0, 1, 2].map((k) => f.p[k] + f.r[k] * x + f.u[k] * y); d.position.set(...e); d.rotation.set(r() * 3, r() * 6, r() * 3); d.scale.set(q, q, q); d.updateMatrix(); return d.matrix.clone(); }), { ink: 0.7 }));
  }

  yield; if (p.ruin) yield* ruins(g, track, p, land, clear, r, [x0, x1, z0, z1]); return g;
}

/** Dead towers: no lights, broken crowns, a few leaning */
function* ruins(g, track, p, land, clear, r, [x0, x1, z0, z1]) {
  const d = new THREE.Object3D(), m = new THREE.MeshStandardNodeMaterial({ roughness: 0.95 }), c = col(p.ruin), q = positionWorld, a = mix(q.x, q.z, step(0.5, abs(normalWorld.x))), cx = a.div(4.2), cy = q.y.div(5.4), hole = step(abs(fract(cx).sub(0.5)), 0.27).mul(step(abs(fract(cy).sub(0.5)), 0.3)).mul(step(abs(normalWorld.y), 0.5)), gone = step(0.3, hash(cx.floor().mul(17).add(cy.floor().mul(131)).add(9000)));
  m.colorNode = mix(c.mul(mx_noise_float(q.mul(0.05)).mul(0.35).add(1)), c.mul(0.28), hole.mul(gone));
  const shape = (seed) => { const k = rng(seed), n = 5, b = new THREE.BoxGeometry(1, 1, 1, n, 1, n).translate(0, 0.5, 0), v = b.attributes.position, t = {}; for (let i = 0; i < v.count; i++) if (v.getY(i) > 0.9) { const id = Math.round(v.getX(i) * n) + ',' + Math.round(v.getZ(i) * n); v.setY(i, t[id] ??= 1 - k() * k() * 0.42); } const f = b.toNonIndexed(); f.computeVertexNormals(); return f; };
  const taken = [], lots = [[], [], [], []];
  for (let i = 0; i < 900 && taken.length < 230; i++) { if (i % 100 === 0) yield; const far = 620, x = x0 - far + r() * (x1 - x0 + 2 * far), z = z0 - far + r() * (z1 - z0 + 2 * far), w = 12 + r() * 20, e = clear(x, z); if (e < w + 34 || taken.some((t) => Math.hypot(t[0] - x, t[1] - z) < t[2] + w * 0.8)) continue; const y = land(x, z); taken.push([x, z, w]); lots[i % 4].push([x, y, z, w, 22 + r() * r() * 95 + Math.min(80, e * 0.17), r() < 0.14 ? (r() - 0.5) * 0.5 : (r() - 0.5) * 0.05]); }
  lots.forEach((l, k) => g.add(copies(shape(k * 13 + 3), m, l.map(([x, y, z, w, h, lean]) => { d.position.set(x, y - 6, z); d.rotation.set(lean, r() * 6.3, lean * 0.6); d.scale.set(w * 1.1, h, w * (0.6 + r() * 0.6)); d.updateMatrix(); return d.matrix.clone(); }), { ink: 0.5, cull: false })));
}
