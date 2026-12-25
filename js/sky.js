// Gökyüzü ve deniz: palet uniform'ları + TSL gölgelendiricileri (WebGPU → WGSL, WebGL2 → GLSL).
import * as THREE from 'three/webgpu';
import { Fn, vec2, vec3, vec4, float, uniform, mix, sin, cos, fract, floor, dot, normalize, reflect, pow, max, abs, exp, clamp, positionLocal, positionWorld, cameraPosition, mx_noise_float, mx_fractal_noise_float, length, hash, varying, step, Discard } from 'three/tsl';
import { smoothstep } from './tsl-util.js';

const C = (h) => new THREE.Color(h);
export const PALETTES = {
  kizil: { // dead city under a wine-red sky: neutral light, so the cars keep their colours
    zenith: '#12040c', mid: '#5c0f20', horizon: '#c22238', sun: '#ffeadb', sunDir: [0.46, 0.62, -0.5], deep: '#1a0a12', shallow: '#4a1c2c',
    wave: 0.9, cloud: 0.4, cloudCol: '#c9688c', aurora: 0, stars: 0.12, fog: 0.00072, fill: 1.25, sunI: 3, env: 0.5, exposure: 1.06, land: true,
    deck: '#8a9088', deck2: '#646b64', seam: '#3c403c', mark: '#d8d8cc', kerb: ['#e0cf1c', '#8f7f0c'], glow: '#ffd23a', glowI: 1.2, rough: 0.82, rock: '#4a2a36', cap: '#7d5260', ruin: '#3d1c28', weather: 'mote', lamp: 2.2,
  },
  fener: {
    zenith: '#0f8f9e', mid: '#4fd0bd', horizon: '#ffd23f', sun: '#fff0cf', sunDir: [-0.62, 0.42, -0.66], deep: '#2b1f7a', shallow: '#3f6be0',
    wave: 0.55, cloud: 0.42, cloudCol: '#fff6d8', aurora: 0, stars: 0, fog: 0.00052, fill: 0.55, sunI: 4.6, env: 0.6, exposure: 0.92,
    planks: true, deck: '#e8823a', deck2: '#c9612a', seam: '#4a1f2e', mark: '#fff6e2', kerb: ['#fbf8ef', '#1546a0'], glow: '#ffe6a6', glowI: 0.9, rough: 0.62, rock: '#b56a8a', cap: '#f2c230', weather: 'mote', lamp: 1.2,
  },
  burun: {
    zenith: '#0a4a3c', mid: '#3f9a4c', horizon: '#e6dc4a', sun: '#d8dcae', sunDir: [0.75, 0.22, 0.3], deep: '#1a0f45', shallow: '#6b3fc0',
    wave: 2.3, cloud: 1, cloudCol: '#2f6b58', aurora: 0, stars: 0, fog: 0.0009, fill: 1.5, sunI: 1.7, env: 0.95, exposure: 1.1,
    deck: '#7a4fa8', deck2: '#653d92', seam: '#22103f', mark: '#ffc917', kerb: ['#ffc917', '#14181f'], glow: '#ffc24a', glowI: 2.2, rough: 0.34, rock: '#3f8f86', cap: '#c9d94a', weather: 'rain', lamp: 3.6,
  },
  kutup: {
    zenith: '#3a0a78', mid: '#d13a86', horizon: '#ffc2a0', sun: '#cfe0ff', sunDir: [-0.35, 0.5, -0.6], deep: '#0a2a6b', shallow: '#28b0c9',
    wave: 0.8, cloud: 0.16, cloudCol: '#ff8fb0', aurora: 1, stars: 1, fog: 0.0006, fill: 0.7, sunI: 1.9, env: 1.05, exposure: 1.1,
    deck: '#8fe0e6', deck2: '#6fc9d6', seam: '#1f4a8f', mark: '#6a2fb5', kerb: ['#fbf8ef', '#6a2fb5'], glow: '#9ffcf0', glowI: 2, rough: 0.3, rock: '#cfe6f2', cap: '#ffffff', weather: 'snow', lamp: 4.5,
  },
  derin: {
    zenith: '#0a1250', mid: '#1f5a9a', horizon: '#ff7a9a', sun: '#c9e8e0', sunDir: [-0.7, 0.34, 0.42], deep: '#021a2e', shallow: '#0f9a86', night: true,
    wave: 1.1, cloud: 0.62, cloudCol: '#3a2f86', aurora: 0, stars: 0.8, fog: 0.0009, fill: 0.9, sunI: 1.4, env: 0.95, exposure: 1.18, under: '#053c48',
    deck: '#5a5fc0', deck2: '#484ca8', seam: '#1a1650', mark: '#7dffe0', kerb: ['#fbf8ef', '#3a2f7a'], glow: '#7dffe0', glowI: 1.7, rough: 0.34, rock: '#59607a', cap: '#3d6a66', weather: 'rain', lamp: 3.4,
  },
};

