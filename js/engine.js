// Görüntü hattı: WebGPU (yoksa WebGL2) → HDR hedef (bölünmüş ekran) → hız bulanıklığı + bloom + ton eşleme.
import * as THREE from 'three/webgpu';
import { floor, hash, Fn, vec2, vec3, vec4, float, uniform, texture, uv, mix, step, length, dot, max, screenCoordinate, fract, sin } from 'three/tsl';
import { smoothstep } from './tsl-util.js';
import { bloom } from '../vendor/BloomNode.js';

export const QUALITY = {
  high: { px: 1.5, msaa: 4, bloom: true, shadow: 2048, detail: 1.25, weather: 1 },
  balanced: { px: 1, msaa: 4, bloom: true, shadow: 1024, detail: 1, weather: 0.7 },
  light: { px: 0.7, msaa: 0, bloom: false, shadow: 0, detail: 0.6, weather: 0.35 },
};
export class Engine {
  constructor(canvas) { this.canvas = canvas; this.scale = 1; }
  async init(quality, { webgl = false } = {}) {
    this.q = QUALITY[quality];
    this.r = new THREE.WebGPURenderer({ canvas: this.canvas, antialias: false, forceWebGL: webgl, powerPreference: 'high-performance' });
    await this.r.init();
    this.backend = this.r.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';
    this.r.toneMapping = THREE.ACESFilmicToneMapping; this.r.shadowMap.enabled = this.q.shadow > 0; this.r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.rt = new THREE.RenderTarget(4, 4, { type: THREE.HalfFloatType, samples: this.q.msaa, depthBuffer: true });
    this.fx = { split: uniform(0), blurA: uniform(0), blurB: uniform(0), fadeA: uniform(0), fadeB: uniform(0), lineA: uniform(0), lineB: uniform(0), asp: uniform(1.7), tick: uniform(0), mood: uniform(0), wetA: uniform(0), wetB: uniform(0) };
    this.post = new THREE.PostProcessing(this.r); this.compose();
  }
  compose() {
    const T = texture(this.rt.texture), F = this.fx, N = this.q.bloom ? 10 : 5;
    const scene = Fn(() => {
      const p = uv().toVar(), right = F.split.mul(step(0.5, p.x)).toVar(), wet = mix(F.wetA, F.wetB, right), glint = float(0).toVar();
      if (this.q.bloom) for (const [n, rate, seed] of [[5, 0.13, 11], [9, 0.21, 900]]) { // mercekteki damlalar
        const q = p.mul(vec2(F.asp.mul(n).mul(F.split.add(1)), n)), id = floor(q), h = hash(id.x.mul(57).add(id.y.mul(131)).add(seed)), h2 = hash(id.x.mul(17).add(id.y.mul(311)).add(seed + 77)), life = fract(F.tick.mul(rate).add(h));
        const c = vec2(h.sub(0.5), h2.sub(0.5)).mul(0.5).add(vec2(0, life.mul(-0.22))), dd = fract(q).sub(0.5).sub(c), rad = life.oneMinus().mul(0.2).mul(step(0.58, h2)).add(0.001), m = float(1).sub(smoothstep(rad.mul(0.35), rad, length(dd.mul(vec2(1, 0.78))))).mul(wet);
        p.subAssign(dd.mul(m).mul(1.7 / n).div(vec2(F.asp.mul(F.split.add(1)), 1))); glint.addAssign(m.mul(smoothstep(0.02, 0.12, dd.y)).mul(0.035));
      }
      const hw = mix(float(1), float(0.5), F.split), ctr = vec2(mix(float(0.5), mix(float(0.25), float(0.75), right), F.split), 0.56);
      const d = p.sub(ctr), amt = mix(F.blurA, F.blurB, right), r = length(d.div(vec2(hw, 1))), st = d.mul(amt).mul(smoothstep(0.12, 0.75, r)).mul(-1 / N);
      const j = fract(sin(dot(screenCoordinate.xy, vec2(12.9898, 78.233))).mul(43758.5453)), c = vec3(0).toVar();
      for (let i = 0; i < N; i++) c.addAssign(T.sample(p.add(st.mul(float(i).add(j)))).rgb);
      const o = c.div(N).toVar(); o.mulAssign(float(1).sub(smoothstep(mix(float(0.55), float(0.38), F.mood), 1.15, r).mul(F.mood.mul(0.34).add(0.3)))); o.assign(mix(o, vec3(dot(o, vec3(0.25, 0.6, 0.15))), F.mood.mul(0.2))); o.addAssign(glint);
      // hız: kenarlarda renk saçılması ve kayan ışın çizgileri
      const spd = mix(F.lineA, F.lineB, right), off = d.mul(spd).mul(r).mul(0.022), ca = spd.mul(0.75).clamp(0, 0.75);
      o.r.assign(mix(o.r, T.sample(p.add(off)).r, ca.mul(smoothstep(0.25, 0.8, r)))); o.b.assign(mix(o.b, T.sample(p.sub(off)).b, ca.mul(smoothstep(0.25, 0.8, r))));
      const an = d.y.atan(d.x.mul(F.asp)).mul(34).add(200), seg = floor(an), h = hash(seg.add(floor(F.tick.mul(20)).mul(131))), h2 = hash(seg.mul(7).add(floor(F.tick.mul(20)).mul(57)).add(9000));
      const ray = step(0.72, h).mul(smoothstep(0.5, 0.12, fract(an).sub(0.5).abs())).mul(smoothstep(h2.mul(0.35).add(0.42), 1.25, r));
      o.addAssign(vec3(0.75, 0.9, 1).mul(ray).mul(spd).mul(0.85));
      o.assign(mix(o, vec3(0.9, 0.95, 1), mix(F.fadeA, F.fadeB, right)));
      const seam = smoothstep(0.0022, 0.0014, p.x.sub(0.5).abs()).mul(F.split); return vec4(mix(o, vec3(0.93, 0.9, 0.82), seam), 1);
    })();
    let out = scene; if (this.q.bloom) { this.bloom = bloom(T, 0.26, 0.5, 1.25); out = scene.add(this.bloom); }
    this.post.outputNode = out; this.post.needsUpdate = true;
  }
  resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight, pr = Math.min(devicePixelRatio || 1, 2) * Math.min(1, this.q.px) * this.scale, cap = Math.min(pr, this.q.px * 1.4);
    const px = Math.max(0.35, cap), W = Math.max(2, Math.floor(w * px / 2) * 2), H = Math.max(2, Math.floor(h * px));
    if (this.W === W && this.H === H) return; this.W = W; this.H = H; this.r.setPixelRatio(1); this.r.setSize(W, H, false); this.rt.setSize(W, H);
  }
  /** views: [{camera, before()}] */
  render(scene, views) {
    const { r, rt, W, H } = this, n = views.length; this.fx.split.value = n > 1 ? 1 : 0;
    this.fx.asp.value = (n > 1 ? W / 2 : W) / H; r.setRenderTarget(rt); r.autoClear = true;
    views.forEach((v, i) => {
      const w = n > 1 ? W / 2 : W; rt.scissorTest = n > 1; rt.viewport.set(i * w, 0, w, H); rt.scissor.set(i * w, 0, w, H);
      v.camera.aspect = w / H; v.camera.updateProjectionMatrix(); v.before?.(); r.autoClear = i === 0; r.render(scene, v.camera);
    });
    r.setRenderTarget(null); r.autoClear = true; rt.scissorTest = false; rt.viewport.set(0, 0, W, H); this.post.render();
  }
}
