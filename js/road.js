// Pist geometrisi: güverte, korkuluk, şeritler, ayaklar, lambalar, viraj levhaları, start takı.
import * as THREE from 'three/webgpu';
import { positionLocal, Fn, vec3, vec4, float, uv, mix, sin, fract, abs, max, step, positionWorld, cameraPosition, length, mx_noise_float, normalWorld, attribute, hash, floor, texture, vec2 } from 'three/tsl';
import { smoothstep } from './tsl-util.js';
import { drawFlag, plain } from './flags.js';
import { U, PALETTES } from './sky.js';
import { TITLE } from './config.js';
import { TUBE_R } from './track.js';
export { extrude };

const V = (a) => new THREE.Vector3(...a);
export function toWorld(track, s, x, y, out = new THREE.Vector3()) {
  const f = track.at(s, x, y, toWorld.f); return out.set(...f.p);
}
toWorld.f = { p: [0, 0, 0], t: [0, 0, 0], r: [0, 0, 0], u: [0, 0, 0] };
export function frameMatrix(track, s, x, y, out = new THREE.Matrix4()) {
  const f = track.at(s, x, y), p = V(f.p);
  const u = V(f.u).normalize(), z = V(f.t).negate().normalize(), r = u.clone().cross(z).normalize(); z.crossVectors(r, u);
  return out.makeBasis(r, u, z).setPosition(p);
}

/** Yol çerçevesinde verilen kesiti [x,y] pist boyunca uzatır. ranges: [[s0,s1],...] */
function extrude(track, profile, ranges, { step: st = 2.5, vScale = 1 / 32, ramp = true, close = false } = {}) {
  const pos = [], nor = [], uvs = [], idx = [], P = close ? [...profile, profile[0]] : profile;
  const segs = P.slice(1).map((b, i) => { const a = P[i], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return { a, b, n: [-dy / l, dx / l], u0: 0, u1: 0 }; });
  const hw = track.hw, tmp = { p: [0, 0, 0], t: [0, 0, 0], r: [0, 0, 0], u: [0, 0, 0] };
  let tot = 0; for (const q of segs) { q.u0 = tot; tot += Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1]); q.u1 = tot; }
  for (const [s0, s1] of ranges) {
    const n = Math.max(1, Math.round((s1 - s0) / st)), rows = [];
    for (let i = 0; i <= n; i++) {
      const s = s0 + (s1 - s0) * i / n, f = track.frame(s), sf = ramp ? track.surface(Math.min(s, s1 - 0.01)) : null, lift = sf ? sf.y : 0;
      const curl = track.curl(s) > 0, lim = curl ? track.lim(s) : hw; // the profile bends with the road where it rolls up into the pipe
      rows.push(pos.length / 3);
      for (const q of segs) for (const [pt, uu] of [[q.a, q.u0], [q.b, q.u1]]) {
        const y = pt[1] + lift;
        if (curl) { const ax = Math.abs(pt[0]), c = track.at(s, ax <= hw ? pt[0] * lim / hw : Math.sign(pt[0]) * (lim + ax - hw), y, tmp); pos.push(...c.p); for (let k = 0; k < 3; k++) nor.push(c.r[k] * q.n[0] + c.u[k] * q.n[1]); uvs.push(uu / tot, s * vScale); continue; }
        for (let k = 0; k < 3; k++) pos.push(f.p[k] + f.r[k] * pt[0] + f.u[k] * y);
        for (let k = 0; k < 3; k++) nor.push(f.r[k] * q.n[0] + f.u[k] * q.n[1]);
        uvs.push(uu / tot, s * vScale);
      }
    }
    for (let i = 0; i < n; i++) for (let q = 0; q < segs.length; q++) { const a = rows[i] + q * 2, b = a + 1, c = rows[i + 1] + q * 2, d = c + 1; idx.push(a, b, c, b, d, c); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setIndex(idx);
  return g;
}
function cut(L, holes) { // [0,L] eksi boşluklar
  let r = [[0, L]];
  for (const [a, b] of holes) r = r.flatMap(([s, e]) => (b <= s || a >= e ? [[s, e]] : [[s, a], [b, e]].filter(([p, q]) => q - p > 0.5)));
  return r;
}
const canvasTex = (w, h, draw, srgb = true) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
};
function rng(seed) { return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }

function deckTextures(p) {
  const W = 1024, H = 1024;
  const col = canvasTex(W, H, (c) => {
    const r = rng(77); c.fillStyle = p.deck; c.fillRect(0, 0, W, H);
    if (p.planks) { // ahşap iskele: enine tahtalar
      const n = 32, h = H / n; for (let y = 0; y < n; y++) { const off = r() * 300; for (let x = -1; x < 4; x++) { const x0 = x * 330 + off, k = r(); c.fillStyle = k > 0.62 ? p.deck2 : p.deck; c.globalAlpha = 0.35 + r() * 0.65; c.fillRect(x0, y * h, 330, h); c.globalAlpha = 0.13; for (let g = 0; g < 5; g++) { c.fillStyle = r() > 0.5 ? '#3a1f0c' : '#ffdca8'; c.fillRect(x0 + r() * 200, y * h + r() * h, 60 + r() * 200, 1.5); } c.globalAlpha = 0.9; c.fillStyle = p.seam; c.fillRect(x0, y * h, 3, h); c.fillRect(x0 + 9, y * h + h * 0.3, 4, 4); c.fillRect(x0 + 9, y * h + h * 0.7, 4, 4); } c.globalAlpha = 0.95; c.fillStyle = p.seam; c.fillRect(0, y * h, W, 3); }
    }
    const cw = W / 8, rh = H / 8;
    if (!p.planks) {
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { c.globalAlpha = r() * 0.55; c.fillStyle = r() > 0.5 ? p.deck2 : p.deck; c.fillRect(x * cw, y * rh, cw, rh); }
    c.globalAlpha = 0.1; for (let i = 0; i < 260; i++) { c.fillStyle = r() > 0.5 ? '#000' : '#fff'; c.fillRect(r() * W, r() * H, 1 + r() * 3, 40 + r() * 220); }
    c.globalAlpha = 0.75; c.strokeStyle = p.seam; c.lineWidth = 3; c.beginPath();
    for (let x = 1; x < 8; x++) { c.moveTo(x * cw, 0); c.lineTo(x * cw, H); } for (let y = 0; y < 8; y++) { c.moveTo(0, y * rh + 2); c.lineTo(W, y * rh + 2); } c.stroke();
    }
    c.globalAlpha = 1; c.fillStyle = p.mark; // kenar bandı + orta kesik çizgi
    c.fillRect(46, 0, 14, H); c.fillRect(W - 60, 0, 14, H);
    for (let i = 0; i < 2; i++) { const y = i * H / 2 + 40; c.beginPath(); c.moveTo(W / 2, y); c.lineTo(W / 2 + 13, y + 34); c.lineTo(W / 2 + 13, y + 200); c.lineTo(W / 2 - 13, y + 200); c.lineTo(W / 2 - 13, y + 34); c.fill(); }
    for (let i = 0; i < 8; i++) { c.fillStyle = p.kerb[i % 2]; c.fillRect(0, i * H / 8, 40, H / 8); c.fillRect(W - 40, i * H / 8, 40, H / 8); }
  });
  return { col };
}