/** Son turda ulaşılan hava: aradaki her şey bunlara doğru kayar */
const STORM = {
kizil: { zenith: '#070208', mid: '#38081a', horizon: '#8f1230', deep: '#0c0208', shallow: '#3a1424', cloudCol: '#7a2f55', wave: 1.9, cloud: 0.8, fog: 0.00105, sunI: 1.9, env: 0.45, fill: 1.1 },
  fener: { zenith: '#4a1550', mid: '#d1472e', horizon: '#ffb020', deep: '#1a1050', shallow: '#4a3fb0', cloudCol: '#7a2a4a', wave: 1.7, cloud: 0.86, fog: 0.00095, sunI: 3, env: 0.55, fill: 0.55 },
  burun: { zenith: '#061a2e', mid: '#0f5a52', horizon: '#b8c93a', cloudCol: '#123c44', deep: '#0c0630', shallow: '#4a2a9a', wave: 3.2, cloud: 1, fog: 0.0012, sunI: 0.9, env: 0.85, fill: 1.45 },
  kutup: { zenith: '#12033a', mid: '#6a1a9a', horizon: '#ff6a5a', cloudCol: '#a02a7a', wave: 1.7, cloud: 0.4, fog: 0.00115, aurora: 1.75, sunI: 1.3, env: 1, fill: 0.7 },
  derin: { zenith: '#04041a', mid: '#2a1a5a', horizon: '#c93a5a', cloudCol: '#1f1a4a', wave: 1.9, cloud: 0.96, fog: 0.0013, sunI: 0.7, env: 0.8, fill: 0.85 },
};
const cx = new THREE.Color();
/** k: 0..1 gerilim. Gökyüzü/deniz uniform'larını kaydırır, sahnenin kullanacağı değerleri döndürür. */
export function setMood(id, k) {
  const a = PALETTES[id], b = STORM[id], mixN = (n) => a[n] + ((b[n] ?? a[n]) - a[n]) * k; U.storm.value = k;
  for (const n of ['zenith', 'mid', 'horizon', 'deep', 'shallow', 'cloudCol']) U[n].value.set(a[n]).lerp(cx.set(b[n] ?? a[n]), k);
  for (const n of ['wave', 'cloud', 'aurora', 'fog']) U[n].value = mixN(n);
  return { horizon: U.horizon.value, fog: mixN('fog'), sunI: mixN('sunI'), env: mixN('env'), fill: mixN('fill') };
}

export const U = {
  time: uniform(0), zenith: uniform(C('#000')), mid: uniform(C('#000')), horizon: uniform(C('#000')), sun: uniform(C('#fff')), sunDir: uniform(new THREE.Vector3(0, 1, 0)),
  deep: uniform(C('#000')), shallow: uniform(C('#000')), wave: uniform(1), cloud: uniform(0), cloudCol: uniform(C('#fff')), aurora: uniform(0), stars: uniform(0), fog: uniform(0.001), flash: uniform(0), under: uniform(0), glow: uniform(0), storm: uniform(0),
};
export function setPalette(p) {
  for (const k of ['zenith', 'mid', 'horizon', 'sun', 'deep', 'shallow', 'cloudCol']) U[k].value.set(p[k]);
  for (const k of ['wave', 'cloud', 'aurora', 'stars', 'fog']) U[k].value = p[k];
  U.glow.value = p.night ? 1 : 0;
  U.sunDir.value.set(...p.sunDir).normalize();
}

const gradient = Fn(([d]) => {
  const y = clamp(d.y, 0, 1), c = mix(U.horizon, U.mid, smoothstep(0, 0.2, y)).toVar();
  c.assign(mix(c, U.zenith, smoothstep(0.12, 0.75, y)));
  const s = max(dot(d, U.sunDir), 0);
  return c.add(U.sun.mul(pow(s, 10).mul(0.32).add(pow(s, 90).mul(0.7)))).add(vec3(0.55, 0.62, 0.8).mul(U.flash));
});
const aurora = Fn(([d]) => {
  const y = max(d.y, 0.03), q = d.xz.div(y.add(0.22)), a = float(0).toVar(), t = U.time;
  const w = mx_noise_float(vec3(q.mul(0.55), t.mul(0.04))).mul(2.4);
  const b1 = sin(q.x.mul(1.1).add(w).add(t.mul(0.07))), b2 = sin(q.x.mul(0.7).sub(q.y.mul(0.35)).add(w.mul(1.4)).sub(t.mul(0.05)).add(2));
  const ray = mx_noise_float(vec2(q.x.mul(7).add(w.mul(3)), t.mul(0.25))).mul(0.35).add(0.75);
  const l1 = pow(max(float(1).sub(abs(b1)), 0), 4), l2 = pow(max(float(1).sub(abs(b2)), 0), 5);
  a.assign(smoothstep(0.03, 0.2, d.y).mul(float(1).sub(smoothstep(0.45, 0.95, d.y))).mul(ray));
  return vec3(0.12, 1, 0.62).mul(l1).add(vec3(0.75, 0.25, 0.95).mul(l2)).mul(a).mul(U.aurora).mul(1.15);
});

