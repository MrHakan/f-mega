// Efektler: kıvılcım/sprey parçacıkları, hava durumu, kanat ucu izleri, yıldırım.
import * as THREE from 'three/webgpu';
import { Fn, vec2, vec3, vec4, float, uniform, attribute, cameraProjectionMatrix, cameraViewMatrix, mix, max, abs, length, normalize, exp, uv, varying, step, fract, sin, clamp, mod } from 'three/tsl';
import { smoothstep } from './tsl-util.js';
import { U } from './sky.js';
import { tint } from './kit.js';

const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };

/** Halka tampon: CPU yalnızca doğuşta yazar, hareket gölgelendiricide hesaplanır. */
export class Particles {
  constructor(cap = 1200) {
    this.cap = cap; this.i = 0; const g = quad(); g.instanceCount = cap;
    const A = (n, s) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * s), s); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; };
    this.a = { p: A('pPos', 4), v: A('pVel', 4), c: A('pCol', 4) }; // pos+doğum, hız+ömür, renk+boy(+ ise yumuşak, - ise çizgi)
    this.a.p.array.fill(-99);
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, fog: false, side: THREE.DoubleSide });
    m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.premultipliedAlpha = true;
    const P = attribute('pPos', 'vec4'), Q = attribute('pVel', 'vec4'), C = attribute('pCol', 'vec4'), age = U.time.sub(P.w), k = clamp(age.div(max(Q.w, 0.001)), 0, 1), alive = step(0, age).mul(step(age, Q.w)), line = step(C.w, 0), sz = abs(C.w);
    m.vertexNode = Fn(() => {
      const drag = mix(float(1.8), float(0.8), line), tt = float(1).sub(exp(age.mul(drag).negate())).div(drag);
      const w = P.xyz.add(Q.xyz.mul(tt)).add(vec3(0, mix(float(-0.6), float(-16), line).mul(age).mul(age).mul(0.5), 0));
      const vp = cameraViewMatrix.mul(vec4(w, 1)).toVar(), vv = cameraViewMatrix.mul(vec4(Q.xyz.mul(exp(age.mul(drag).negate())).add(vec3(0, mix(float(0), float(-16), line).mul(age), 0)), 0)).xy;
      const l = length(vv), d = vv.div(max(l, 0.001)), pt = attribute('position', 'vec3').xy, s = sz.mul(mix(k.mul(2.2).add(0.6), float(1), line));
      const off = mix(pt.mul(s), d.mul(pt.y.mul(s.mul(2).add(l.mul(0.018)))).add(vec2(d.y.negate(), d.x).mul(pt.x.mul(s))), line);
      vp.xy.addAssign(off.mul(alive)); return cameraProjectionMatrix.mul(vp);
    })();
    const vk = varying(k), vl = varying(line), vc = varying(C.xyz), va = varying(alive);
    m.outputNode = Fn(() => { const q = length(uv().sub(0.5)).mul(2), soft = smoothstep(1, 0, q).pow(1.5).mul(vk.oneMinus()).mul(0.42), hot = smoothstep(1, 0.3, uv().x.sub(0.5).abs().mul(2)).mul(vk.oneMinus()); return mix(vec4(vc.mul(soft), soft), vec4(vc.mul(hot), hot.mul(0.2)), vl).mul(va); })();
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 8;
  }
  emit(p, v, life, size, col) { const i = this.i; this.i = (i + 1) % this.cap; this.a.p.array.set([p.x, p.y, p.z, U.time.value], i * 4); this.a.v.array.set([v.x, v.y, v.z, life], i * 4); this.a.c.array.set([col[0], col[1], col[2], size], i * 4); this.dirty = true; }
  flush() { if (this.dirty) { for (const k in this.a) this.a[k].needsUpdate = true; this.dirty = false; } }
}