const DRUM = 0.82;
const rgb = (h) => { const c = new THREE.Color(h); return vec3(c.r, c.g, c.b); };
/** Weathered concrete: hard-edged stains, hairline cracks, streaks along the driving direction. No lane marks. */
function concrete(p, o = {}) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: p.rough, metalness: 0, ...o }); m.colorNode = stained(p); return m;
}
const stained = (p) => Fn(() => {
  const q = positionWorld, n = mx_noise_float(q.mul(0.07)), b = mx_noise_float(q.mul(0.19).add(n.mul(1.6))), f = mx_noise_float(q.mul(0.8)), st = mx_noise_float(vec2(uv().x.mul(90), uv().y.mul(1.6)));
  const c = mix(rgb(p.deck), rgb(p.deck2), smoothstep(0.1, 0.15, b.add(f.mul(0.12))).mul(0.62)).toVar(); c.assign(mix(c, rgb(p.deck2), smoothstep(0.24, 0.28, n.add(f.mul(0.1))).mul(0.5)));
  c.mulAssign(st.mul(0.09).add(1)); const cr = smoothstep(0.014, 0.005, abs(mx_noise_float(q.mul(0.21).add(f.mul(0.35)).add(20)))).mul(step(0.2, mx_noise_float(q.mul(0.06).add(7)))); return mix(c, rgb(p.seam), cr.mul(0.6));
})();
/** Yellow oil drums shoulder to shoulder along both edges, in chunks so the ones out of view are skipped */
function drums(track, p, ranges) {
  const g = new THREE.Group(), geo = new THREE.CylinderGeometry(DRUM, DRUM, 1.05, 14, 1).translate(0, 0.52, 0), m = new THREE.MeshStandardNodeMaterial({ roughness: 0.55, metalness: 0.05 }), M = new THREE.Matrix4(), T = new THREE.Matrix4(), list = [[], []], r = rng(9), l = length(positionLocal.xz), y = positionLocal.y;
  const lid = step(1.04, y), hoop = step(abs(y.sub(0.36)), 0.045).add(step(abs(y.sub(0.7)), 0.045)), ring = step(abs(l.sub(DRUM * 0.86)), 0.035); m.colorNode = mix(mix(rgb(p.kerb[1]), rgb(p.kerb[0]), smoothstep(0.1, 0.95, y).mul(0.7)).mul(hoop.mul(-0.45).add(1)), rgb(p.kerb[0]).mul(ring.mul(-0.5).add(1)), lid);
  for (const [a, b] of ranges) { const n = Math.floor((b - a) / (DRUM * 2.03)); for (let i = 0; i < n; i++) { const s = a + (i + 0.5) * (b - a) / n, lim = track.lim(s); for (const k of [0, 1]) { frameMatrix(track, s, (k ? 1 : -1) * (lim + DRUM), -0.02, M); list[k].push(M.clone().multiply(T.makeRotationY(r() * 6)).multiply(T.makeRotationX((r() - 0.5) * 0.05))); } } }
  for (const side of list) for (let i = 0; i < side.length; i += 110) { const c = side.slice(i, i + 110), im = new THREE.InstancedMesh(geo, m, c.length); c.forEach((q, j) => im.setMatrixAt(j, q)); im.computeBoundingSphere(); im.userData = { cull: true, ink: 0.7 }; g.add(im); }
  return g;
}
/** Start: a bare steel gallows with a hanging signal box */
function signal(track) {
  const g = new THREE.Group(), hw = track.hw + 3.4, steel = new THREE.MeshStandardNodeMaterial({ color: '#4a464e', roughness: 0.7, metalness: 0.3 }), box = new THREE.MeshStandardNodeMaterial({ color: '#8b8d90', roughness: 0.6 }), dark = new THREE.MeshStandardNodeMaterial({ color: '#1a171d', roughness: 0.6 }), add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
  for (const s of [-1, 1]) { for (const [a, b] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) add(new THREE.BoxGeometry(0.2, 19, 0.2), steel, s * hw + a, 7, b); for (let i = 0; i < 7; i++) add(new THREE.BoxGeometry(0.12, 2.6, 0.12), steel, s * hw, 1.5 + i * 2.2, 0.7).rotation.z = (i % 2 ? 1 : -1) * 0.62; }
  for (const [y, z] of [[15.9, -0.7], [15.9, 0.7], [14.5, 0]]) add(new THREE.BoxGeometry(hw * 2 + 2, 0.24, 0.24), steel, 0, y, z); for (let i = 0; i < 18; i++) add(new THREE.BoxGeometry(0.12, 1.9, 0.12), steel, -hw + (i + 0.5) * hw / 9, 15.2, 0.35).rotation.z = (i % 2 ? 1 : -1) * 0.7;
  for (const x of [-0.5, 0.5]) add(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 6), dark, x, 13.6, 0); add(new THREE.BoxGeometry(2, 6.2, 0.9), box, 0, 9.6, 0); add(new THREE.BoxGeometry(1.6, 5.8, 1), dark, 0, 9.6, 0);
  [['#ff2a2a', 3], ['#ffb21c', 2.4], ['#ffb21c', 2.4], ['#38ff7a', 2]].forEach(([c, k], i) => { for (const z of [-1, 1]) { const on = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(c).multiplyScalar(k * (i ? 0.45 : 1)) }), o = add(new THREE.CylinderGeometry(0.52, 0.52, 0.12, 20).rotateX(Math.PI / 2), on, 0, 11.75 - i * 1.42, z * 0.54); o.castShadow = false; } });
  g.applyMatrix4(frameMatrix(track, 4, 0, 0)); return g;
}

