// Çevre: adalar, deniz feneri, rüzgâr türbinleri, buzdağları, yelkenliler, martılar.
import * as THREE from 'three/webgpu';
import { Fn, vec3, vec4, float, mix, sin, cos, abs, positionLocal, positionWorld, normalWorld, normalView, mx_noise_float, uv, length, attribute, instanceIndex, step, fract, hash } from 'three/tsl';
import { smoothstep } from './tsl-util.js';
import { U, waveHeight } from './sky.js';
import { rng, frameMatrix } from './road.js';
import { loft, foil } from './crafts.js';

function rockGeo(seed, kind) {
  const g = new THREE.IcosahedronGeometry(1, 9), p = g.attributes.position, r = rng(seed), a = [r() * 9, r() * 9, r() * 9], v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const { x, y, z } = v;
    let d = 1 + 0.2 * Math.sin(x * 3.1 + a[0]) * Math.cos(z * 2.7 + a[1]) + 0.12 * Math.sin(x * 7 + y * 5 + a[2]) + 0.08 * Math.sin(z * 11 + a[0]) * Math.sin(y * 9 + a[1]);
    let h = y;
    if (kind === 'stack') { h = Math.sign(y) * Math.pow(Math.abs(y), 0.55); d *= 1 - 0.32 * Math.max(0, h) + 0.13 * Math.sin(h * 9 + a[1]); h = Math.round(h * 9) / 9 * 0.5 + h * 0.5; }
    else if (kind === 'ice') { h = y + 0.35 * Math.max(0, Math.sin(x * 2.3 + a[0])) * (y > 0 ? 1 : 0); d *= 1 + 0.14 * Math.sign(Math.sin(x * 4 + z * 3 + a[2])); }
    else { h = y > 0 ? y * 0.6 : y; d *= 1.05; }
    p.setXYZ(i, x * d, h, z * d);
  }
  g.computeVertexNormals(); return g;
}
/** Deniz altı: deniz tabanı, denizanaları, balinalar, plankton */
function abyss(track, g, anim, r) {
  const z = track.zones.find((q) => q.type === 'tunnel'), at = (k) => track.frame(z.s0 + (z.s1 - z.s0) * k), under = new THREE.Group(); g.add(under);
  const bed = new THREE.MeshBasicNodeMaterial({ fog: true }); bed.colorNode = Fn(() => { const n = mx_noise_float(positionWorld.xz.mul(0.03)), v = smoothstep(0.05, 0, abs(mx_noise_float(positionWorld.xz.mul(0.045).add(n)))); return mix(vec3(0.004, 0.03, 0.04), vec3(0.01, 0.07, 0.08), n.add(0.5)).add(vec3(0.05, 0.9, 0.65).mul(v).mul(0.5)); })();
  const bm = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2600).rotateX(-Math.PI / 2), bed); bm.position.set(-200, -58, -100); under.add(bm);
  const spire = new THREE.InstancedMesh(rockGeo(91, 'stack'), new THREE.MeshStandardNodeMaterial({ color: '#1d3a48', roughness: 0.9, flatShading: true, emissive: '#04181c' }), 46), d = new THREE.Object3D();
  for (let i = 0; i < 46; i++) { const f = at(0.1 + r() * 0.8), sg = i % 2 ? 1 : -1, o = track.hw + 22 + r() * 60, q = 6 + r() * 10; d.position.set(f.p[0] + f.r[0] * sg * o, -58, f.p[2] + f.r[2] * sg * o); let near = 1e9; for (let j = 0; j < track.n; j += 3) near = Math.min(near, Math.hypot(track.pos[j][0] - d.position.x, track.pos[j][2] - d.position.z)); d.rotation.y = r() * 6; d.scale.set(q, near < track.hw + 14 ? 0.01 : 16 + r() * 26, q); d.updateMatrix(); spire.setMatrixAt(i, d.matrix); } spire.frustumCulled = false; under.add(spire);
  // denizanaları
  const n = 150, bell = new THREE.InstancedBufferGeometry(), P = [], I = [], add = (a, b, c) => { P.push(a, b, c); return P.length / 3 - 1; };
  for (let i = 0; i <= 6; i++) for (let j = 0; j <= 14; j++) { const a = i / 6 * 1.75, b = j / 14 * 6.2832; add(Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)); if (i && j) { const k = i * 15 + j; I.push(k, k - 1, k - 15, k - 1, k - 16, k - 15); } }
  for (let t = 0; t < 7; t++) { const b = t / 7 * 6.28, x = Math.cos(b) * 0.55, y = Math.sin(b) * 0.55; for (let i = 0; i < 8; i++) { const k = add(x - 0.05, -0.1 - i * 0.42, y); add(x + 0.05, -0.1 - i * 0.42, y); if (i) I.push(k - 2, k - 1, k, k - 1, k + 1, k); } }
  bell.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); bell.setIndex(I); bell.instanceCount = n; const o = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { const f = at(0.14 + r() * 0.72), sg = r() > 0.5 ? 1 : -1, q = track.hw + 6 + r() * 34; o.set([f.p[0] + f.r[0] * sg * q, f.p[1] - 6 + r() * 26, f.p[2] + f.r[2] * sg * q, r() * 6.28], i * 4); } bell.setAttribute('jelly', new THREE.InstancedBufferAttribute(o, 4));
  const jm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), J = attribute('jelly', 'vec4'), pp = attribute('position', 'vec3'), ph = U.time.mul(1.6).add(J.w.mul(3));
  jm.positionNode = Fn(() => { const top = step(-0.18, pp.y), sq = sin(ph).mul(0.18).mul(float(1).sub(pp.y)), s = J.w.mul(0.32).add(0.9), sw = sin(pp.y.mul(1.6).add(ph)).mul(0.22).mul(float(1).sub(top)); return J.xyz.add(vec3(pp.x.mul(sq.add(1)).add(sw), pp.y.mul(top.mul(-0.25).add(1)), pp.z.mul(sq.add(1)).add(sw.mul(0.6))).mul(s)).add(vec3(0, sin(ph.mul(0.4)).mul(2), 0)); })();
  jm.colorNode = mix(mix(vec3(0.1, 1.1, 0.95), vec3(1.4, 0.3, 0.85), step(3.14, J.w)), vec3(1, 1, 1), 0.12).mul(sin(ph).mul(0.3).add(1)); jm.opacityNode = smoothstep(-3.2, 0.4, pp.y).mul(0.42).add(0.06);
  const jelly = new THREE.Mesh(bell, jm); jelly.frustumCulled = false; jelly.renderOrder = 2; under.add(jelly);
  // balinalar
  const wm = new THREE.MeshStandardNodeMaterial({ roughness: 0.6, side: THREE.DoubleSide }); wm.colorNode = mix(vec3(0.02, 0.09, 0.13), vec3(0.25, 0.42, 0.45), smoothstep(-0.3, -1.6, positionLocal.y)); wm.emissiveNode = Fn(() => { const c = fract(positionLocal.zy.mul(1.1)).sub(0.5), dots = smoothstep(0.2, 0.05, length(c)).mul(step(0.1, mx_noise_float(positionLocal.zy.mul(0.7)))); return vec3(0.1, 1.2, 1).mul(dots).mul(smoothstep(-1.4, 0.2, positionLocal.y)).add(vec3(0.004, 0.03, 0.04)); })();
  for (let i = 0; i < 4; i++) {
    const w = new THREE.Group(), f = at(0.24 + i * 0.17), sg = i % 2 ? 1 : -1; w.add(new THREE.Mesh(loft([[-9, 0, 0, 0.7, 0.5], [-7, 0, 0.1, 2, 1.7], [-3, 0, 0.2, 2.7, 2.5], [2, 0, 0.3, 2.1, 2], [7, 0, 0.5, 0.8, 0.8], [10, 0, 0.6, 0.25, 0.3]], { ring: 24 }), wm));
    const tail = new THREE.Group(); tail.position.z = 9.4; for (const q of [-1, 1]) { tail.add(new THREE.Mesh(foil([[0, 0.6, -0.4, 1.8, 0.2], [q * 1.8, 0.6, 0.5, 1.4, 0.14], [q * 3.4, 0.7, 1.8, 0.4, 0.05]]), wm)); w.add(new THREE.Mesh(foil([[q * 2.2, -0.9, -4, 2, 0.3], [q * 4.2, -1.8, -2.6, 1.6, 0.2], [q * 6, -2.4, -0.8, 0.5, 0.06]]), wm)); } w.add(tail);
    const R = 26 + i * 4, cx = f.p[0] + f.r[0] * sg * (R + track.hw + 13), cz = f.p[2] + f.r[2] * sg * (R + track.hw + 13), cy = f.p[1] + 7 + i * 1.5; w.traverse((q) => { q.frustumCulled = false; }); under.add(w); w.scale.setScalar(1.25);
    anim.push((t) => { const a = t * 0.16 * sg + i * 2; w.position.set(cx + Math.cos(a) * R, cy + Math.sin(t * 0.5 + i) * 2, cz + Math.sin(a) * R); w.rotation.set(Math.sin(t * 0.5 + i) * 0.08, -a + (sg > 0 ? Math.PI : 0), sg * 0.16); tail.rotation.x = Math.sin(t * 1.4 + i) * 0.3; });
  }
}