export function makeSky() {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
  m.colorNode = Fn(() => {
    const d = normalize(positionLocal).toVar(), c = gradient(d).toVar();
    const st = floor(d.mul(210)), h = hash(st.x.add(st.y.mul(157)).add(st.z.mul(311)).add(5000)), cell = length(fract(d.mul(210)).sub(0.5));
    c.addAssign(vec3(0.9, 0.95, 1).mul(step(0.9965, h)).mul(smoothstep(0.42, 0.05, cell)).mul(U.stars).mul(smoothstep(0.02, 0.3, d.y)).mul(2.2));
    c.addAssign(aurora(d));
    c.addAssign(U.sun.mul(smoothstep(0.99925, 0.99965, dot(d, U.sunDir))).mul(6).mul(float(1).sub(U.cloud.mul(0.8))));
    // bulutlar: rüzgâr yönünde uzayan bantlar
    const q = d.xz.div(max(d.y, 0.02).add(0.16)).mul(vec2(0.75, 1.7)).add(vec2(U.time.mul(0.012), 0));
    const n = mx_fractal_noise_float(vec3(q, U.time.mul(0.01)), 4, 2.1, 0.52, 1).mul(0.5).add(0.5);
    const cover = smoothstep(float(0.78).sub(U.cloud.mul(0.5)), float(0.92).sub(U.cloud.mul(0.24)), n).mul(smoothstep(0.015, 0.14, d.y));
    const lit = pow(max(dot(d, U.sunDir), 0), 4).mul(0.9).add(0.55).add(n.oneMinus().mul(0.55));
    return vec4(mix(c, U.cloudCol.mul(lit).add(vec3(0.7, 0.75, 0.95).mul(U.flash)), cover.mul(0.9)), 1);
  })();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(4200, 48, 24), m); sky.frustumCulled = false; sky.renderOrder = -10; return sky;
}
/** Ortam ışığı (IBL) için sade gökyüzü */
export function makeEnvScene() {
  const s = new THREE.Scene(), m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide });
  m.colorNode = Fn(() => { const d = normalize(positionLocal); return vec4(mix(U.deep.mul(0.8), gradient(d).add(aurora(d).mul(0.5)), smoothstep(-0.06, 0.05, d.y)), 1); })();
  s.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), m)); return s;
}