export function buildRoad(track, p) {
  const g = new THREE.Group(), L = track.length, hw = track.hw, wet = p.weather === 'rain';
  const gaps = track.gaps.map((q) => [q.s0, q.s1]), opens = track.zones.filter((z) => z.type === 'open').map((z) => [z.s0, z.s1]);
  const tz = track.tube, solid = cut(L, tz ? [...gaps, [tz.s0, tz.s1]] : gaps), railed = cut(L, tz ? [...gaps, ...opens, [tz.s0 + 84, tz.s1 - 84]] : [...gaps, ...opens]), bare = opens.flatMap(([a, b]) => cut(L, gaps).map(([s, e]) => [Math.max(s, a), Math.min(e, b)])).filter(([a, b]) => b - a > 1);
  const add = (geo, mat, o = {}) => { const m = new THREE.Mesh(geo, mat); Object.assign(m, { receiveShadow: true }, o); g.add(m); return m; };

  // güverte
  const deck = p.land ? concrete(p) : new THREE.MeshStandardNodeMaterial({ map: deckTextures(p).col, roughness: p.rough, metalness: 0.05 });
  if (wet || p.rough < 0.3) deck.roughnessNode = Fn(() => { const n = mx_noise_float(positionWorld.xz.mul(0.16)).mul(0.5).add(0.5); return mix(float(p.rough * 0.35), float(p.rough * 1.9), smoothstep(0.35, 0.6, n)); })();
  const top = []; for (let i = 0; i <= 8; i++) top.push([-hw + 2 * hw * i / 8, 0]);
  add(extrude(track, top, solid), deck).userData.ink = 0.42;
  const hull = new THREE.MeshStandardNodeMaterial({ color: p.seam, roughness: 0.7, metalness: 0.2, side: THREE.DoubleSide });
  const hx = p.land ? hw + DRUM * 2 : hw; // the drums stand on a shoulder outside the driving line
  add(extrude(track, [[hx, 0], [hx + 0.75, -0.55], [hw * 0.5, -2.3], [-hw * 0.5, -2.3], [-hx - 0.75, -0.55], [-hx, 0]], solid), hull);
  if (p.land) for (const sg of [-1, 1]) add(extrude(track, sg > 0 ? [[hw, 0], [hx, 0]] : [[-hx, 0], [-hw, 0]], solid), deck).userData.ink = 0.42;
  // uç kapakları (boşluk ağızları)
  const lip = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(p.glow).multiplyScalar(2.4) });
  for (const [a, b] of gaps) for (const [s, y] of [[a - 0.2, track.surface(a - 0.05)?.y || 0], [b + 0.2, 0]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 + 1.4, 0.32, 0.4), lip); m.applyMatrix4(frameMatrix(track, s, 0, y - 0.1)); g.add(m); }

  // korkuluk: şamandıra renkleri + ışıklı üst boru
  const railMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.45, side: THREE.DoubleSide }), k0 = new THREE.Color(p.kerb[0]), k1 = new THREE.Color(p.kerb[1]);
  railMat.colorNode = mix(vec3(k0.r, k0.g, k0.b), vec3(k1.r, k1.g, k1.b), step(0.5, fract(uv().y)));
  const tube = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(p.glow).multiplyScalar(p.glowI) });
  if (p.land) g.add(drums(track, p, railed));
  for (const sg of [-1, 1]) {
    const prof = [[hw, 0], [hw + 0.08, 0.75], [hw + 0.55, 0.75], [hw + 0.75, -0.55]].map(([x, y]) => [x * sg, y]), t = [[hw + 0.1, 0.75], [hw + 0.12, 0.98], [hw + 0.48, 0.98], [hw + 0.52, 0.75]].map(([x, y]) => [x * sg, y]);
    if (sg > 0) { prof.reverse(); t.reverse(); }
    if (!p.land) { add(extrude(track, prof, railed, { vScale: 1 / 8 }), railMat); const tm = add(extrude(track, t, railed), tube, { receiveShadow: false }); tm.material.side = THREE.DoubleSide; }
    if (bare.length) add(extrude(track, [[hw * sg - 0.5, 0.05], [hw * sg + 0.5, 0.05]], bare, { vScale: 1 / 4 }), warnMat());
  }

  // şeritler
  for (const f of track.features) {
    if (f.type === 'gust') add(extrude(track, [[f.x - 3, 0.06], [f.x + 3, 0.06]], [[f.s0, f.s1]], { vScale: 1 }), gustMat());
    if (f.type === 'dock') add(extrude(track, [[f.x - 3, 0.06], [f.x + 3, 0.06]], [[f.s0, f.s1]], { vScale: 1 }), dockMat());
    if (f.type === 'ice') add(extrude(track, [[-hw, 0.05], [0, 0.05], [hw, 0.05]], [[f.s0, f.s1]], { vScale: 1 }), iceMat());
  }
  // start çizgisi
  const chk = canvasTex(256, 64, (c) => { for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { c.fillStyle = (i + j) % 2 ? '#14181f' : '#fbf8ef'; c.fillRect(i * 16, j * 16, 16, 16); } });
  add(extrude(track, [[-hw, 0.05], [hw, 0.05]], [[1, 7]], { vScale: 1 / 6 }), new THREE.MeshStandardNodeMaterial({ map: chk, roughness: 0.6 }));

  const tun = track.zones.find((z) => z.type === 'tunnel'); if (tun) { const tg = tunnel(track, p, tun); g.userData.leaks = tg.userData.leaks; g.add(tg); }
  if (tz) g.add(pipe(track, p));
  const roofed = tun || tz; g.add(pylons(track, p), boards(track, p), p.land ? signal(track) : gantry(track, p)); if (!p.land) g.add(lamps(track, p, roofed ? cut(L, [...gaps, ...opens, [roofed.s0, roofed.s1]]) : railed));
  g.traverse((m) => { if (m.isMesh) m.frustumCulled = m.isInstancedMesh ? !!m.userData.cull : m.frustumCulled; });
  return g;
}

