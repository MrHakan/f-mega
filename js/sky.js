// Gökyüzü: palet uniform'ları + TSL gölgelendiricileri (WebGPU → WGSL, WebGL2 → GLSL).
import * as THREE from 'three/webgpu';
import { Fn, vec2, vec3, vec4, float, uniform, mix, sin, cos, fract, floor, dot, normalize, reflect, pow, max, abs, exp, clamp, positionLocal, positionWorld, cameraPosition, mx_noise_float, mx_fractal_noise_float, length, hash, varying, step, Discard, texture, If, log2, exp2, nodeObject } from 'three/tsl';
import { smoothstep } from './tsl-util.js';

const C = (h) => new THREE.Color(h);
export const PALETTES = {
  kizil: { // dead city under a wine-red sky: neutral light, so the cars keep their colours
    zenith: '#12040c', mid: '#5c0f20', horizon: '#c22238', sun: '#ffeadb', sunDir: [0.46, 0.62, -0.5], deep: '#1a0a12',
    cloud: 0.4, cloudCol: '#c9688c', aurora: 0, stars: 0.12, fog: 0.00072, fill: 1.25, sunI: 3, env: 0.5, exposure: 1.06,
    deck: '#8a9088', deck2: '#646b64', seam: '#3c403c', mark: '#d8d8cc', kerb: ['#e0cf1c', '#8f7f0c'], glow: '#ffd23a', glowI: 1.2, rough: 0.82, top: 'concrete', edge: 'drums', rock: '#4a2a36', cap: '#7d5260', ruin: '#3d1c28', weather: 'mote', lamp: 2.2,
  },
  fener: {
    zenith: '#0f8f9e', mid: '#4fd0bd', horizon: '#ffd23f', sun: '#fff0cf', sunDir: [-0.62, 0.42, -0.66], deep: '#7a3524',
    cloud: 0.42, cloudCol: '#fff6d8', aurora: 0, stars: 0, fog: 0.00052, fill: 0.55, sunI: 4.6, env: 0.6, exposure: 0.92,
    top: 'dust', edge: 'tyres', deck: '#b98a6c', deck2: '#8a5b45', seam: '#40211c', mark: '#fff6e2', kerb: ['#fbf8ef', '#d7462a'], glow: '#ffe6a6', glowI: 0.9, rough: 0.85, rock: '#b8523a', cap: '#f0a63c', weather: 'mote', lamp: 1.2,
  },
  burun: {
    zenith: '#0a4a3c', mid: '#3f9a4c', horizon: '#e6dc4a', sun: '#d8dcae', sunDir: [0.75, 0.22, 0.3], deep: '#1c3a34',
    cloud: 1, cloudCol: '#2f6b58', aurora: 0, stars: 0, fog: 0.0009, fill: 1.5, sunI: 1.7, env: 0.95, exposure: 1.1,
    top: 'tar', edge: 'blocks', deck: '#8a78a6', deck2: '#5f4c82', seam: '#22103f', mark: '#ffc917', kerb: ['#ffc917', '#14181f'], glow: '#ffc24a', glowI: 2.2, rough: 0.34, rock: '#3f8f86', cap: '#c9d94a', weather: 'rain', lamp: 3.6,
  },
  kutup: {
    zenith: '#3a0a78', mid: '#d13a86', horizon: '#ffc2a0', sun: '#cfe0ff', sunDir: [-0.35, 0.5, -0.6], deep: '#6a8fc0',
    cloud: 0.16, cloudCol: '#ff8fb0', aurora: 1, stars: 1, fog: 0.0006, fill: 0.7, sunI: 1.9, env: 1.05, exposure: 1.1,
    top: 'snow', edge: 'snow', neon: 0.12, deck: '#8fe0e6', deck2: '#6fc9d6', seam: '#1f4a8f', mark: '#6a2fb5', kerb: ['#fbf8ef', '#6a2fb5'], glow: '#9ffcf0', glowI: 2, rough: 0.3, rock: '#cfe6f2', cap: '#ffffff', weather: 'snow', lamp: 4.5,
  },
  derin: {
    zenith: '#0a1250', mid: '#1f5a9a', horizon: '#ff7a9a', sun: '#c9e8e0', sunDir: [-0.7, 0.34, 0.42], deep: '#0c1230',
    cloud: 0.62, cloudCol: '#3a2f86', aurora: 0, stars: 0.8, fog: 0.0009, fill: 0.9, sunI: 1.4, env: 0.95, exposure: 1.18, under: '#1a1038',
    top: 'plate', edge: 'plates', neon: 1, deck: '#5a5fc0', deck2: '#484ca8', seam: '#1a1650', mark: '#7dffe0', kerb: ['#fbf8ef', '#3a2f7a'], glow: '#7dffe0', glowI: 1.7, rough: 0.34, rock: '#59607a', cap: '#3d6a66', weather: 'rain', lamp: 3.4,
  },
};