/** Red Drop: black towers standing in the sea, windows lit, beacons on top */
function skyline(g, spot, r, foams) {
  const list = []; for (let i = 0; i < 120; i++) { const w = 9 + r() * 15, q = spot(w, 9, 480); if (q) list.push([q[0], q[1], w, 40 + r() * r() * 190 + Math.min(70, q[2] * 0.25)]); }
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.7 }), box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), im = new THREE.InstancedMesh(box, m, list.length), top = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicNodeMaterial({ color: new THREE.Color('#ff3b22').multiplyScalar(3) }), list.length), d = new THREE.Object3D();
  const p = positionWorld, side = abs(normalWorld.y).lessThan(0.5), a = mix(p.x, p.z, step(0.5, abs(normalWorld.x))), cx = a.div(3.4), cy = p.y.div(4.6), id = cx.floor().mul(17).add(cy.floor().mul(131)).add(9000), lit = step(0.66, hash(id)), win = step(abs(fract(cx).sub(0.5)), 0.3).mul(step(abs(fract(cy).sub(0.5)), 0.26));
  m.colorNode = mix(vec3(0.035, 0.012, 0.03), vec3(0.09, 0.03, 0.055), step(0.9, fract(cy))); m.emissiveNode = side.select(mix(vec3(1.5, 0.62, 0.16), vec3(1.3, 0.12, 0.16), step(0.75, hash(id.add(77)))).mul(lit).mul(win), vec3(0));
  list.forEach(([x, z, w, h], i) => { d.rotation.set(0, 0, 0); d.position.set(x, -4, z); d.scale.set(w * 1.2, h, w * (0.8 + r() * 0.5)); d.updateMatrix(); im.setMatrixAt(i, d.matrix); d.position.y = h - 3; d.scale.set(1.2, 2.4, 1.2); d.updateMatrix(); top.setMatrixAt(i, d.matrix); foams.push([x, z, w * 1.3]); });
  im.frustumCulled = top.frustumCulled = false; im.userData.ink = 0.6; g.add(im, top);
}