const flat = (m) => Object.assign(m, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
const warnMat = () => { const m = flat(new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })); m.colorNode = mix(vec3(1.6, 0.25, 0.1), vec3(0.95, 0.9, 0.8), step(0.5, fract(uv().y))); return m; };
const gustMat = () => {
  const m = flat(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }));
  const u = uv().x.sub(0.5).abs(), v = uv().y, w = fract(v.mul(0.16).add(u.mul(0.9)).sub(U.time.mul(2.4)));
  const a = smoothstep(0, 0.12, w).mul(smoothstep(0.55, 0.42, w)), edge = smoothstep(0.45, 0.48, u);
  m.colorNode = mix(vec3(0.05, 0.7, 0.75), vec3(0.9, 2.6, 2.4), a).add(vec3(0.4, 2, 2).mul(edge)); m.opacityNode = max(a.mul(0.95), max(edge, 0.4)); return m;
};
const dockMat = () => {
  const m = flat(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false })), u = uv().x.sub(0.5), v = fract(uv().y.div(8)).sub(0.5);
  const cr = max(step(abs(u), 0.09).mul(step(abs(v), 0.3)), step(abs(u), 0.27).mul(step(abs(v), 0.1))), pulse = sin(uv().y.mul(0.25).sub(U.time.mul(6))).mul(0.4).add(0.8);
  m.colorNode = mix(vec3(0.55, 0.12, 0.02), vec3(2.4, 1.15, 0.35).mul(pulse), cr); m.opacityNode = max(cr, step(0.46, abs(u)).mul(0.9).add(0.5)); return m;
};
const iceMat = () => {
  const m = flat(new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, metalness: 0.1, roughness: 0.04 }));
  const n = mx_noise_float(positionWorld.xz.mul(0.35)), cr = smoothstep(0.05, 0.0, abs(mx_noise_float(positionWorld.xz.mul(0.5)).add(n.mul(0.4))));
  m.colorNode = mix(vec3(0.62, 0.85, 1), vec3(1, 1, 1), cr.mul(0.9)); m.opacityNode = smoothstep(-0.5, 0.2, n).mul(0.25).add(0.62).add(cr.mul(0.2)); m.emissiveNode = vec3(0.05, 0.16, 0.24); return m;
};

/** The closed pipe: every wall is road. Lit at the mouth, then dark except for reflectors and pillars that show up late. */
function pipe(track, p) {
  const g = new THREE.Group(), z = track.tube, len = z.s1 - z.s0, hw = track.hw, add = (geo, mat, ink = 0.42) => { const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; m.userData.ink = ink; g.add(m); return m; };
  const s = uv().y.mul(32), u = uv().x, da = z.s0 + len * 0.27, db = z.s1 - len * 0.13, dark = smoothstep(da, da + 45, s).mul(smoothstep(db, db - 45, s)), near = smoothstep(125, 12, length(positionWorld.sub(cameraPosition)));
  // cast concrete: eight facets, slab joints, a darker floor slab, and rows of oval yellow lamps that go out where the dark starts
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.8, metalness: 0 }), fu = fract(u.mul(8)), facet = abs(fu.sub(0.5)), row = fract(s.div(11)), floorBand = step(abs(u.sub(0.5)), 0.082), slab = fract(s.div(5.5));
  const seam = max(step(0.488, facet), step(row, 0.022)), curb = step(abs(abs(u.sub(0.5)).sub(0.085)), 0.0035), base = stained({ ...p, deck: '#8d918a', deck2: '#6c716b' }), tone = hash(floor(u.mul(8)).add(floor(s.div(11)).mul(37)).add(300)).mul(0.22).add(0.86);
  m.colorNode = mix(mix(base.mul(tone).mul(facet.mul(-0.5).add(1.1)), rgb(p.deck2).mul(0.62).mul(step(slab, 0.03).mul(-0.5).add(1)), floorBand), rgb(p.seam).mul(0.6), max(seam.mul(floorBand.oneMinus()), curb));
  const lx = fract(u.mul(8)).sub(0.5).mul(7.07), ly = fract(s.div(11)).sub(0.5).mul(11), up = step(0.1, abs(u.sub(0.5))), oval = (rx, ry) => smoothstep(1, 0.9, vec2(lx.div(rx), ly.div(ry)).length()), alt = step(0.5, fract(floor(u.mul(8)).mul(0.5).add(0.25)));
  const lamp = oval(0.34, 1).mul(up).mul(alt), halo = smoothstep(1, 0, vec2(lx.div(2.6), ly.div(4.6)).length()).mul(up).mul(alt);
  m.emissiveNode = vec3(2.9, 2.05, 0.3).mul(lamp).add(vec3(0.42, 0.32, 0.09).mul(halo)).add(base.mul(vec3(0.3, 0.26, 0.17)).mul(seam.oneMinus())).mul(dark.oneMinus()).add(vec3(2.6, 0.75, 0.12).mul(oval(0.17, 0.75)).mul(up).mul(alt).mul(dark));
  add(extrude(track, Array.from({ length: 57 }, (_, i) => [-hw + 2 * hw * i / 56, 0]), [[z.s0, z.s1]], { ramp: false }), m);
  add(extrude(track, Array.from({ length: 29 }, (_, i) => [hw - 2 * hw * i / 28, -0.75]), [[z.s0, z.s1]], { ramp: false }), new THREE.MeshStandardNodeMaterial({ color: p.seam, roughness: 0.6, metalness: 0.3, side: THREE.DoubleSide }), 0.85);
  // rings: they carry the sense of speed once the walls go black
  const a = z.s0 + 95, n = Math.floor((len - 190) / 22) + 1, dk = new Float32Array(n), M = new THREE.Matrix4(), rg = new THREE.TorusGeometry(TUBE_R - 0.05, 0.16, 6, 44), rm = new THREE.MeshBasicNodeMaterial(), im = new THREE.InstancedMesh(rg, rm, n);
  for (let i = 0; i < n; i++) { const q = a + i * 22; dk[i] = track.dark(q); im.setMatrixAt(i, frameMatrix(track, q, 0, TUBE_R, M)); } rg.setAttribute('dk', new THREE.InstancedBufferAttribute(dk, 1));
  rm.colorNode = mix(vec3(0.075, 0.078, 0.07), vec3(0.02, 0.012, 0.012).add(vec3(0.3, 0.1, 0.05).mul(near)), attribute('dk', 'float')); im.userData.ink = 0.4; im.frustumCulled = false; g.add(im);
  const mouth = new THREE.MeshStandardNodeMaterial({ color: '#4d4f4c', roughness: 0.9 }), bulb = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(p.glow).multiplyScalar(2.6) });
  for (const q of [a - 3, z.s1 - 92]) { const t = new THREE.Mesh(new THREE.TorusGeometry(TUBE_R + 1.7, 1.7, 6, 32), mouth), b = new THREE.InstancedMesh(new THREE.SphereGeometry(0.34, 10, 8), bulb, 22); t.scale.z = 1.6; for (let i = 0; i < 22; i++) { const a2 = i / 22 * 6.2832; b.setMatrixAt(i, M.makeTranslation(Math.cos(a2) * (TUBE_R + 1.4), Math.sin(a2) * (TUBE_R + 1.4), q < z.s0 + 200 ? 2.7 : -2.7)); } b.userData.ink = 0.3; const o = new THREE.Group(); o.add(t, b); o.applyMatrix4(frameMatrix(track, q, 0, TUBE_R)); g.add(o); }
  // pillars
  const pm = new THREE.MeshStandardNodeMaterial({ roughness: 0.55 }), hz = step(0.5, fract(uv().y.mul(9).add(uv().x.mul(2)))), glowN = smoothstep(210, 60, length(positionWorld.sub(cameraPosition))); pm.colorNode = mix(vec3(0.02, 0.018, 0.03), vec3(1, 0.62, 0.03), hz); pm.emissiveNode = vec3(1.5, 0.75, 0.06).mul(hz).mul(glowN);
  const cap = new THREE.MeshStandardNodeMaterial({ color: '#1c1820', roughness: 0.5, metalness: 0.5 });
  const eye = new THREE.MeshBasicNodeMaterial(); eye.colorNode = vec3(2.6, 2.3, 0.35).mul(glowN.mul(0.85).add(0.15));
  for (const f of track.posts) { const o = new THREE.Group(); for (const v of [-1, 1]) for (const [ex, ey] of [[0, 0.95], [-0.62, 0], [0.62, 0]]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10).scale(1, 1, 0.5), eye); e.position.set(ex, v * (3.6 - ey), 0.95); o.add(e); } o.add(new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, TUBE_R * 2, 14), pm)); for (const sg of [-1, 1]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(sg > 0 ? 1.9 : 1.05, sg > 0 ? 1.05 : 1.9, 1.3, 14), cap); c.position.y = sg * (TUBE_R - 0.6); o.add(c); } o.applyMatrix4(frameMatrix(track, f.s0, f.x, TUBE_R)); g.add(o); }
  return g;
}