/** Son turda ulaşılan hava: aradaki her şey bunlara doğru kayar */
const STORM = {
  kizil: { zenith: '#070208', mid: '#38081a', horizon: '#8f1230', deep: '#0c0208', cloudCol: '#7a2f55', cloud: 0.8, fog: 0.00105, sunI: 1.9, env: 0.45, fill: 1.1 },
  fener: { zenith: '#4a1550', mid: '#d1472e', horizon: '#ffb020', deep: '#4a1a18', cloudCol: '#7a2a4a', cloud: 0.86, fog: 0.00095, sunI: 3, env: 0.55, fill: 0.55 },
  burun: { zenith: '#061a2e', mid: '#0f5a52', horizon: '#b8c93a', cloudCol: '#123c44', deep: '#0e2420', cloud: 1, fog: 0.0012, sunI: 0.9, env: 0.85, fill: 1.45 },
  kutup: { zenith: '#12033a', mid: '#6a1a9a', horizon: '#ff6a5a', cloudCol: '#a02a7a', cloud: 0.4, fog: 0.00115, aurora: 1.75, sunI: 1.3, env: 1, fill: 0.7 },
  derin: { zenith: '#04041a', mid: '#2a1a5a', horizon: '#c93a5a', cloudCol: '#1f1a4a', cloud: 0.96, fog: 0.0013, sunI: 0.7, env: 0.8, fill: 0.85 },
};
const cx = new THREE.Color();
/** k: 0..1 gerilim. Gökyüzü uniform'larını kaydırır, sahnenin kullanacağı değerleri döndürür. */
export function setMood(id, k) {
  const a = PALETTES[id], b = STORM[id], mixN = (n) => a[n] + ((b[n] ?? a[n]) - a[n]) * k; U.storm.value = k;
  for (const n of ['zenith', 'mid', 'horizon', 'deep', 'cloudCol']) U[n].value.set(a[n]).lerp(cx.set(b[n] ?? a[n]), k);
  for (const n of ['cloud', 'aurora', 'fog']) U[n].value = mixN(n);
  return { horizon: U.horizon.value, fog: mixN('fog'), sunI: mixN('sunI'), env: mixN('env'), fill: mixN('fill') };
}