/** Kameranın çevresinde sarmalanan yağmur / kar / hava tozu; çizgi boyu kameraya göre hızla uzar. */
export function makeWeather(kind, q) {
  const n = Math.round({ rain: 5200, snow: 2600, mote: 420 }[kind] * q), g = quad(), b = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) b[i] = Math.random(); g.setAttribute('seed', new THREE.InstancedBufferAttribute(b, 3)); g.instanceCount = n;
  const amt = uniform(1), cam = uniform(new THREE.Vector3()), cv = uniform(new THREE.Vector3()), box = vec3(70, 46, 70), fall = { rain: [9, -46, 4], snow: [5, -4, 2], mote: [3, 0, 1] }[kind], wd = { rain: 0.016, snow: 0.05, mote: 0.02 }[kind];
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
  m.vertexNode = Fn(() => {
    const vel = vec3(...fall), w = mod(attribute('seed', 'vec3').mul(box).add(vel.mul(U.time)).sub(cam), box).sub(box.mul(0.5)).add(cam);
    const a = cameraViewMatrix.mul(vec4(w, 1)).toVar(), rel = cameraViewMatrix.mul(vec4(vel.sub(cv), 0)).xyz.mul(kind === 'rain' ? 0.017 : 0.012), e = a.add(vec4(rel, 0));
    const ca = cameraProjectionMatrix.mul(a), ce = cameraProjectionMatrix.mul(e), pt = attribute('position', 'vec3').xy, dir = ce.xy.div(max(ce.w, 0.05)).sub(ca.xy.div(max(ca.w, 0.05))), dn = dir.div(max(length(dir), 0.0005));
    const c = mix(ca, ce, pt.y.mul(0.5).add(0.5)).toVar(); c.xy.addAssign(vec2(dn.y.negate(), dn.x).mul(pt.x.mul(c.w.mul(0.0011).add(wd)))); if (kind !== 'rain') c.xy.addAssign(dn.mul(pt.y.mul(wd)));
    c.assign(mix(vec4(2, 2, 2, 1), c, step(0.6, ca.w).mul(step(0.6, ce.w)))); return c;
  })();
  const spd = clamp(length(cv).div(90), 0, 1);
  const col = { rain: vec3(0.55, 0.68, 0.74), snow: vec3(0.9, 0.95, 1), mote: vec3(1, 0.96, 0.85) }[kind], al = { rain: spd.mul(0.1).add(0.3), snow: spd.mul(0.2).add(0.45), mote: spd.pow(2).mul(0.5) }[kind];
  m.outputNode = Fn(() => { const e = smoothstep(1, 0.2, uv().x.sub(0.5).abs().mul(2)).mul(smoothstep(0, 0.3, uv().y)).mul(smoothstep(1, 0.7, uv().y)); return vec4(col.mul(e).mul(al).mul(amt), 1); })();
  m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneFactor;
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 9; mesh.amount = (k) => { amt.value = k; }; mesh.track = (c, v) => { cam.value.copy(c); cv.value.copy(v); }; return mesh;
}