export function buildWorld(track, p, id, quality) {
  const g = new THREE.Group(), r = rng(id.length * 7919 + id.charCodeAt(0) * 31), anim = [];
  const xs = track.pos.map((q) => q[0]), zs = track.pos.map((q) => q[2]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  const clear = (x, z) => { let d = 1e9; for (let i = 0; i < track.n; i += 2) d = Math.min(d, Math.hypot(xs[i] - x, zs[i] - z)); return d - track.hw; };
  const taken = [], spot = (rad, near, far) => { for (let k = 0; k < 60; k++) { const x = x0 - far + r() * (x1 - x0 + 2 * far), z = z0 - far + r() * (z1 - z0 + 2 * far), d = clear(x, z); if (d > rad + near && taken.every((t) => Math.hypot(t[0] - x, t[1] - z) > t[2] + rad)) { taken.push([x, z, rad]); return [x, z, d]; } } return null; };
  const ice = id === 'kutup';

  const mat = new THREE.MeshStandardNodeMaterial({ roughness: ice ? 0.35 : 0.95, flatShading: true }), rk = new THREE.Color(p.rock), cp = new THREE.Color(p.cap);
  mat.colorNode = Fn(() => {
    const n = mx_noise_float(positionWorld.mul(0.08)), strata = sin(positionWorld.y.mul(0.55).add(n.mul(3))).mul(0.12).add(0.95);
    const base = vec3(rk.r, rk.g, rk.b).mul(strata).mul(n.mul(0.25).add(1));
    const wetline = smoothstep(5, 1, positionWorld.y.add(n.mul(2)));
    const c = mix(base, vec3(cp.r, cp.g, cp.b).mul(n.mul(0.3).add(1)), smoothstep(0.55, 0.8, normalWorld.y).mul(smoothstep(5, 11, positionWorld.y)));
    return ice ? mix(c, vec3(0.05, 0.42, 0.62), wetline.mul(0.8)) : mix(c, base.mul(0.35), wetline);
  })();
  const foam = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  foam.colorNode = U.horizon.mul(0.35).add(0.55);
  foam.opacityNode = Fn(() => { const q = length(uv().sub(0.5)).mul(2), n = mx_noise_float(vec3(positionWorld.xz.mul(0.16), U.time.mul(0.4))); return smoothstep(1, 0.55, q.add(n.mul(0.35))).mul(smoothstep(-0.35, 0.25, n.add(sin(q.mul(22).sub(U.time.mul(1.6))).mul(0.3)))).mul(0.75); })();
  const kinds = ice ? ['ice', 'ice', 'ice'] : id === 'kizil' ? ['stack'] : id === 'burun' ? ['stack', 'stack', 'isle'] : ['isle', 'stack', 'isle'];
  const d = new THREE.Object3D(), foams = [];
  kinds.forEach((k, ki) => {
    const list = []; for (let i = 0; i < 26; i++) { const big = r(), rad = 8 + big * big * 46, q = spot(rad, 6, 420); if (q) list.push([...q, rad]); }
    const im = new THREE.InstancedMesh(rockGeo(id.length * 100 + ki * 17 + 3, k), mat, list.length);
    list.forEach(([x, z, , rad], i) => { const h = k === 'stack' ? rad * (1 + r() * 1.3) : k === 'ice' ? rad * (0.6 + r() * 0.9) : rad * (0.45 + r() * 0.45); d.position.set(x, -h * 0.12, z); d.rotation.set(0, r() * 6.28, 0); d.scale.set(rad * 0.8, h, rad * (0.65 + r() * 0.3)); d.updateMatrix(); im.setMatrixAt(i, d.matrix); foams.push([x, z, rad * 1.5]); });
    im.castShadow = im.receiveShadow = false; im.frustumCulled = false; g.add(im);
  });
  // yolun içinden geçtiği doğal kemerler
  const arches = { kizil: [], fener: [0.3, 0.6], burun: [0.045, 0.79], kutup: [0.25, 0.46, 0.83], derin: [0.72] }[id];
  arches.forEach((at, ai) => {
    const R = track.hw + 13, t = new THREE.TorusGeometry(R, 7.5, 14, 40, Math.PI * 1.36).rotateZ(-Math.PI * 0.18).toNonIndexed(), q = t.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < q.count; i++) { v.fromBufferAttribute(q, i); const n = 1 + 0.1 * Math.sin(v.x * 0.55 + ai) * Math.cos(v.y * 0.42) + 0.06 * Math.sin(v.z * 0.9 + v.y * 0.7); const m = Math.hypot(v.x, v.y), out = Math.max(0, m - R); q.setXYZ(i, v.x * (1 + out / m * 0.35 * n), v.y * (1 + out / m * 0.5 * n), v.z * n * (1.15 + 0.35 * Math.max(0, -v.y / R))); }
    t.computeVertexNormals(); const m = new THREE.Mesh(t, mat), f = track.frame(at * track.length); m.rotation.y = Math.atan2(f.t[0], f.t[2]);
    m.position.set(f.p[0], f.p[1] * 0.62 + 2, f.p[2]); m.scale.y = 1.15; m.castShadow = true; g.add(m);
    for (const sg of [-1, 1]) foams.push([f.p[0] + f.r[0] * sg * R * 0.92, f.p[2] + f.r[2] * sg * R * 0.92, 20]);
  });
  { const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), foam, foams.length); foams.forEach(([x, z, q], i) => { d.position.set(x, 0.55 + p.wave * 0.5, z); d.rotation.set(0, 0, 0); d.scale.set(q, 1, q); d.updateMatrix(); im.setMatrixAt(i, d.matrix); }); im.frustumCulled = false; im.renderOrder = 2; g.add(im); }

  const M = (c, o = {}) => new THREE.MeshStandardNodeMaterial({ color: c, roughness: 0.7, ...o });
  const mesh = (geo, m, x, y, z, par) => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); par.add(q); return q; };
  const island = (rad) => { const q = spot(rad, 14, 90) || spot(rad, 14, 400); if (!q) return null; const o = new THREE.Group(); o.position.set(q[0], 0, q[1]); const b = mesh(rockGeo(rad * 13, ice ? 'ice' : 'isle'), mat, 0, -1, 0, o); b.scale.set(rad, rad * 0.32, rad); g.add(o); return o; };

  if (id === 'kizil') skyline(g, spot, r, foams);
  if (id !== 'kutup' && id !== 'kizil') { // deniz feneri
    const o = island(30); if (o) {
      const H = 46, stripes = M('#fff'); stripes.colorNode = mix(vec3(0.95, 0.92, 0.85), vec3(0.02, 0.09, 0.4), step(0.5, fract(uv().y.mul(3)))); mesh(new THREE.CylinderGeometry(3.4, 5.6, H, 20), stripes, 0, 5 + H / 2, 0, o);
      mesh(new THREE.CylinderGeometry(4.8, 4.4, 1, 20), M('#1c2530'), 0, H + 5, 0, o); mesh(new THREE.CylinderGeometry(2.4, 2.4, 4.4, 12), new THREE.MeshBasicNodeMaterial({ color: new THREE.Color('#ffdf9a').multiplyScalar(p.lamp * 2) }), 0, H + 7.6, 0, o); mesh(new THREE.ConeGeometry(3.8, 3.6, 16), M('#d7263d'), 0, H + 11.6, 0, o);
      const bm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }); bm.colorNode = vec3(1, 0.86, 0.55); bm.opacityNode = uv().y.pow(2.2).mul(p.lamp > 2 ? 0.2 : 0.06).mul(smoothstep(0.05, 0.9, abs(normalView.z)));
      const beam = new THREE.Group(); for (const a of [0, Math.PI]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 24, 330, 20, 1, true).rotateZ(Math.PI / 2).translate(165, 0, 0), bm); c.rotation.y = a; beam.add(c); } beam.position.y = H + 7.6; beam.rotation.z = -0.03; o.add(beam); anim.push((t) => { beam.rotation.y = t * 0.7; });
      for (let i = 0; i < 5; i++) { const a = r() * 6, q = 10 + r() * 8; const h = mesh(new THREE.BoxGeometry(5, 4, 4), M('#f3ead7'), Math.cos(a) * q, 10, Math.sin(a) * q, o); h.rotation.y = r() * 3; const c = mesh(new THREE.ConeGeometry(4, 2.6, 4), M('#c9563b'), 0, 3.2, 0, h); c.rotation.y = Math.PI / 4; }
    }
  }
  if (id === 'burun') { // rüzgâr türbinleri
    const white = M('#d9e0de', { roughness: 0.5 }), blade = new THREE.CylinderGeometry(0.25, 1.5, 34, 6).scale(1, 1, 0.25).translate(0, 18, 0), red = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color('#ff3b2a').multiplyScalar(5) });
    for (let i = 0; i < 13; i++) { const q = spot(16, 24, 200); if (!q) continue; const o = new THREE.Group(); o.position.set(q[0], 0, q[1]); mesh(new THREE.CylinderGeometry(1.1, 2.4, 76, 12), white, 0, 36, 0, o); mesh(new THREE.BoxGeometry(3, 3, 8), white, 0, 75, 0, o); mesh(new THREE.SphereGeometry(0.6), red, 0, 77.4, 0, o); const h = new THREE.Group(); h.position.set(0, 75, 5); for (let b = 0; b < 3; b++) { const m = new THREE.Mesh(blade, white); m.rotation.z = b * Math.PI * 2 / 3; h.add(m); } o.add(h); o.rotation.y = 0.9 + r() * 0.3; const sp = 1.5 + r(), ph = r() * 6; anim.push((t) => { h.rotation.z = t * sp + ph; }); g.add(o); foams.push([q[0], q[1], 6]); }
  }
  if (id !== 'burun' && id !== 'kizil') { // yelkenliler / balıkçı tekneleri
    const hull = new THREE.CylinderGeometry(1.8, 1, 11, 8, 1).rotateX(Math.PI / 2).scale(1, 0.75, 1), tri = (a, b, c) => { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c], 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2)); q.computeVertexNormals(); return q; };
    const cols = ice ? ['#e8743b', '#d7263d'] : ['#fbf8ef', '#ffc917', '#d7263d', '#fbf8ef', '#1546a0'];
    for (let i = 0; i < 16; i++) { const q = spot(8, 10, 160); if (!q) continue; const o = new THREE.Group(), c = M(cols[i % cols.length], { side: THREE.DoubleSide, roughness: 0.9 }); mesh(hull, M(i % 2 ? '#5a3a28' : '#f3ead7'), 0, 0.6, 0, o); mesh(new THREE.CylinderGeometry(0.1, 0.14, 15, 5), M('#5a3a28'), 0, 8, 0, o); mesh(tri([0, 2.2, 0.3], [0.7, 2.4, 6], [0, 15, 0.3]), c, 0, 0, 0, o); mesh(tri([0, 2, -0.4], [0.5, 2, -5.4], [0, 13, -0.4]), c, 0, 0, 0, o); o.scale.setScalar(1.5); o.position.set(q[0], 0, q[1]); const a = r() * 6; anim.push((t) => { o.position.y = waveHeight(q[0], q[1], t); o.rotation.set(Math.sin(t * 0.9 + a) * 0.06, a, Math.sin(t * 0.7 + a * 2) * 0.1 + 0.08); }); g.add(o); }
  }
  if (id !== 'kutup' && id !== 'derin') { // martılar: kanat çırpan üçgen çiftleri, konum gölgelendiricide
    const n = 60, geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.5, 1.7, 0, 0.1, 0, 0, 0.6, 0, 0, -0.5, 0, 0, 0.6, -1.7, 0, 0.1], 3)); const o = new Float32Array(n * 4), xz = []; for (let i = 0; i < n; i++) { if (i % 10 === 0) xz.push([x0 + r() * (x1 - x0), z0 + r() * (z1 - z0)]); const c = xz[xz.length - 1]; o.set([c[0] + r() * 30, 34 + r() * 26, c[1] + r() * 30, r() * 6.28], i * 4); }
    geo.setAttribute('gull', new THREE.InstancedBufferAttribute(o, 4)); geo.instanceCount = n; const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, color: id === 'burun' ? '#9fb0b4' : '#ffffff' });
    m.positionNode = Fn(() => { const q = attribute('position', 'vec3'), a = attribute('gull', 'vec4'), t = U.time.mul(0.35).add(a.w.mul(0.3)), f = sin(U.time.mul(7).add(a.w.mul(9))).mul(0.5).add(0.15), lp = vec3(q.x, abs(q.x).mul(f), q.z).mul(1.5), c = cos(t), s = sin(t), R = float(38).add(a.w.mul(4)); return a.xyz.add(vec3(c.mul(R), 0, s.mul(R))).add(vec3(lp.x.mul(c).sub(lp.z.mul(s.negate())), lp.y, lp.x.mul(s).add(lp.z.mul(c).negate()))); })();
    const b = new THREE.Mesh(geo, m); b.frustumCulled = false; g.add(b);
  }
  if (id === 'derin') abyss(track, g, anim, r);
  // rüzgâr tulumları: yan rüzgâr bölümlerinde
  for (const z of track.zones) if (z.type === 'cross') for (let s = z.s0; s < z.s1; s += 38) {
    const f = frameMatrix(track, s, -z.dir * (track.hw + 1.4), 0), o = new THREE.Group(); mesh(new THREE.CylinderGeometry(0.09, 0.12, 7, 6), M('#e9e2d0'), 0, 3, 0, o);
    const cm = M('#fff', { side: THREE.DoubleSide }); cm.colorNode = mix(vec3(1, 0.32, 0.05), vec3(0.95, 0.92, 0.85), step(0.5, fract(uv().y.mul(2.5)))); cm.emissiveNode = vec3(0.12, 0.05, 0.01);
    const w = mesh(new THREE.CylinderGeometry(0.28, 0.75, 4.4, 10, 4, true).translate(0, -2.2, 0), cm, 0, 6.3, 0, o); const ph = s; anim.push((t) => { w.rotation.z = z.dir * (1.35 + Math.sin(t * 7 + ph) * 0.12); }); o.applyMatrix4(f); g.add(o);
  }
  return { group: g, update: (t) => anim.forEach((f) => f(t)) };
}
