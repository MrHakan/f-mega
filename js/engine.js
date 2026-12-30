// Görüntü hattı: WebGPU (yoksa WebGL2) → HDR hedef (bölünmüş ekran) → hız bulanıklığı + bloom + ton eşleme.
import * as THREE from 'three/webgpu';
import { floor, hash, Fn, vec2, vec3, vec4, float, uniform, texture, uv, mix, step, length, dot, max, screenCoordinate, fract, sin } from 'three/tsl';
import { smoothstep } from './tsl-util.js';
import { SCENE_MRT } from './ink.js';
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
    // both halves of a split screen use one list of lights: shaders are kept per list, so the second player needs none of their own
    const L = this.r.lighting, get = L.getNode.bind(L); L.getNode = (scene, camera) => get(scene, camera.userData.first || camera);
    this.backend = this.r.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';
    this.r.toneMapping = THREE.ACESFilmicToneMapping; this.r.shadowMap.enabled = this.q.shadow > 0; this.r.shadowMap.type = THREE.PCFSoftShadowMap;
    const target = () => { const t = new THREE.RenderTarget(4, 4, { type: THREE.HalfFloatType, samples: this.q.msaa, depthBuffer: true, count: 2 }); t.textures[0].name = 'output'; t.textures[1].name = 'ink'; return t; };
    this.rt = target(); this.speck = target(); // speck: where shaders are tried out, see warm()
    this.fx = { split: uniform(0), blurA: uniform(0), blurB: uniform(0), fadeA: uniform(0), fadeB: uniform(0), lineA: uniform(0), lineB: uniform(0), asp: uniform(1.7), tick: uniform(0), mood: uniform(0), wetA: uniform(0), wetB: uniform(0), ink: uniform(1), res: uniform(new THREE.Vector2(1280, 720)), hitA: uniform(0), hitB: uniform(0), focusA: uniform(0), focusB: uniform(0) };
    this.post = new THREE.PostProcessing(this.r); this.compose();
  }
  compose() {
    const T = texture(this.rt.textures[0]), I = texture(this.rt.textures[1]), F = this.fx, INK = vec3(0.012, 0.01, 0.032), LUM = vec3(0.25, 0.62, 0.13), N = this.q.bloom ? 10 : 5;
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
      // --- mürekkep: düz tonlar, tarama, kontur
      const sc = F.res.y.div(900).max(0.8), px = vec2(sc.mul(1.7)).div(F.res), q8 = floor(F.tick.mul(9)), scr = screenCoordinate.xy.div(sc);
      const pw = p.add(vec2(sin(p.y.mul(38).add(q8.mul(2.1))), sin(p.x.mul(44).add(q8.mul(1.7)))).mul(px).mul(0.55)); // çizgi elde titrer
      const i0 = I.sample(pw), iL = I.sample(pw.sub(vec2(px.x, 0))), iR = I.sample(pw.add(vec2(px.x, 0))), iU = I.sample(pw.add(vec2(0, px.y))), iD = I.sample(pw.sub(vec2(0, px.y)));
      const zn = i0.x.min(iL.x).min(iR.x).min(iU.x).min(iD.x).max(0.4), wt = i0.w.max(iL.w).max(iR.w).max(iU.w).max(iD.w).clamp(0, 1), cw = i0.w.clamp(0, 1).toVar();
      const fat = smoothstep(0.9, 0.98, wt), lap = iL.x.add(iR.x).sub(i0.x.mul(2)).abs().add(iU.x.add(iD.x).sub(i0.x.mul(2)).abs()).div(zn), nd = length(iL.yz.sub(iR.yz)).add(length(iU.yz.sub(iD.yz)));
      const edge = smoothstep(0.05, 0.16, lap).max(smoothstep(0.5, 1, nd).mul(0.85)).mul(wt.mul(fat.mul(0.35).add(0.65))).mul(zn.mul(-0.0032).exp()).mul(float(1).sub(amt.mul(r).mul(5)).clamp(0.15, 1));
      o.assign(mix(o, o.mul(1.32).add(vec3(0.012, 0.012, 0.03)), F.ink)); const L0 = dot(o, LUM).max(0.0001).toVar(), tn = L0.div(L0.add(0.42)).toVar(), bx = tn.mul(5.2), tb = floor(bx).add(smoothstep(0.4, 0.6, fract(bx))).div(5.2).clamp(0.02, 0.93), Lb = tb.mul(0.42).div(tb.oneMinus());
      const flatC = o.mul(Lb.div(L0)), sat = mix(vec3(Lb), flatC, 1.42).max(0), shade = smoothstep(0.3, 0.07, tn).mul(cw).toVar();
      o.assign(mix(o, sat, F.ink.mul(cw.mul(0.3).add(0.55))));
      const ln = (a, b, per, k) => { const u = scr.x.mul(a).add(scr.y.mul(b)).div(per), wv = sin(scr.x.mul(b).sub(scr.y.mul(a)).mul(0.045)).mul(0.12), f = fract(u.add(wv)).sub(0.5).abs(), wd = k.mul(0.36); return float(1).sub(smoothstep(wd.mul(0.55), wd.add(0.06), f)).mul(step(0.03, k)); };
      const hat = ln(0.72, 0.7, 7.5, shade).mul(0.8).max(ln(-0.6, 0.8, 8.5, shade.sub(0.62).max(0).mul(2)).mul(0.7));
      o.assign(mix(o, INK, hat.mul(F.ink)));
      // gökyüzünde ve uzakta matbaa noktaları
      const rs = vec2(scr.x.mul(0.86).add(scr.y.mul(0.5)), scr.y.mul(0.86).sub(scr.x.mul(0.5))).div(9), dotD = length(fract(rs).sub(0.5)), tone = smoothstep(0.75, 0.25, tn).mul(0.42).add(0.06);
      o.mulAssign(float(1).sub(float(1).sub(smoothstep(tone.sub(0.05), tone.add(0.05), dotD)).mul(cw.oneMinus()).mul(0.2).mul(F.ink)));
      o.assign(mix(o, INK, edge.mul(F.ink)));
      // hız: kenarlarda renk saçılması ve kayan ışın çizgileri
      const spd = mix(F.lineA, F.lineB, right), off = d.mul(spd).mul(r).mul(0.022), ca = spd.mul(0.75).clamp(0, 0.75);
      o.r.assign(mix(o.r, T.sample(p.add(off)).r, ca.mul(smoothstep(0.25, 0.8, r)).mul(F.ink.mul(0.6).oneMinus()))); o.b.assign(mix(o.b, T.sample(p.sub(off)).b, ca.mul(smoothstep(0.25, 0.8, r)).mul(F.ink.mul(0.6).oneMinus())));
      const an = d.y.atan(d.x.mul(F.asp)).mul(34).add(200), seg = floor(an), h = hash(seg.add(floor(F.tick.mul(20)).mul(131))), h2 = hash(seg.mul(7).add(floor(F.tick.mul(20)).mul(57)).add(9000));
      const ray = step(0.72, h).mul(smoothstep(0.5, 0.12, fract(an).sub(0.5).abs())).mul(smoothstep(h2.mul(0.35).add(0.42), 1.25, r));
      o.addAssign(vec3(0.75, 0.9, 1).mul(ray).mul(spd).mul(0.85));
      // odak çizgileri: kenardan merkeze sivrilen mürekkep kamaları + darbe karesi
      const foc = mix(F.focusA, F.focusB, right), hit = mix(F.hitA, F.hitB, right), a2 = d.y.atan(d.x.mul(F.asp)).mul(13).add(200), s2 = floor(a2), h3 = hash(s2.mul(3).add(floor(F.tick.mul(14)).mul(37)).add(70)), h4 = hash(s2.mul(11).add(floor(F.tick.mul(14)).mul(91)).add(4000));
      const from = h3.mul(0.2).add(0.3).add(foc.oneMinus().mul(0.5)), wide = r.sub(from).mul(2.7).clamp(0, 1).mul(h4.mul(0.7).add(0.3)), wedge = step(fract(a2).sub(0.5).abs().mul(2), wide).mul(step(0.01, foc)).mul(step(0.28, h4));
      const tn2 = dot(o, LUM).div(dot(o, LUM).add(0.42)), two = mix(INK, mix(vec3(0.95, 0.1, 0.09), vec3(1.7, 1.15, 0.12), step(0.46, tn2)), step(0.24, tn2)); o.assign(mix(o, mix(two, INK, edge), step(0.02, hit)));
      o.assign(mix(o, INK, wedge));
      o.assign(mix(o, vec3(0.9, 0.95, 1), mix(F.fadeA, F.fadeB, right)));
      const seam = smoothstep(0.0022, 0.0014, p.x.sub(0.5).abs()).mul(F.split); return vec4(mix(o, vec3(0.93, 0.9, 0.82), seam), 1);
    })();
    let out = scene; if (this.q.bloom) { this.bloom = bloom(T, 0.17, 0.45, 1.35); out = scene.add(this.bloom); }
    this.post.outputNode = out; this.post.needsUpdate = true;
  }
  resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight, pr = Math.min(devicePixelRatio || 1, 2) * Math.min(1, this.q.px) * this.scale, cap = Math.min(pr, this.q.px * 1.4);
    const px = Math.max(0.35, cap), W = Math.max(2, Math.floor(w * px / 2) * 2), H = Math.max(2, Math.floor(h * px));
    if (!this.rt || (this.W === W && this.H === H)) return; // no rt: turned while loading, main.js sizes it again once ready
    this.W = W; this.H = H; this.r.setPixelRatio(1); this.r.setSize(W, H, false); this.rt.setSize(W, H); this.fx.res.value.set(W, H);
  }
  /** Runs fn as if nothing but these meshes and the lights were in the scene, in view or not, on a target of a few pixels. Their world matrices must be up to date. */
  alone(scene, meshes, shade, fn) {
    const { r } = this, all = scene.children, lights = all.filter((o) => o.isLight), was = meshes.map((m) => [m, m.visible, m.frustumCulled]), auto = lights.map((l) => l.shadow?.autoUpdate);
    try { scene.children = [...lights, ...meshes]; for (const m of meshes) { m.visible = true; m.frustumCulled = false; } for (const l of lights) if (l.shadow) l.shadow.autoUpdate = shade; r.setMRT(SCENE_MRT); r.setRenderTarget(this.speck); return fn(r); } finally { r.setRenderTarget(null); r.setMRT(null); scene.children = all; for (const [m, v, f] of was) { m.visible = v; m.frustumCulled = f; } lights.forEach((l, i) => { if (l.shadow) l.shadow.autoUpdate = auto[i]; }); }
  }
  /** The shaders of the last step, from the drawn scene to the screen. They need no scene, so they can be made at once, next to everything else */
  prime() {
    const { r, post } = this, tone = r.toneMapping, space = r.outputColorSpace; post._update(); r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.ColorManagement.workingColorSpace;
    try { return r.compileAsync(post._quadMesh, post._quadMesh.camera); } finally { r.toneMapping = tone; r.outputColorSpace = space; }
  }
  /** Gets meshes ready for this camera before anyone sees them. First the shaders and buffers, then the shadow pass: the graphics card works on those while we go on, and `gpu` collects the promises. A generator, see jobs.js */
  *warm(scene, camera, meshes, gpu) {
    const seen = new Set(), compile = (l, shade) => { if (l.length) gpu.push(this.alone(scene, l, shade, (r) => r.compileAsync(scene, camera))); }; let lot = [];
    for (const m of meshes) { const fresh = !seen.has(m.material); if (fresh && lot.length) { compile(lot, false); lot = []; yield; } seen.add(m.material); lot.push(m); if (fresh || lot.length > 7) { compile(lot, false); lot = []; yield; } }
    compile(lot, false); yield; const cast = meshes.filter((m) => m.castShadow), floor = meshes.find((m) => m.receiveShadow); // the shadow pass only runs for something that receives shadows
    if (floor && this.q.shadow) for (let i = 0; i < cast.length; i += 24) { compile([floor, ...cast.slice(i, i + 24)], true); yield; }
  }
  /** Once those are done, one tiny draw, because some drivers only finish a shader when it is used */
  *prove(scene, camera, meshes, gpu) {
    yield Promise.all(gpu); for (let i = 0; i < meshes.length; i += 32) { this.alone(scene, meshes.slice(i, i + 32), false, (r) => r.render(scene, camera)); yield; }
    yield this.idle(); // or the first real picture would have to wait for all that
  }
  /** Resolves when the graphics card has caught up, or after a second and a half: a slow card must not keep the player waiting */
  idle() { return Promise.race([this.r.backend.device?.queue.onSubmittedWorkDone(), new Promise((ok) => setTimeout(ok, 1500))]); }
  /** views: [{camera, before()}] */
  render(scene, views) {
    const { r, rt, W, H } = this, n = views.length; this.fx.split.value = n > 1 ? 1 : 0;
    this.fx.asp.value = (n > 1 ? W / 2 : W) / H; r.setMRT(SCENE_MRT); r.setRenderTarget(rt); r.autoClear = true;
    views.forEach((v, i) => {
      const w = n > 1 ? W / 2 : W; rt.scissorTest = n > 1; rt.viewport.set(i * w, 0, w, H); rt.scissor.set(i * w, 0, w, H);
      v.camera.aspect = w / H; v.camera.updateProjectionMatrix(); v.before?.(); r.autoClear = i === 0; r.render(scene, v.camera);
    });
    r.setMRT(null); r.setRenderTarget(null); r.autoClear = true; rt.scissorTest = false; rt.viewport.set(0, 0, W, H); this.post.render();
  }
}