export const U = {
  time: uniform(0), zenith: uniform(C('#000')), mid: uniform(C('#000')), horizon: uniform(C('#000')), sun: uniform(C('#fff')), sunDir: uniform(new THREE.Vector3(0, 1, 0)),
  deep: uniform(C('#000')), cloud: uniform(0), cloudCol: uniform(C('#fff')), aurora: uniform(0), stars: uniform(0), fog: uniform(0.001), flash: uniform(0), under: uniform(0), storm: uniform(0),
};
export function setPalette(p) {
  for (const k of ['zenith', 'mid', 'horizon', 'sun', 'deep', 'cloudCol']) U[k].value.set(p[k]);
  for (const k of ['cloud', 'aurora', 'stars', 'fog']) U[k].value = p[k];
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
/** Soft light from the sky, read from the map PMREMGenerator makes. It gives what scene.environment gives, but three.js writes that lookup out in full, two or three times in every material,
 *  and building a shader took twice as long for it. Here the sums are two functions that are written once for all shaders. (Such a function must not use uniforms or textures: its text is kept.) */
export function skyLight(map) {
  const h = map.image.height, top = Math.log2(h) - 2, side = 2 ** top, inputs = (l) => l.map(([name, type]) => ({ name, type })), line = (r, a, b, u, v) => r.sub(a).mul((v - u) / (b - a)).add(u);
  const level = Fn(([r]) => { // how blurred a copy of the sky a rough surface sees
    const m = log2(r.mul(1.16)).mul(-2).toVar();
    If(r.greaterThanEqual(0.8), () => { m.assign(line(r, 1, 0.8, -2, -1)); }).ElseIf(r.greaterThanEqual(0.4), () => { m.assign(line(r, 0.8, 0.4, -1, 2)); }).ElseIf(r.greaterThanEqual(0.305), () => { m.assign(line(r, 0.4, 0.305, 2, 3)); }).ElseIf(r.greaterThanEqual(0.21), () => { m.assign(line(r, 0.305, 0.21, 3, 4)); });
    return clamp(m, -2, top);
  }).setLayout({ name: 'skyLevel', type: 'float', inputs: inputs([['r', 'float']]) });
  const spot = Fn(([d, l]) => { // where that direction is in that copy: six sides in two rows of three
    const a = abs(d).toVar(), q = vec2(0).toVar(), face = float(0).toVar();
    If(a.x.greaterThan(a.z).and(a.x.greaterThan(a.y)), () => { const on = step(0, d.x); face.assign(mix(float(3), float(0), on)); q.assign(vec2(mix(d.z.negate(), d.z, on), d.y).div(a.x)); })
      .ElseIf(a.z.greaterThanEqual(a.x).and(a.z.greaterThan(a.y)), () => { const on = step(0, d.z); face.assign(mix(float(5), float(2), on)); q.assign(vec2(mix(d.x, d.x.negate(), on), d.y).div(a.z)); })
      .Else(() => { const on = step(0, d.y); face.assign(mix(float(4), float(1), on)); q.assign(vec2(d.x.negate(), mix(d.z, d.z.negate(), on)).div(a.y)); });
    const size = exp2(max(l, 4)).toVar(), low = step(2.5, face).toVar();
    return q.mul(0.5).add(0.5).mul(size.sub(2)).add(1).add(vec2(face.sub(low.mul(3)).mul(size).add(max(float(4).sub(l), 0).mul(48)), low.mul(size).add(float(side).sub(size).mul(4)))).div(vec2(3 * Math.max(side, 112), h));
  }).setLayout({ name: 'skySpot', type: 'vec2', inputs: inputs([['d', 'vec3'], ['l', 'float']]) });
  return nodeObject(new (class extends THREE.Node {
    constructor() { super('vec3'); }
    setup({ context }) { const v = context.getUV(this), d = vec3(v.x, v.y.negate(), v.z).toVar(), l = level(context.getTextureLevel(this)).toVar(), at = (k) => texture(map, spot(d, k), 0).rgb, l0 = floor(l).toVar(); return mix(at(l0), at(l0.add(1)), l.sub(l0)); }
  })());
}
/** Ortam ışığı (IBL) için sade gökyüzü */
export function makeEnvScene() {
  const s = new THREE.Scene(), m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide });
  m.colorNode = Fn(() => { const d = normalize(positionLocal); return vec4(mix(U.deep.mul(0.8), gradient(d).add(aurora(d).mul(0.5)), smoothstep(-0.06, 0.05, d.y)), 1); })();
  s.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), m)); return s;
}