const WAVES = [[0.9, 0.44, 0.045, 1], [0.5, -0.86, 0.071, 0.62], [-0.77, 0.64, 0.113, 0.34], [0.2, 0.98, 0.19, 0.17]];
const RIPPLES = [[0.8, 0.6, 0.55, 0.055], [-0.6, 0.8, 0.83, 0.04], [0.1, -0.99, 1.45, 0.022], [0.95, -0.3, 2.3, 0.013]];
const G = 9.8;
/** JS tarafında da gereken dalga yüksekliği (tekneler, şamandıralar) */
export function waveHeight(x, z, t = U.time.value) {
  let h = 0; for (const [dx, dz, k, a] of WAVES) h += Math.sin((dx * x + dz * z) * k + t * Math.sqrt(G * k)) * a; return h * U.wave.value;
}
/** holes: denizin çizilmeyeceği kapsüller (tünelin suya girdiği yerler): [[ax,az,bx,bz],...] */
export function makeSea(detail = 1, holes = [], hr = 14) {
  // kameraya yapışık, uzaklaştıkça seyrelen kutupsal ağ
  const rings = Math.round(90 * detail), seg = Math.round(120 * detail), pos = [0, 0, 0], idx = [];
  for (let i = 1; i <= rings; i++) { const r = 2 * (Math.pow(2100, i / rings) - 0.0) ; for (let j = 0; j < seg; j++) { const a = j / seg * Math.PI * 2; pos.push(Math.cos(a) * r, 0, Math.sin(a) * r); } }
  for (let j = 0; j < seg; j++) idx.push(0, 1 + (j + 1) % seg, 1 + j);
  for (let i = 0; i < rings - 1; i++) for (let j = 0; j < seg; j++) { const a = 1 + i * seg + j, b = 1 + i * seg + (j + 1) % seg, c = a + seg, d = b + seg; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const m = new THREE.MeshBasicNodeMaterial({ fog: false, side: holes.length ? THREE.DoubleSide : THREE.FrontSide }), center = uniform(new THREE.Vector3());
  const height = (p) => WAVES.reduce((h, [dx, dz, k, a]) => h.add(sin(p.x.mul(dx * k).add(p.y.mul(dz * k)).add(U.time.mul(Math.sqrt(G * k)))).mul(a)), float(0)).mul(U.wave);
  const world = positionLocal.xz.add(center.xz), dist0 = length(positionLocal.xz), h0 = height(world).mul(float(1).sub(smoothstep(500, 1800, dist0)));
  m.positionNode = vec3(positionLocal.x, h0, positionLocal.z); const vH = varying(h0);
  m.colorNode = Fn(() => {
    const p = positionWorld.xz.toVar();
    for (const [ax, az, bx, bz] of holes) { const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz, h = clamp(p.x.sub(ax).mul(dx).add(p.y.sub(az).mul(dz)).div(L2), 0, 1); Discard(length(p.sub(vec2(h.mul(dx).add(ax), h.mul(dz).add(az)))).lessThan(hr)); }
    const far = length(p.sub(cameraPosition.xz)).toVar(), gx = float(0).toVar(), gz = float(0).toVar();
    for (const [dx, dz, k, a] of WAVES) { const c = cos(p.x.mul(dx * k).add(p.y.mul(dz * k)).add(U.time.mul(Math.sqrt(G * k)))).mul(a * k).mul(U.wave); gx.addAssign(c.mul(dx)); gz.addAssign(c.mul(dz)); }
    const near = exp(far.mul(-0.006)), chop = U.wave.mul(0.45).add(0.75);
    const warp = mx_noise_float(vec3(p.mul(0.06), U.time.mul(0.12))).mul(2.6).toVar();
    for (const [dx, dz, k, a] of RIPPLES) { const c = cos(p.x.mul(dx * k).add(p.y.mul(dz * k)).add(U.time.mul(Math.sqrt(G * k))).add(warp.mul(k).mul(3))).mul(a * 2.6 * k).mul(chop).mul(near); gx.addAssign(c.mul(dx)); gz.addAssign(c.mul(dz)); }
    const N = normalize(vec3(gx.negate(), 1, gz.negate())), V = normalize(cameraPosition.sub(positionWorld)), ndv = max(dot(N, V), 0);
    const F = pow(float(1).sub(ndv), 5).mul(0.94).add(0.03), r = reflect(V.negate(), N).toVar(); r.y.assign(abs(r.y)); r.assign(normalize(r));
    const body = mix(U.deep, U.shallow, clamp(vH.div(U.wave.mul(4).add(0.6)).add(0.32).add(warp.mul(0.05)), 0, 1).mul(0.75)).mul(U.sunDir.y.mul(0.7).add(0.7).add(U.flash));
    const spec = pow(max(dot(r, U.sunDir), 0), 260).mul(5).add(pow(max(dot(r, U.sunDir), 0), 28).mul(0.2));
    const c = mix(body, gradient(r), F).add(U.sun.mul(spec).mul(float(1).sub(U.cloud.mul(0.75)))).toVar();
    // köpük: dalga tepelerinde ve rüzgâr çizgilerinde
    const fn = mx_noise_float(vec3(p.mul(vec2(0.22, 0.5)), U.time.mul(0.35))).add(mx_noise_float(p.mul(1.1)).mul(0.5));
    const crest = smoothstep(0.55, 1.25, vH.div(U.wave.add(0.35)).add(fn.mul(0.75))).mul(exp(far.mul(-0.0022)));
    c.assign(mix(c, U.horizon.mul(0.45).add(0.4), crest.mul(smoothstep(0.05, 0.5, fn.add(0.25))).mul(0.8)));
    c.addAssign(vec3(0.1, 0.95, 0.75).mul(crest.mul(1.3).add(smoothstep(0.45, 1.1, fn).mul(exp(far.mul(-0.012))).mul(0.55))).mul(U.glow)); // yakamoz
    if (holes.length) { const sh = pow(max(mx_noise_float(vec3(p.mul(0.11), U.time.mul(0.5))).add(0.35), 0), 2.2); c.assign(mix(c, vec3(0.02, 0.22, 0.25).add(vec3(0.25, 0.75, 0.7).mul(sh)).mul(exp(far.mul(-0.011))).add(vec3(0.0015, 0.02, 0.027)), U.under)); }
    return vec4(mix(c, U.horizon.add(vec3(0.3, 0.34, 0.44).mul(U.flash)), float(1).sub(exp(pow(far.mul(U.fog).mul(0.95), 2).negate())).mul(U.under.oneMinus())), 1);
  })();
  const sea = new THREE.Mesh(g, m); sea.frustumCulled = false;
  sea.follow = (cam) => { center.value.set(cam.x, 0, cam.z); sea.position.set(cam.x, 0, cam.z); sea.updateMatrixWorld(); };
  return sea;
}