const ROOF = 9.2;
const archProfile = (track, grow = 0, n = 18) => Array.from({ length: n + 1 }, (_, i) => { const a = Math.PI * (1 - i / n), c = Math.cos(a), q = Math.sin(a); return [Math.sign(c) * Math.pow(Math.abs(c), 0.8) * (track.hw + 1.1 + grow), -0.5 + Math.pow(q, 0.8) * (ROOF + 0.5 + grow)]; });
/** Suya giriş/çıkış bölümleri: denizde delik açılacak kapsüller ve opak kaplama aralıkları */
export function tunnelParts(track) {
  const z = track.zones.find((q) => q.type === 'tunnel'); if (!z) return null; const deep = (s) => track.frame(s).p[1] + ROOF < -3.5; let a = z.s0, b = z.s1; while (!deep(a)) a += 4; while (!deep(b)) b -= 4;
  const holes = []; for (const [s, e] of [[z.s0, a], [b, z.s1]]) { const n = Math.ceil((e - s) / 70); for (let i = 0; i < n; i++) { const p = track.frame(s + (e - s) * i / n).p, q = track.frame(s + (e - s) * (i + 1) / n).p; holes.push([p[0], p[2], q[0], q[2]]); } }
  return { z, a, b, holes };
}
/** Deniz altı cam tüneli: opak giriş rampaları, cam kemer, ışığı ileri akan kaburgalar */
function tunnel(track, p, z) {
  const g = new THREE.Group(), { a, b } = tunnelParts(track), add = (geo, mat, o = {}) => { const m = new THREE.Mesh(geo, mat); Object.assign(m, o); g.add(m); return m; };
  const shell = new THREE.MeshStandardNodeMaterial({ roughness: 0.7, side: THREE.DoubleSide }), v = uv().y; shell.colorNode = mix(vec3(0.05, 0.055, 0.12), vec3(0.11, 0.12, 0.26), step(0.5, fract(v.mul(4)))); shell.emissiveNode = vec3(0.35, 1.5, 1.25).mul(smoothstep(0.06, 0.0, abs(fract(uv().x.mul(6)).sub(0.5)))).mul(smoothstep(0.75, 1, fract(v.mul(0.75).sub(U.time.mul(1.7))))).mul(1.4);
  add(extrude(track, archProfile(track, 0.25), [[z.s0, a + 2], [b - 2, z.s1]], { ramp: false }), shell, { userData: { ink: 0.5 } });
  const glass = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.05, metalness: 0.2 }); glass.colorNode = vec3(0.05, 0.2, 0.24); const seam = smoothstep(0.012, 0.004, abs(fract(uv().x.mul(5)).sub(0.5)));
  const caust = mx_noise_float(vec3(positionWorld.xz.mul(0.22), U.time.mul(0.6))).abs(), cz = smoothstep(0.09, 0, caust); glass.emissiveNode = vec3(0.1, 0.42, 0.4).mul(cz).mul(0.35).add(vec3(0.05, 0.22, 0.24).mul(seam)); glass.opacityNode = max(seam.mul(0.8), cz.mul(0.16).add(0.1));
  add(extrude(track, archProfile(track), [[a, b]], { ramp: false }), glass, { renderOrder: 3 });
  // kaburgalar
  const prof = archProfile(track, 0.05, 22), P = [], I = []; prof.forEach(([x, y], i) => { const [q, w] = [prof[Math.max(0, i - 1)], prof[Math.min(22, i + 1)]], dx = w[0] - q[0], dy = w[1] - q[1], l = Math.hypot(dx, dy), nx = dy / l, ny = -dx / l; for (const [o, d] of [[-0.22, -0.3], [-0.22, 0.3], [0.3, 0.3], [0.3, -0.3]]) P.push(x - nx * o, y - ny * o, d); if (i) for (let k = 0; k < 4; k++) { const c = (i - 1) * 4 + k, e = (i - 1) * 4 + (k + 1) % 4; I.push(c, c + 4, e, e, c + 4, e + 4); } });
  const rib = new THREE.BufferGeometry(); rib.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); rib.setIndex(I); rib.computeVertexNormals();
  const n = Math.floor((z.s1 - z.s0) / 14), sv = new Float32Array(n), rm = new THREE.MeshStandardNodeMaterial({ color: '#141833', roughness: 0.5, side: THREE.DoubleSide }); const im = new THREE.InstancedMesh(rib, rm, n), m = new THREE.Matrix4();
  for (let i = 0; i < n; i++) { const s = z.s0 + 2 + i * 14; sv[i] = i; frameMatrix(track, s, 0, 0, m); im.setMatrixAt(i, m); } rib.setAttribute('ribIdx', new THREE.InstancedBufferAttribute(sv, 1));
  const ri = floor(attribute('ribIdx', 'float').add(0.5)), wave = fract(ri.mul(0.075).sub(U.time.mul(0.9))), warm = step(0.5, fract(ri.mul(0.125).add(0.01))); const al = smoothstep(0.62, 1, U.storm), flick = step(0.3, hash(floor(U.time.mul(11)).mul(7).add(ri.mul(13)).add(40))).mul(0.8).add(0.2);
  rm.emissiveNode = mix(mix(vec3(0.2, 1.5, 1.2), vec3(1.7, 0.35, 0.9), warm).mul(smoothstep(0.55, 1, wave).mul(2.1).add(0.16)), vec3(2.3, 0.72, 0.1).mul(sin(U.time.mul(4.4).sub(ri.mul(0.5))).mul(0.5).add(0.55)).mul(flick).mul(1.15), al); g.add(im);
  g.userData.leaks = breach(track, g, a, b);
  for (const s of [z.s0, z.s1]) { const f = new THREE.Mesh(rib, new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(p.glow).multiplyScalar(2) })); f.applyMatrix4(frameMatrix(track, s, 0, 0).multiply(new THREE.Matrix4().makeScale(1.05, 1.06, 4))); g.add(f); }
  return g;
}