const skins = new Map(), RIBBON = tint('tone').mul(1.8).add(0.25), SOOT = vec3(0.02, 0.02, 0.025), ALPHA = attribute('al', 'float');
/** A number that lives on the mesh, in userData: meshes with one material, and with it one shader, can still differ */
const own = (n, start = 0) => uniform(start).onObjectUpdate(({ object }) => object.userData[n].value);
/** Trails of one colour share a material; all colours share the shader */
function trailSkin(color, dark) {
  const k = dark ? 'dark' : color; if (skins.has(k)) return skins.get(k);
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }); m.userData.tone = new THREE.Color(color); m.colorNode = RIBBON; m.opacityNode = ALPHA; if (dark) { m.blending = THREE.NormalBlending; m.colorNode = SOOT; Object.assign(m, { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }); }
  skins.set(k, m); return m;
}
/** Kanat ucu izi: kayarken ve rüzgâr basarken parlayan şerit */
export class Trail {
  constructor(color, n = 34, { width = 0.075, dark = false } = {}) {
    this.n = n; this.w = width; this.dark = dark; this.pts = []; this.pos = new Float32Array(n * 6); this.al = new Float32Array(n * 2); const I = []; for (let i = 0; i < n - 1; i++) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('al', new THREE.BufferAttribute(this.al, 1).setUsage(THREE.DynamicDrawUsage)); g.setIndex(I);
    this.mesh = new THREE.Mesh(g, trailSkin(color, dark)); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; this.up = new THREE.Vector3();
  }
  reset() { this.pts.length = 0; }
  push(p, up, a) {
    this.pts.unshift([p.x, p.y, p.z, up.x, up.y, up.z, a]); if (this.pts.length > this.n) this.pts.pop();
    for (let i = 0; i < this.n; i++) { const q = this.pts[Math.min(i, this.pts.length - 1)], w = this.dark ? this.w : this.w * (1 - i / this.n) + 0.01, f = q[6] * (1 - i / this.n) ** (this.dark ? 0.5 : 1.5); for (let s = 0; s < 2; s++) { const k = s ? w : -w; this.pos.set([q[0] + q[3] * k, q[1] + q[4] * k, q[2] + q[5] * k], (i * 2 + s) * 3); this.al[i * 2 + s] = i >= this.pts.length ? 0 : f; } }
    this.mesh.geometry.attributes.position.needsUpdate = this.mesh.geometry.attributes.al.needsUpdate = true;
  }
}

/** Yıldırım: uyarı halkası, düşüş, ardından yüklü nokta */
export class Storm {
  constructor() {
    this.group = new THREE.Group(); this.slots = [];
    {
      const hot = own('hot'), k = own('k'), m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
      const q = length(uv().sub(0.5)).mul(2), ring = (r, w) => smoothstep(0, w, abs(q.sub(r))).oneMinus();
      m.colorNode = mix(mix(vec3(2.6, 1.7, 0.2), vec3(3.4, 0.5, 0.1), step(0.7, k)), vec3(0.6, 1.9, 3.6), hot); m.opacityNode = mix(max(ring(0.9, 0.07), ring(float(0.9).mul(k.oneMinus()), 0.06)).mul(sin(U.time.mul(k.mul(26).add(10))).mul(0.3).add(0.7)), ring(0.85, 0.12).add(smoothstep(1, 0, q).mul(0.55)).add(ring(fract(U.time.mul(1.4)), 0.12).mul(0.6)), hot);
      const cm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide }); cm.colorNode = m.colorNode; cm.opacityNode = uv().y.oneMinus().pow(2.4).mul(mix(k.mul(0.22).add(0.05), float(0.35), hot));
      const flat = new THREE.PlaneGeometry(8, 8).rotateX(-Math.PI / 2), tall = new THREE.CylinderGeometry(3.6, 3.6, 26, 24, 1, true).translate(0, 13, 0);
      for (let i = 0; i < 5; i++) { const now = { hot: { value: 0 }, k: { value: 0 } }, ringM = new THREE.Mesh(flat, m); ringM.matrixAutoUpdate = false; ringM.visible = false; ringM.renderOrder = 4; const col = new THREE.Mesh(tall, cm); ringM.add(col); Object.assign(ringM.userData, now); Object.assign(col.userData, now); this.slots.push({ ringM, ...now }); this.group.add(ringM); }
    }
    this.fade = uniform(0); const bm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }); bm.colorNode = vec3(5, 6.5, 10); bm.opacityNode = this.fade;
    this.bolt = new THREE.Mesh(new THREE.BufferGeometry(), bm); this.bolt.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * 6 * 90), 3)); this.bolt.frustumCulled = false; this.bolt.renderOrder = 7; this.group.add(this.bolt);
  }
  strike(p) {
    const a = this.bolt.geometry.attributes.position, o = []; const seg = (x0, y0, z0, x1, y1, z1, w0, w1) => { for (const [dx, dz] of [[1, 0], [0, 1]]) o.push(x0 - dx * w0, y0, z0 - dz * w0, x0 + dx * w0, y0, z0 + dz * w0, x1 + dx * w1, y1, z1 + dz * w1, x0 - dx * w0, y0, z0 - dz * w0, x1 + dx * w1, y1, z1 + dz * w1, x1 - dx * w1, y1, z1 - dz * w1); };
    const run = (x, y, z, tx, ty, tz, n, w, j, br) => { for (let i = 0; i < n; i++) { const t = (i + 1) / n, nx = x + (tx - x) / (n - i) + (i < n - 1 ? (Math.random() - 0.5) * j : 0), ny = y + (ty - y) / (n - i), nz = z + (tz - z) / (n - i) + (i < n - 1 ? (Math.random() - 0.5) * j : 0); seg(x, y, z, nx, ny, nz, w * (1 - 0.3 * t), w * (1 - 0.3 * t)); if (br && Math.random() < 0.3) run(nx, ny, nz, nx + (Math.random() - 0.5) * 90, ny - 40 - Math.random() * 40, nz + (Math.random() - 0.5) * 90, 4, w * 0.4, 9, false); x = nx; y = ny; z = nz; } };
    run(p.x + (Math.random() - 0.5) * 120, 330, p.z + (Math.random() - 0.5) * 120, p.x, p.y, p.z, 30, 0.34, 30, true);
    a.array.fill(0); a.array.set(o.slice(0, a.array.length)); a.needsUpdate = true; this.life = 0.34;
  }
  update(dt, strikes, place) {
    this.life = Math.max(0, (this.life || 0) - dt); this.fade.value = this.life > 0 ? (Math.random() * 0.5 + 0.5) * Math.min(1, this.life * 6) : 0; this.bolt.visible = this.life > 0;
    this.slots.forEach((s, i) => { const z = strikes[i]; s.ringM.visible = !!z; if (z) { place(z, s.ringM.matrix); s.ringM.matrixWorldNeedsUpdate = true; s.hot.value = z.hot ? 1 : 0; s.k.value = z.hot ? 0 : 1 - z.t / 1.9; } });
  }
}