/** Gerilim arttıkça cam çatlar, su fışkırır. Her birinin eşiği (thr) vardır; U.storm eşiği geçince belirir. */
function breach(track, g, a, b) {
  const r = rng(4242), prof = archProfile(track, -0.12, 40), leaks = [], n = 64, m = new THREE.Matrix4(), q = new THREE.Matrix4();
  const tex = canvasTex(512, 512, (c) => {
    c.translate(256, 256); c.strokeStyle = '#fff'; c.lineCap = 'round'; const spokes = [];
    for (let i = 0; i < 13; i++) { let an = i / 13 * 6.283 + r() * 0.3, d = 6; const L = 120 + r() * 125, pts = [[0, 0]]; while (d < L) { d += 16 + r() * 22; an += (r() - 0.5) * 0.34; pts.push([Math.cos(an) * d, Math.sin(an) * d]); } spokes.push(pts); pts.forEach((p, k) => { if (!k) return; c.lineWidth = Math.max(1.4, 8 * (1 - k / pts.length)); c.globalAlpha = 1 - k / pts.length * 0.5; c.beginPath(); c.moveTo(...pts[k - 1]); c.lineTo(...p); c.stroke(); }); }
    c.lineWidth = 3; for (let ring = 1; ring < 5; ring++) for (let i = 0; i < 13; i++) if (r() < 0.72) { const u = spokes[i][ring], v = spokes[(i + 1) % 13][ring]; if (u && v) { c.globalAlpha = 0.75 - ring * 0.12; c.beginPath(); c.moveTo(...u); c.lineTo(...v); c.stroke(); } }
  }, false);
  const thr = new Float32Array(n), cm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }), plane = new THREE.PlaneGeometry(1, 1), im = new THREE.InstancedMesh(plane, cm, n);
  const JP = [], JU = [], JT = [], JI = [], jet = (path, w0, w1, side, t) => { const o = JP.length / 3; path.forEach((p, i) => { const k = i / (path.length - 1), w = w0 + (w1 - w0) * k; for (const s of [-1, 1]) { JP.push(p.x + side.x * w * s, p.y + side.y * w * s, p.z + side.z * w * s); JU.push((s + 1) / 2, k); JT.push(t); } if (i) JI.push(o + i * 2 - 2, o + i * 2 - 1, o + i * 2, o + i * 2 - 1, o + i * 2 + 1, o + i * 2); }); };
  const pools = [];
  for (let i = 0; i < n; i++) {
    const s = a + 24 + (b - a - 48) * (i + r() * 0.8) / n, k = 4 + Math.floor(r() * 32), [x, y] = prof[k], [x0, y0] = prof[k - 1], [x1, y1] = prof[k + 1], l = Math.hypot(x1 - x0, y1 - y0), nx = (y1 - y0) / l, ny = -(x1 - x0) / l; // içe bakan normal
    const t = thr[i] = 0.3 + 0.62 * ((i * 7) % n) / n, size = 6 + r() * 6.5; frameMatrix(track, s, x, y, m); q.makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(-ny, nx, 0), new THREE.Vector3(nx, ny, 0)).multiply(new THREE.Matrix4().makeScale(size, size, 1)); im.setMatrixAt(i, m.clone().multiply(q));
    const wet = i % 5 < 3 && y > 2.4; leaks.push({ s, x, y, nx, ny, thr: t, wet }); if (!wet) continue;
    const path = []; let px = x, py = y, vx = nx * 7, vy = ny * 7; for (let j = 0; j < 40 && py > 0.05; j++) { path.push(toWorld(track, s, px, py).clone()); vy -= 26 * 0.045; px += vx * 0.045; py += vy * 0.045; if (Math.abs(px) > track.hw - 0.3) px = Math.sign(px) * (track.hw - 0.3); }
    const f = track.frame(s); jet(path, 0.16, 2.1, new THREE.Vector3(...f.t), t); jet(path, 0.16, 1.5, new THREE.Vector3(...f.r), t); pools.push([s, px, 4.5 + r() * 3.5, t]);
  }
  plane.setAttribute('thr', new THREE.InstancedBufferAttribute(thr, 1)); const T = attribute('thr', 'float'), grow = smoothstep(0, 0.1, U.storm.sub(T)), cu = uv().sub(0.5).div(grow.mul(0.75).add(0.25)), inside = step(abs(cu.x), 0.5).mul(step(abs(cu.y), 0.5)), ink = texture(tex, cu.add(0.5)).a;
  cm.colorNode = vec3(1.3, 2.3, 2.3); cm.opacityNode = ink.mul(inside).mul(step(0.001, grow)).mul(0.9); im.frustumCulled = false; im.renderOrder = 4; g.add(im);
  const jg = new THREE.BufferGeometry(); jg.setAttribute('position', new THREE.Float32BufferAttribute(JP, 3)); jg.setAttribute('uv', new THREE.Float32BufferAttribute(JU, 2)); jg.setAttribute('thr', new THREE.Float32BufferAttribute(JT, 1)); jg.setIndex(JI);
  const jm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }), on = smoothstep(0.03, 0.12, U.storm.sub(T)), str = mx_noise_float(vec2(uv().x.mul(5).add(T.mul(90)), uv().y.mul(4.5).sub(U.time.mul(7)))).mul(0.5).add(0.5);
  jm.colorNode = mix(vec3(0.45, 0.95, 0.98), vec3(1.7, 2, 2), str); jm.opacityNode = on.mul(smoothstep(0.5, 0.1, abs(uv().x.sub(0.5)))).mul(str.mul(0.75).add(0.12)).mul(uv().y.mul(-0.45).add(1)); const js = new THREE.Mesh(jg, jm); js.renderOrder = 5; js.frustumCulled = false; g.add(js);
  const pg = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), pt = new Float32Array(pools.length), pm = flat(new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, roughness: 0.03, metalness: 0.1 })), pi = new THREE.InstancedMesh(pg, pm, pools.length);
  pools.forEach(([s, x, size, t], i) => { frameMatrix(track, s, x * 0.9, 0.06, m); pi.setMatrixAt(i, m.multiply(q.makeScale(size, 1, size * 1.7))); pt[i] = t; }); pg.setAttribute('thr', new THREE.InstancedBufferAttribute(pt, 1));
  const d = uv().sub(0.5).length().mul(2), nz = mx_noise_float(positionWorld.xz.mul(0.4)).mul(0.3), rip = smoothstep(0.75, 1, sin(d.mul(26).sub(U.time.mul(11)))); pm.colorNode = vec3(0.05, 0.16, 0.2); pm.emissiveNode = vec3(0.1, 0.5, 0.48).mul(rip).mul(float(1).sub(d).max(0)); pm.opacityNode = on.mul(smoothstep(1, 0.72, d.add(nz))).mul(0.72); pi.renderOrder = 3; pi.frustumCulled = false; g.add(pi);
  return leaks;
}

function pylons(track, p) {
  const L = track.length, spots = [], n = Math.round(L / 62);
  for (let i = 0; i < n; i++) {
    const s = (i + 0.5) / n * L, f = track.frame(s); if (f.u[1] < 0.75) continue;
    if (track.gaps.some((q) => s > q.s0 - 6 && s < q.s1 + 6) || track.zone('tunnel', s)) continue;
    let ok = true; for (let j = 0; j < track.n; j += 3) { const q = track.pos[j]; if (q[1] < f.p[1] - 8 && Math.hypot(q[0] - f.p[0], q[2] - f.p[2]) < track.hw + 7) { ok = false; break; } }
    if (ok) spots.push(f.p.concat(Math.atan2(f.t[0], f.t[2])));
  }
  const g = new THREE.Group(), mat = new THREE.MeshStandardNodeMaterial({ color: p.seam, roughness: 0.85 }), d = new THREE.Object3D();
  const col = new THREE.CylinderGeometry(1.5, 2.6, 1, 10), arm = new THREE.CylinderGeometry(track.hw * 0.62, 1.4, 1, 6), foot = new THREE.CylinderGeometry(4.2, 5.2, 1, 12);
  const A = new THREE.InstancedMesh(col, mat, spots.length), B = new THREE.InstancedMesh(arm, mat, spots.length), C = new THREE.InstancedMesh(foot, mat, spots.length);
  spots.forEach(([x, y, z, a], i) => {
    d.rotation.set(0, a, 0);
    d.position.set(x, (y - 5) / 2 - 3, z); d.scale.set(1, y - 5 + 6, 1); d.updateMatrix(); A.setMatrixAt(i, d.matrix);
    d.position.set(x, y - 4.2, z); d.scale.set(1, 4.2, 0.32); d.updateMatrix(); B.setMatrixAt(i, d.matrix);
    d.position.set(x, 0.6, z); d.scale.set(1, 3.4, 1); d.updateMatrix(); C.setMatrixAt(i, d.matrix);
  });
  g.add(A, B, C); return g;
}