/** Turbo ve çarpışmada açılıp sönen şok halkaları */
export class Rings {
  constructor(n = 7) {
    const k = own('k', 1), col = own('col', new THREE.Color('#fff')), m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide }), q = length(uv().sub(0.5)).mul(2), e = abs(q.sub(0.86)), quad2 = new THREE.PlaneGeometry(2, 2);
    m.colorNode = col.mul(2.4); m.opacityNode = smoothstep(0.13, 0, e).add(smoothstep(0.86, 0.3, q).oneMinus().mul(step(q, 0.86)).mul(0.25)).mul(k.oneMinus().pow(1.6));
    this.group = new THREE.Group(); this.i = 0; this.slots = Array.from({ length: n }, () => {
      const k = { value: 1 }, col = { value: new THREE.Color('#fff') }, mesh = new THREE.Mesh(quad2, m); Object.assign(mesh.userData, { k, col }); mesh.matrixAutoUpdate = false; mesh.visible = false; mesh.renderOrder = 6; mesh.frustumCulled = false; this.group.add(mesh); return { k, col, mesh, t: 9, base: new THREE.Matrix4(), size: 1, life: 1 };
    }); this.S = new THREE.Matrix4();
  }
  add(matrix, size, life, color) { const s = this.slots[this.i = (this.i + 1) % this.slots.length]; s.base.copy(matrix); s.size = size; s.life = life; s.t = 0; s.col.value.set(color); }
  update(dt) { for (const s of this.slots) { s.t += dt; const k = Math.min(1, s.t / s.life); s.mesh.visible = k < 1; if (k < 1) { s.k.value = k; const z = s.size * (0.15 + 0.85 * (1 - (1 - k) ** 3)); s.mesh.matrix.copy(s.base).multiply(this.S.makeScale(z, z, 1)); s.mesh.matrixWorldNeedsUpdate = true; } } }
}