function lamps(track, p, ranges) {
  const L = track.length, n = Math.round(L / 44), M = [];
  for (let i = 0; i < n; i++) { const s = (i + 0.5) / n * L; if (ranges.some(([a, b]) => s > a + 3 && s < b - 3)) M.push([s, i % 2 ? 1 : -1]); }
  const post = new THREE.BufferGeometry(), sh = [], N = [], I = []; // eğik direk: iki kutu
  const box = (x0, y0, x1, y1, w) => { const o = sh.length / 3, dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy), nx = -dy / l * w, ny = dx / l * w; for (const z of [-w, w]) for (const [a, b] of [[x0 - nx, y0 - ny], [x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny]]) { sh.push(a, b, z); N.push(0, 0, Math.sign(z)); } I.push(o, o + 1, o + 2, o, o + 2, o + 3, o + 4, o + 6, o + 5, o + 4, o + 7, o + 6, o, o + 4, o + 5, o, o + 5, o + 1, o + 3, o + 2, o + 6, o + 3, o + 6, o + 7, o + 1, o + 5, o + 6, o + 1, o + 6, o + 2, o, o + 3, o + 7, o, o + 7, o + 4); };
  box(0.5, -0.4, 1.3, 4.6, 0.13); box(1.3, 4.6, -1.6, 6.2, 0.11);
  post.setAttribute('position', new THREE.Float32BufferAttribute(sh, 3)); post.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); post.setIndex(I);
  const A = new THREE.InstancedMesh(post, new THREE.MeshStandardNodeMaterial({ color: '#2a3138', roughness: 0.5, metalness: 0.6, side: THREE.DoubleSide }), M.length);
  const B = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, 0.16, 0.42).translate(-1.5, 6.1, 0), new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(p.glow).multiplyScalar(p.lamp * 1.6) }), M.length);
  const m = new THREE.Matrix4(), flip = new THREE.Matrix4().makeRotationY(Math.PI);
  M.forEach(([s, sg], i) => { frameMatrix(track, s, sg * (track.hw + 0.3), 0, m); if (sg < 0) m.multiply(flip); A.setMatrixAt(i, m); B.setMatrixAt(i, m); });
  const g = new THREE.Group(); g.add(A, B); return g;
}

function boards(track, p) {
  const list = [], L = track.length;
  for (let s = 0; s < L; s += 17) { const k = track.curv(s); if (Math.abs(k) > 0.0052 && track.surface(s) && !track.zone('open', s) && !track.curl(s)) list.push([s, k > 0 ? -1 : 1]); }
  const tex = canvasTex(256, 128, (c) => { c.fillStyle = '#14181f'; c.fillRect(0, 0, 256, 128); c.fillStyle = '#ffc917'; for (const x of [20, 104, 188]) { c.beginPath(); c.moveTo(x, 14); c.lineTo(x + 26, 14); c.lineTo(x + 56, 64); c.lineTo(x + 26, 114); c.lineTo(x, 114); c.lineTo(x + 30, 64); c.fill(); } });
  const mat = new THREE.MeshStandardNodeMaterial({ map: tex, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: p.lamp > 2 ? 1.3 : 0.35, side: THREE.DoubleSide, roughness: 0.6 });
  const right = new THREE.PlaneGeometry(6.4, 2.2), left = right.clone(); { const a = left.attributes.uv; for (let i = 0; i < a.count; i++) a.setX(i, 1 - a.getX(i)); }
  const g = new THREE.Group(), m = new THREE.Matrix4(), r = new THREE.Matrix4();
  for (const sg of [-1, 1]) { const q = list.filter((l) => l[1] === sg); if (!q.length) continue; const im = new THREE.InstancedMesh(sg < 0 ? right : left, mat, q.length); q.forEach(([s], i) => { frameMatrix(track, s, sg * (track.hw + 1.7), 2.5, m); m.multiply(r.makeRotationY(sg * -0.95)); im.setMatrixAt(i, m); }); g.add(im); }
  return g;
}

function gantry(track, p) {
  const g = new THREE.Group(), hw = track.hw, name = plain(TITLE), mat = new THREE.MeshStandardNodeMaterial({ color: '#e9e2d0', roughness: 0.5 }), dark = new THREE.MeshStandardNodeMaterial({ color: '#1c2530', roughness: 0.5, metalness: 0.4 });
  const mast = (x) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.6, 19, 10), mat); m.position.set(x, 8.4, 0); m.castShadow = true; g.add(m); const b = new THREE.Mesh(new THREE.BoxGeometry(2.2, 3.4, 3), dark); b.position.set(x, 0, 0); g.add(b); };
  mast(-hw - 2.6); mast(hw + 2.6);
  const beam = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 + 7, 0.36, 0.36), dark); beam.position.y = 15.6; g.add(beam);
  const S = 256, tex = canvasTex(S * name.length, S, (c) => [...name].forEach((ch, i) => drawFlag(c, ch, i * S, 0, S)));
  const size = Math.min(4.1, (hw * 2) / (name.length * 1.12)), step_ = size * 1.12, fg = new THREE.BufferGeometry(), P = [], T = [], I = [], F = [];
  [...name].forEach((_, i) => { const x0 = (i - name.length / 2) * step_ + step_ * 0.05, q = 8; for (let a = 0; a <= q; a++) for (let b = 0; b <= q; b++) { P.push(x0 + size * a / q, 15.3 - size * b / q, 0); T.push((i + a / q) / name.length, 1 - b / q); F.push(b / q); } const o = i * (q + 1) * (q + 1); for (let a = 0; a < q; a++) for (let b = 0; b < q; b++) { const k = o + a * (q + 1) + b; I.push(k, k + 1, k + q + 1, k + 1, k + q + 2, k + q + 1); } });
  fg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); fg.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); fg.setAttribute('loose', new THREE.Float32BufferAttribute(F, 1)); fg.setIndex(I); fg.computeVertexNormals();
  const fm = new THREE.MeshStandardNodeMaterial({ map: tex, transparent: false, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85, emissiveMap: tex, emissive: '#fff', emissiveIntensity: 0.28 });
  fm.positionNode = Fn(() => { const q = attribute('position', 'vec3'), l = attribute('loose', 'float'); return q.add(vec3(0, 0, sin(q.x.mul(1.9).sub(U.time.mul(5))).mul(0.32).add(sin(q.y.mul(1.4).add(U.time.mul(3.4))).mul(0.2)).mul(l))); })();
  const flags = new THREE.Mesh(fg, fm); flags.frustumCulled = false; g.add(flags);
  g.applyMatrix4(frameMatrix(track, 4, 0, 0)); return g;
}
export { rng, canvasTex, PALETTES };
