import * as THREE from 'three/webgpu';
import { TITLE } from './config.js';
import { t as T, setLang, lang, LANGS, NAMES } from './i18n.js';
import { TRACKS, Track, clamp, lerp, TUBE_W } from './track.js';
import { CRAFTS, LEVELS, WHIRL, Racer, Pilot, Race } from './sim.js';
import { Engine, QUALITY } from './engine.js';
import { PALETTES, setPalette, setMood, makeSky, makeEnvScene, skyLight, U } from './sky.js';
import { buildRoad, toWorld, frameMatrix } from './road.js';
import { buildWorld } from './world.js';
import { heights } from './land.js';
import { buildCraft, twin, JET } from './crafts.js';
import { Particles, Trail, Storm, Rings, makeWeather } from './fx.js';
import { audio, intro } from './intro.js';
import { Input } from './input.js';
import { portrait, bust, preload } from './pilots.js';
import { inkify } from './ink.js';
import { Jobs } from './jobs.js';

const $ = (id) => document.getElementById(id), body = document.body, Q = new URLSearchParams(location.search);
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('fmini.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('fmini.' + k, JSON.stringify(v)); } catch {} } };
const coarse = matchMedia('(pointer:coarse)').matches, upright = matchMedia('(pointer:coarse) and (orientation:portrait)'); // the game is played sideways: css/style.css shows #turn on the same query
const opt = { quality: coarse ? 'balanced' : 'high', music: 0.6, sfx: 0.8, cine: true, chat: true, ink: true, calm: matchMedia('(prefers-reduced-motion:reduce)').matches, ...store.get('opt', {}) };
if (LANGS[Q.get('lang')]) opt.lang = Q.get('lang'); if (!LANGS[opt.lang]) opt.lang = (navigator.language || 'en').startsWith('ja') ? 'ja' : 'en'; let relabel = () => {};
if (QUALITY[Q.get('gfx')]) opt.quality = Q.get('gfx');
const pick = { mode: 'duel', track: 'kizil', level: 'kaptan', craft: ['yengec', 'vatoz'], ...store.get('pick2', {}) };
const KMH = 3.6 * 1.5, fmt = (t) => (t == null || !isFinite(t) ? '–' : `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`);

const eng = new Engine($('gl')), input = new Input(), scene = new THREE.Scene();
let state = 'load', track, pal, stage, sky, sun, envScene, pmrem, envMap = null, parts, storm, rings, race = null, pilots = [], ghost = null, tape = null, clock = 0, paused = false, shakeAll = 0;
const glim = new THREE.PointLight('#ffb48a', 0, 16, 1.4), beam = new THREE.SpotLight('#fff0cf', 0, 190, 0.42, 0.7, 1), covered = (s) => track.zone('tunnel', s) || track.curl(s) > 0;
const fill = new THREE.AmbientLight('#ffe8cc', 0.5), rigs = [{}, {}], slots = [null, null, null];
audio.setVol({ music: opt.music, sfx: opt.sfx });
// Two sets of cameras: three.js keeps the shaders of each camera, so going from a track with a dark pipe (two more lamps, on layer 1) to one without compiles nothing again
glim.layers.set(1); beam.layers.set(1);
const lenses = [false, true].map((pipe) => [0, 1].map(() => { const c = new THREE.PerspectiveCamera(66, 1, 0.35, 9000); if (pipe) c.layers.enable(1); return c; })), cams = [...lenses[0]]; for (const [a, b] of lenses) b.userData.first = a;

/** ?times shows on the title how long each part of the start took, and later how long every picked track took: one line to copy into a report */
const laps = Q.has('times') ? [] : null, lap = (name) => laps?.push(`${name} ${Math.round(performance.now())}`);
if (laps) { let was = performance.now(), gap = 0; const beat = () => { const t = performance.now(); gap = Math.max(gap, t - was); was = t; requestAnimationFrame(beat); }; beat(); laps.gap = () => { const g = Math.round(gap); gap = 0; return `longest frame ${g}`; }; }
function showLaps() {
  if (!laps) return; const gpu = eng.r.backend.device?.adapterInfo, kb = Math.round(performance.getEntriesByType('resource').reduce((n, r) => n + (r.transferSize || 0), 0) / 1024), el = $('times') || body.appendChild(Object.assign(document.createElement('pre'), { id: 'times' }));
  el.textContent = `${eng.backend} ${[gpu?.vendor, gpu?.architecture].filter(Boolean).join(' ')} | ${eng.W}x${eng.H} ${opt.quality} | ${kb} KB fetched | ms: ${laps.join(', ')}`;
}

/* ---------- sahne ---------- */
// Tracks and cars are built once and kept. Tracks are built in small steps while the menus run (jobs.js), and shown when every shader is ready.
const jobs = new Jobs(), stages = new Map(), failed = new Set(), air = new Map(), fleet = new Map(), warm = new WeakMap();
const meshes = (l) => { const o = []; for (const q of l) if (q) { q.updateMatrixWorld(true); q.traverse((m) => { if (m.isMesh) o.push(m); }); } return o; };
function weather(kind) { if (!air.has(kind)) { const w = makeWeather(kind, eng.q.weather); inkify(w, 0.85); air.set(kind, w); } return air.get(kind); }
/** What player `eye` can see on this track and has not been compiled yet */
function news(st, eye) {
  const cam = st.cams[eye]; if (!warm.has(cam)) warm.set(cam, new WeakSet()); const done = warm.get(cam);
  return meshes([st.root, st.weather, st.rain, sky, parts.mesh, storm.group, rings.group, ...[...fleet.values()].flat().flatMap((c) => [c.g, c.g.userData.shadow, ...c.trails.map((t) => t.mesh)])]).filter((m) => !done.has(m));
}
/** Compiles all of that, in one or more goes: things() is called for each and adds to the scene */
function* ready(st, eye, ...things) {
  const cam = st.cams[eye], gpu = [], all = []; if (!things.length) things.push(function* () {});
  for (const make of things) { yield* make(); const seen = new Set(all), l = news(st, eye).filter((m) => !seen.has(m)); if (l.length) yield* eng.warm(scene, cam, l, gpu); all.push(...l); }
  if (all.length) yield* eng.prove(scene, cam, all, gpu); for (const m of all) warm.get(cam).add(m);
}
function* raise(st) {
  heights(st.id); Object.assign(st, { weather: weather(st.pal.weather), rain: st.id === 'fener' ? weather('rain') : null });
  yield* ready(st, 0, function* () {}, () => scenery(st)); st.ready = true; // cars and effects first: meanwhile the worker measures the ground
}
function* scenery(st) {
  const world = yield* buildWorld(st.track, st.pal, st.id, eng.q), road = yield* buildRoad(st.track, st.pal), root = new THREE.Group(); root.add(road, world.group); inkify(root, 0.85); yield;
  Object.assign(st, { root, world, leaks: road.userData.leaks || [] });
}
/** The track with this id; work on it starts now if nobody asked before */
function want(id) {
  if (!stages.has(id)) { const t = new Track(TRACKS.find((q) => q.id === id)), st = { id, track: t, pal: PALETTES[id], cams: lenses[t.tube ? 1 : 0], ready: false }; stages.set(id, st); st.job = jobs.add(raise(st)); st.job.done.catch((e) => { stages.delete(id); failed.add(id); console.error(e); }); }
  return stages.get(id);
}
/** The same track for the second half of a split screen */
const second = (st) => (st.two ??= jobs.add(ready(st, 1)));
/** Waits for a job; the loading screen only shows if there is really something to wait for */
async function hold(job) { jobs.first(job); jobs.step(job); if (!job.over) { if (state !== 'load') go('load'); await jobs.finish(job); } return job.done; }
/** Light from the sky. Always the same texture: a new one would make three.js compile every material again */
function skylight() { envMap = pmrem.fromScene(envScene, 0, 0.1, 100, { renderTarget: envMap }); if (!scene.environment) scene.environmentNode = skyLight(envMap.texture); scene.environment = envMap.texture; }
function enter(st) {
  if (stage === st) return; if (stage) scene.remove(...[stage.root, stage.weather, stage.rain].filter(Boolean));
  stage = st; ({ track, pal } = st); setPalette(pal); scene.add(st.root, st.weather); if (st.rain) { st.rain.visible = false; scene.add(st.rain); } cams.splice(0, 2, ...st.cams);
  tens = 0; mood = setMood(st.id, 0);
  sun.color.set(pal.sun); sun.intensity = pal.sunI; scene.environmentIntensity = pal.env; fill.intensity = pal.fill; eng.r.toneMappingExposure = pal.exposure; scene.fog.color.set(pal.horizon); scene.fog.density = pal.fog; skylight();
  // scene.background kullanma: her görünümde tüm hedefi temizler ve bölünmüş ekranda ilk yarıyı siler
  eng.r.setClearColor(new THREE.Color(pal.under || '#000').multiplyScalar(0.5), 1); mapBase = null;
}
/** Gerilim: önde giden arabanın turuna göre 0 → 0.5 → 1. Hava, ışık, müzik ve tünel buna uyar. */
let tens = 0, mood = null, omen = 5, heart = 0, breaches = new Set();
function tension(dt) {
  const live = state === 'race' && race, lap = live ? Math.max(...race.racers.map((r) => race.lap(r))) : 1, want = live && race.laps > 1 ? (lap - 1) / (race.laps - 1) : 0, was = tens;
  tens += clamp(want - tens, -dt * 0.9, dt * 0.16); if (Math.abs(tens - was) > 1e-5 || !mood) mood = setMood(track.def.id, tens);
  const q = eng.fx; q.mood.value = opt.calm ? tens * 0.5 : tens; audio.tension(tens); if (race) race.fury = tens;
  const heavy = pal.weather === 'rain'; stage.weather.amount(heavy ? 0.8 + tens * 0.7 : 1 + tens * 0.8); if (stage.rain) { stage.rain.visible = tens > 0.5; stage.rain.amount(clamp((tens - 0.5) * 2, 0, 1)); }
  // uzak şimşek
  const rate = { kizil: 0.05 + tens * 0.28, fener: Math.max(0, tens - 0.6) * 0.3, burun: 0.16 + tens * 0.25, derin: 0.08 + tens * 0.28, kutup: 0 }[track.def.id]; if (!opt.calm && dt > 0 && Math.random() < dt * rate && !covered(camS)) { U.flash.value = Math.max(U.flash.value, 0.25 + tens * 0.2); if (live && !paused) setTimeout(() => audio.sfxPlay('rumble'), 500 + Math.random() * 900); }
  if (!live || race.t < 0) return;
  for (let i = 0; i < humans(); i++) {
    const r = race.racers[i], s = track.wrap(r.dist), inT = !!track.zone('tunnel', s), g = rigs[i], dk = track.dark(s), wet = i ? q.wetB : q.wetA, drip = inT ? 0 : heavy ? 0.45 + tens * 0.55 : stage.rain ? clamp((tens - 0.5) * 2, 0, 1) : 0; wet.value += ((opt.calm ? 0 : drip) - wet.value) * Math.min(1, dt * 2);
    if (dk > 0.5 && !(g.dk > 0.5) && !r.out) { say(i, T('dark'), 'bad'); audio.sfxPlay('dark'); } g.dk = dk; if (dk > 0.5 && !i && (heart -= dt) < 0) { heart = 0.72 - tens * 0.2; audio.sfxPlay('heart'); }
    if (inT) for (const [k, l] of stage.leaks.entries()) {
      const d = track.wrap(l.s - s), key = k + ':' + race.lap(r) + ':' + i; if (tens < l.thr) continue;
      if (l.wet && d < 80 && Math.random() < dt * 26) { toWorld(track, l.s, l.x, l.y, v1); const f = track.frame(l.s), n = 8 + Math.random() * 6; v2.set(...f.r).multiplyScalar(l.nx * n + (Math.random() - 0.5) * 5).add(v3.set(...f.u).multiplyScalar(l.ny * n)).add(v3.set(...f.t).multiplyScalar((Math.random() - 0.5) * 6)); parts.emit(v1, v2, 0.7, 0.05, [0.62, 0.36, 0.15]); }
      if (d < 34 && k % 13 === 5 && !breaches.has(key)) { breaches.add(key); audio.sfxPlay('crack'); wham(i, 'crack', '#7ff3ff'); impact(i, 0, 0.3); shakeAll = Math.max(shakeAll, 0.55 + tens * 0.4); rigs[i].kick = Math.max(rigs[i].kick || 0, 0.8); toWorld(track, l.s, l.x, l.y, v1); const f = track.frame(l.s); for (let j = 0; j < 46; j++) { v2.set(...f.r).multiplyScalar(l.nx * (6 + Math.random() * 14) + (Math.random() - 0.5) * 12).add(v3.set(...f.u).multiplyScalar(l.ny * (4 + Math.random() * 12))).add(v3.set(...f.t).multiplyScalar((Math.random() - 0.3) * 40)); parts.emit(v1, v2, 0.9, 0.05 + Math.random() * 0.05, [0.9, 1.7, 1.75]); } }
    }
    if (!i && inT && (omen -= dt) < 0) { omen = 6 + Math.random() * 6; audio.sfxPlay(tens > 0.4 ? 'creak' : 'rumble'); if (tens > 0.4) shakeAll = Math.max(shakeAll, 0.3); }
  }
}

/* ---------- pilotlar ---------- */
let cards = [], chatRest = 0; const told = {}; // told: her pilotun her anda son söylediği söz, sırayla değişir
/** Pilot kartını gösterir. key: i18n lines anahtarı; prio yüksek olan alçağı keser. */
function talk(i, look, key, sec = 1.9, prio = 0) {
  const r = race?.racers[i], el = cards[i]; if (!opt.chat || state !== 'race' || !r || !el || (el.until > real && el.prio > prio)) return; const id = r.craft.id, set = T(`lines.${id}.${key}`), k = set.length > 1 ? (told[id + key] = 1 - (told[id + key] ?? Math.round(Math.random()))) : 0, line = set[k];
  el.until = real + sec; el.prio = prio; if (el.look !== id + look) { el.look = id + look; el.querySelector('.pic').innerHTML = portrait(id, look); } el.querySelector('p').innerHTML = `<b>${T('pilots.' + id)[0].split(/[ ・]/)[0]}</b>${line}`; el.classList.add('on'); el.classList.toggle('push', look === 'push' && !opt.calm);
  audio.voice(id, key, k, el.classList.contains('right') ? 0.45 : -0.45, prio);
}
function build(id, holo) {
  const k = holo ? id + '*' : id, all = fleet.get(k) || fleet.set(k, []).get(k), first = fleet.get(id)?.[0], g = first ? twin(first.g) : buildCraft(id); g.matrixAutoUpdate = false;
  if (holo) { const m = new THREE.MeshBasicNodeMaterial({ color: '#7fd8ff', transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending }); g.traverse((o) => { if (o.isMesh) { o.material = m; o.castShadow = false; } }); }
  const trails = holo ? [] : g.userData.tips.map(() => new Trail(JET[id])); if (!holo) for (const s of [-1, 1]) trails.push(Object.assign(new Trail('#000', 60, { width: 0.26, dark: true }), { wheel: s })); trails.forEach((t) => inkify(t.mesh)); inkify(g); inkify(g.userData.shadow);
  const c = { id, holo, g, trails }; all.push(c); return c;
}
const things = (c) => [c.g, ...(c.holo ? [] : [c.g.userData.shadow]), ...c.trails.map((t) => t.mesh)];
/** Puts a car in a slot, or empties it. Cars wait in the fleet while nobody drives them */
function setCraft(slot, id, holo = false) {
  const old = slots[slot]; if (old && old.id === id && old.holo === holo) return old; if (old) scene.remove(...things(old)); slots[slot] = null; if (!id) return null;
  const c = fleet.get(holo ? id + '*' : id)?.find((q) => !slots.includes(q)) || build(id, holo); Object.assign(c, { spin: 0, roll: 0, pitch: 0, bob: slot * 2, lean: 0, squat: 0, yaw: 0, on: undefined, park: null });
  c.trails.forEach((t) => t.reset()); for (const o of things(c)) { o.visible = true; scene.add(o); } return (slots[slot] = c);
}
function showCrafts(n) { slots.forEach((c, i) => { if (!c) return; const v = i === 2 ? !!ghost : i < n; c.g.visible = v; c.g.userData.shadow.visible = v; c.trails.forEach((t) => (t.mesh.visible = v)); }); }

const M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), E = new THREE.Euler(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), up = new THREE.Vector3();
function placeCraft(c, r, dt) {
  const u = c.g.userData, k = Math.min(1, dt * 9), lean = r.steer * (r.drifting ? 0.09 : 0.05) + r.dashV * 0.006, jit = r.air ? 0 : (Math.random() - 0.5) * 0.018 * Math.min(1, r.v / 60);
  c.roll = lerp(c.roll, r.air ? -r.steer * 0.3 : 0, k * 0.6); c.lean = lerp(c.lean || 0, lean, k); c.squat = lerp(c.squat || 0, r.boosting || r.gustT > 0 ? 0.035 : r.gasOn > 0.3 ? 0.012 : -0.015, k); c.pitch = lerp(c.pitch, r.air ? clamp(r.vy * 0.014, -0.32, 0.28) : 0, k); c.yaw = lerp(c.yaw || 0, r.drifting ? r.steer * 0.3 : 0, k * 0.7);
  const wk = r.whirlT > 0 ? 1 - r.whirlT / WHIRL.time : 0, wo = r.whirlT > 0 ? Math.min(1, wk * 9, (1 - wk) * 6) : 0; u.blades.visible = wo > 0; if (wo) u.blades.scale.set(0.35 + wo * 0.65, 1, 0.35 + wo * 0.65);
  frameMatrix(track, r.dist, r.x, r.y + 0.62, M); E.set(c.pitch, -r.hd * 1.05 - c.yaw - wk * wk * (3 - 2 * wk) * 12.566 + (r.spin > 0 ? Math.sin(clock * 24) * 0.3 : 0), c.roll, 'YXZ'); M.multiply(M2.makeRotationFromEuler(E));
  if (r.out > 0 && !r.air) { // enkaz: sönen taklalar, duman ve alev
    const q = 2.2 - r.out, e = Math.exp(-q * 1.5), hop = Math.abs(Math.sin(q * 5.2)) * 3.4 * e; frameMatrix(track, r.dist, r.x, r.y + 0.62 + hop, M); E.set(Math.sin(q * 5) * 0.5 * e, q * 7 * e + 0.5, 6.283 * (1 - e) * 2 * 0.985, 'YXZ'); M.multiply(M2.makeRotationFromEuler(E));
    if (dt > 0) { burst(r, 1, 0, 0.8 + hop, 5, 1.5, 1.5, [0.1, 0.1, 0.12], 1); if (Math.random() < 0.7) burst(r, 2, (Math.random() - 0.5) * 2, 0.6 + hop, 10, 0.7, 0.05, HOT, 2); }
  }
  c.g.matrix.copy(M); c.g.matrixWorldNeedsUpdate = true;
  u.body.rotation.set(c.squat, 0, c.lean); u.body.position.y = jit; c.spin -= r.v * dt / 0.55; for (const w of u.wheels) { w.spin.rotation.x = c.spin; if (w.front) w.piv.rotation.y = -r.steer * 0.34 + c.yaw * 0.8; w.piv.position.y = w.r - 0.6 - (r.air ? 0.12 : 0) + (r.air ? 0 : Math.random() * 0.012); }
  c.g.visible = c.on !== false && !(r.out > 0 && r.y < -40) && !(r.safe > 0 && Math.sin(clock * 40) > 0.4);
  u.set(r.out > 0 ? 0 : r.gasOn || 0, !(r.out > 0) && (r.boosting || r.gustT > 0) ? 1 : 0);
  const sf = track.surface(r.dist), sh = u.shadow; if (sf && r.y > -1) { frameMatrix(track, r.dist, r.x, sf.y + 0.07, sh.matrix); sh.matrixWorldNeedsUpdate = true; sh.userData.fade = clamp(1 - (r.y - sf.y) * 0.05, 0.25, 1); sh.visible = c.g.visible; } else sh.visible = false;
  const glow = r.v < 20 ? 0 : r.boosting || r.gustT > 0 ? 0.85 : r.drifting ? 0.7 : 0.12 + r.draft * 0.3; up.setFromMatrixColumn(M, 1);
  const skid = (r.drifting || r.spin > 0) && !r.air ? 0.6 : 0; v3.setFromMatrixColumn(M, 0);
  if (skid && dt > 0 && live()) for (const s of [-1, 1]) if (Math.random() < 0.7) { v1.set(s * u.rear[0], -0.45, u.rear[1] + 0.5).applyMatrix4(M); const f = track.frame(r.dist); v2.set(...f.t).multiplyScalar(r.v * 0.55).add(new THREE.Vector3(Math.random() * 4 - 2, 1 + Math.random() * 3, Math.random() * 4 - 2)); parts.emit(v1, v2, 0.5 + Math.random() * 0.5, 0.75, [0.72, 0.74, 0.78]); }
  c.trails.forEach((t, i) => { if (t.wheel) v1.set(t.wheel * u.rear[0], -0.57, u.rear[1]).applyMatrix4(M); else v1.set(...u.tips[i]).applyMatrix4(M); if (r.out > 0) t.reset(); else if (dt > 0) t.wheel ? t.push(v1, v3, skid) : t.push(v1, up, glow); t.mesh.visible = c.g.visible && r.v > 5; });
}

const live = () => state === 'race' || state === 'title';

/* ---------- kameralar ---------- */
function chase(i, r, dt) {
  const c = cams[i], g = rigs[i], k = (n) => 1 - Math.exp(-n * dt), sp = r.v / 120, plunge = r.over && track.def.dive && r.y < -0.5; let f = track.at(r.dist, r.x);
  if (g.owner !== r || g.reset) { Object.assign(g, { owner: r, hd: r.hd, x: r.x, y: r.y, fov: 66, back: 8, kick: 0, reset: false, punch: 0, roll: 0, tilt: 0, up: new THREE.Vector3(...f.u) }); }
  g.punch *= Math.exp(-dt * 3.2);
  g.hd = lerp(g.hd, r.hd * 0.62 + r.steer * 0.05, k(7)); if (Math.abs(r.x - g.x) > TUBE_W / 2) g.x += Math.sign(r.x - g.x) * TUBE_W; // the car crossed the ceiling seam
  g.x = lerp(g.x, r.x, k(11)); g.y = lerp(g.y, plunge ? r.y : Math.max(r.y, -4), k(r.air ? 10 : 16)); g.tilt = lerp(g.tilt || 0, plunge ? 1 : 0, k(plunge ? 4 : 6)); f = track.at(r.dist, g.x); g.kick = Math.max(0, g.kick - dt * 2.6);
  const fast = r.boosting || r.gustT > 0 ? 1 : 0, por = c.aspect < 1 ? (1 / c.aspect - 1) * 14 : 0; g.fov = lerp(g.fov, 57 + sp * 20 + fast * 11 + por, k(fast ? 6 : 3.5)); g.back = lerp(g.back, 7.6 + sp * 0.4 + fast * 0.3, k(3)); g.high = lerp(g.high ?? 2.75, 2.8 - sp * 0.25 - fast * 0.45, k(4)); g.up.lerp(v3.set(...f.u), k(10)).normalize();
  toWorld(track, r.dist, g.x, g.y + 1, v1); const cs = Math.cos(g.hd), sn = Math.sin(g.hd); v2.set(f.t[0] * cs + f.r[0] * sn, f.t[1] * cs + f.r[1] * sn, f.t[2] * cs + f.r[2] * sn);
  // titreşim: motor uğultusu gibi sürekli + darbelerde sönen
  const q = opt.calm ? 0 : g.kick * 0.42 + shakeAll * 0.5 + Math.max(0, sp - 0.62) * 0.09 + fast * 0.07, w = real * 60, jx = (Math.sin(w * 0.93) + Math.sin(w * 1.71 + i)) * 0.5, jy = (Math.sin(w * 1.13 + 2) + Math.sin(w * 2.07)) * 0.5;
  c.position.copy(v1).addScaledVector(v2, -g.back - g.tilt * 2).addScaledVector(g.up, g.high + g.tilt * 6).addScaledVector(g.up, jy * q * 0.55); c.position.x += jx * q * 0.5; c.position.z += jy * q * 0.3;
  c.up.copy(g.up); v3.copy(v1).addScaledVector(v2, 18).addScaledVector(g.up, 0.4 - g.tilt * 13); c.lookAt(v3); c.rotateZ(-r.steer * 0.05 * Math.min(1, sp * 1.4) + jx * q * 0.035); c.fov = clamp(g.fov + g.punch, 40, 125);
  (g.vel ||= new THREE.Vector3()).copy(v2).multiplyScalar(r.v);
  const b = i ? eng.fx.blurB : eng.fx.blurA; b.value = opt.calm ? 0 : lerp(b.value, clamp(sp - 0.55, 0, 1) * 0.08 + fast * 0.12, k(5));
  const ln = i ? eng.fx.lineB : eng.fx.lineA; ln.value = opt.calm ? 0 : lerp(ln.value, clamp((sp - 0.86) * 0.9, 0, 0.3) + fast * 0.75, k(fast ? 9 : 4));
  const fd = i ? eng.fx.fadeB : eng.fx.fadeA; fd.value = r.out > 0 ? clamp(1 - r.out / 0.4, 0, 1) : Math.max(0, fd.value - dt * 3);
}
/* ---------- yönetmen: sinematik planlar ve ağır çekim ---------- */
let ts = 1, slowTo = 1, slowT = 0, real = 0, sdt = 0, passRest = 0, ahead = null; const plans = [null, null], keep = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
/** Darbe karesi (tek kısa iki renkli kare) ve odak çizgileri */
function impact(i, hit, focus) { if (opt.calm || !opt.ink) return; const s = i ? 'B' : 'A'; if (hit) eng.fx['hit' + s].value = 1; eng.fx['focus' + s].value = Math.max(eng.fx['focus' + s].value, focus); }
function slowmo(k, sec) { if (opt.cine) { slowTo = k; slowT = sec; if (ts > 0.8) audio.sfxPlay('slowin'); } }
function cut(i, name, sec, o = {}) { if (opt.cine) plans[i] = { name, t: 0, sec, ...o }; }
function resetDirector() { ts = slowTo = 1; slowT = passRest = 0; ahead = null; chatRest = 0; tens = 0; omen = 4; breaches.clear(); if (track) mood = setMood(track.def.id, 0); eng.fx.wetA.value = eng.fx.wetB.value = eng.fx.mood.value = 0; cards.forEach((c) => c.classList.remove('on')); audio.tension(0); plans[0] = plans[1] = null; eng.fx.lineA.value = eng.fx.lineB.value = 0; body.classList.remove('cine'); rings.slots.forEach((s) => (s.t = 9)); for (const n of ['hitA', 'hitB', 'focusA', 'focusB']) eng.fx[n].value = 0; audio.slow(1); }
/** Kamera pist uzayında (s, x, y); hedef (ts, tx, ty). Tünelde kabuğun içinde kalır. */
function shoot(c, s, x, y, s2, x2, y2, fov) {
  if (track.zone('tunnel', s)) { x = clamp(x, -track.hw + 1, track.hw - 1); y = Math.min(y, 6.5); }
  toWorld(track, s, x, y, c.position); c.up.set(...track.frame(s).u); toWorld(track, s2, x2, y2, v3); c.lookAt(v3); c.fov = c.aspect < 1 ? fov * 1.35 : fov;
}
/** Hedefi (v3) kadrajda hep aynı büyüklükte tutan yakınlaştırma */
function zoom(c, size, lo, hi) { c.fov = clamp(2 * Math.atan(size / 2 / c.position.distanceTo(v3)) * 57.3, lo, hi) * (c.aspect < 1 ? 1.35 : 1); }
const PLANS = {
  // kilitlenme: önce tekerlek hizasından, sonra arkadan alçak takip (yönler ters dönmesin diye ileri bakar)
  wheels(c, r, p) { const o = p.o, m = (r.x + o.x) / 2, s = (r.dist + r.dist + race.gap(o, r)) / 2; shoot(c, s + 5.6 - p.t * 1.6, m + p.side * (0.5 + p.t), 0.55, s - 1, m, 0.62, 46); },
  lock(c, r, p) { const o = p.o, m = (r.x + o.x) / 2, s = (r.dist + r.dist + race.gap(o, r)) / 2; shoot(c, s - 8.6 + Math.min(1.6, p.t), m * 0.9 + p.side * 1.3, 1.35, s + 7, m, 0.9, 62 + p.t * 5); },
  // atlayış: uçurumun yanından
  side(c, r, p) { p.at ??= { s: p.gap.s1 + 4, x: p.side * (track.hw + 8), y: -0.6 }; const s0 = r.dist + track.wrap(p.at.s - track.wrap(r.dist) + track.length / 2) - track.length / 2; shoot(c, s0, p.at.x, p.at.y, r.dist + 1, r.x, r.y + 0.9, 44); zoom(c, 9.5, 14, 62); },
  orbit(c, r, p) { const a = 0.6 + p.t * 1.1; shoot(c, r.dist + Math.cos(a) * 8.5, track.curl(r.dist) ? r.x + Math.sin(a) * 6 : clamp(r.x + Math.sin(a) * 8.5, -track.hw - 6, track.hw + 6), 2.2 + p.t, r.dist, r.x, 0.8, 48); },
  line(c, r, p) { p.at ??= r.dist + 58; shoot(c, p.at, p.side * (track.hw - 2.2), 1.1, r.dist, r.x, 0.9, 40); zoom(c, 10, 13, 60); },
  // start: ön tekerlek, rakip, vinçten arkaya iniş
  introA(c, r, p) { shoot(c, r.dist + 5 - p.t * 0.9, r.x - 3 + p.t * 0.5, 0.5, r.dist + 0.6, r.x, 0.75, 40); },
  introB(c, r, p) { const o = p.o || r, sg = p.o ? 1 : -1; shoot(c, o.dist + 4.6 - p.t * 0.6, o.x + sg * (3 - p.t * 0.6), 0.9, o.dist + 0.3, o.x, 0.75, 38); },
  introC(c, r, p) { const k = 1 - (1 - Math.min(1, p.t / p.sec)) ** 2.2; keep.p.copy(c.position); keep.q.copy(c.quaternion); const f0 = c.fov; shoot(c, r.dist - 2, r.x - 9, 6.5, r.dist + 4, r.x, 0.6, 50); c.position.lerp(keep.p, k); c.quaternion.slerp(keep.q, k); c.fov = lerp(c.fov, f0, k); },
};
function direct(i, r, dt) {
  let p = plans[i]; const k = race.clash, mine = k && (k.l === r || k.r === r);
  if (p?.name === 'side' && ((r.vy < 0 && r.y < 1.9 && !r.out) || (!r.air && p.t > 0.25))) { p = plans[i] = null; rigs[i].reset = !r.out; }
  if (p && ((p.t += dt) > p.sec || (race.t > -0.1 && p.name.startsWith('intro')))) { p = plans[i] = null; }
  if (!p && mine && opt.cine) p = plans[i] = { name: 'lock', t: 0, sec: 9, o: k.l === r ? k.r : k.l, side: k.l === r ? -1 : 1 };
  if (p?.name === 'lock' && !mine) p = plans[i] = null;
  if (p) { PLANS[p.name](cams[i], r, p); if (!opt.calm) { const j = (rigs[i].kick * 0.1 + (mine ? 0.035 : 0)); cams[i].position.y += Math.sin(real * 83) * j; cams[i].rotateZ(Math.sin(real * 61) * j * 0.35); } const soft = p.name === 'lock' ? 1 : 0; (i ? eng.fx.blurB : eng.fx.blurA).value = opt.calm ? 0 : soft * 0.045; (i ? eng.fx.lineB : eng.fx.lineA).value = opt.calm ? 0 : soft * 0.45; if (p.name !== 'orbit' && !r.out) (i ? eng.fx.fadeB : eng.fx.fadeA).value = 0; }
  if (!i) body.classList.toggle('cine', !!p && p.name !== 'lock' && p.name !== 'introC' && humans() === 1);
}
function overtake() { // yakın geçişte kısa ağır çekim
  if (race.racers.length < 2 || humans() > 1 || race.t < 2.5) return; const [a, b] = race.racers, d = a.dist - b.dist, now = d > 0; if (ahead !== null && now !== ahead && Math.abs(d) < 12 && !race.clash && !a.out && !b.out && a.finish === null) { audio.sfxPlay('pass'); rigs[0].punch = Math.max(rigs[0].punch || 0, 7); if (chatRest <= 0) { chatRest = 7; talk(now ? 0 : 1, 'win', 'pass', 1.7, 1); talk(now ? 1 : 0, 'lose', 'shock', 2.6, 1); } if (passRest <= 0) { passRest = 10; slowmo(0.5, 0.38); } } ahead = now;
}

function garage(dt) {
  const c = cams[0], two = pick.mode === 'two', wide = innerWidth > 599 && innerWidth > innerHeight, lit = U.sunDir.value.dot(v3.set(...track.frame(-16).r)) < 0 ? -1 : 1, a = lit * (0.66 + Math.sin(clock * 0.22) * 0.3), d = (two ? 14.5 : 12.8) * (wide ? 1 : Math.max(1.05, 1.5 / Math.max(c.aspect, 0.35) * 0.62));
  frameMatrix(track, -16, 0, 0, M); v1.set(Math.sin(a) * d, 2.4 + Math.sin(clock * 0.31) * 0.5, -Math.cos(a) * d).applyMatrix4(M); c.position.copy(v1); c.up.set(0, 1, 0); v2.set(0, 0.6, 0).applyMatrix4(M); c.lookAt(v2); c.fov = 42;
  if (wide) c.setViewOffset(100, 100, Math.min(26, 21500 / innerWidth) * (innerWidth > 1000 && !two ? 0.42 : 1), 2, 100, 100); else c.setViewOffset(100, 100, 0, 27, 100, 100);
  (rigs[0].vel ||= new THREE.Vector3()).set(0, 0, 0); eng.fx.blurA.value = 0; eng.fx.fadeA.value = Math.max(0, eng.fx.fadeA.value - dt * 3);
}
const SHOTS = [
  (c, f, t) => { frameMatrix(track, f.dist + 13, -f.x * 0.4 + Math.sin(t) * 3, 1.5, M); c.position.setFromMatrixPosition(M); c.fov = 48; },
  (c, f, t, s) => { s.p ||= frameMatrix(track, f.dist + 150, track.hw + 9, 5, new THREE.Matrix4()); c.position.setFromMatrixPosition(s.p); c.fov = 30; },
  (c, f, t) => { frameMatrix(track, f.dist - 12, f.x * 0.5 + 4, 3.5, M); c.position.setFromMatrixPosition(M); c.fov = 62; },
  (c, f, t) => { frameMatrix(track, f.dist + 3, f.x + 9 * Math.cos(t * 0.3), 6, M); c.position.setFromMatrixPosition(M); c.position.y += 3; c.fov = 52; },
];
let shot = { i: 0, t: 0 };
function cinema(dt, r) {
  const c = cams[0]; c.clearViewOffset(); shot.t += dt; if (shot.t > 5.5) shot = { i: (shot.i + 1) % SHOTS.length, t: 0 }; if (shot.i % 2 && (covered(r.dist) || covered(r.dist + 170))) shot = { i: shot.i - 1, t: 0 };
  SHOTS[shot.i](c, r, shot.t, shot); c.up.set(0, 1, 0); toWorld(track, r.dist, r.x, r.y + 1, v1); c.lookAt(v1); if (c.aspect < 1) c.fov *= 1.3;
  const f = track.frame(r.dist); (rigs[0].vel ||= new THREE.Vector3()).set(...f.t).multiplyScalar(shot.i === 1 ? 0 : r.v); eng.fx.blurA.value = 0; eng.fx.fadeA.value = 0;
}

/* ---------- efekt ve ses olayları ---------- */
const HOT = [4.2, 2.4, 0.8], MIST = [0.75, 0.82, 0.88];
function burst(r, n, x, y, spd, life, size, col, spread = 1) {
  const f = track.at(r.dist, r.x + x); toWorld(track, r.dist, r.x + x, r.y + y, v1);
  for (let i = 0; i < n; i++) { const a = (Math.random() - 0.5) * spread, b = Math.random() * spread, s = spd * (0.4 + Math.random()); v2.set(...f.t).multiplyScalar(r.v * (0.35 + Math.random() * 0.4)).add(v3.set(...f.u).multiplyScalar(b * s)).add(v3.set(...f.r).multiplyScalar(a * s - Math.sign(x) * s * 0.4)); parts.emit(v1, v2, life * (0.5 + Math.random()), size * (0.6 + Math.random() * 0.8), col); }
}
let sfxAt = [-9, -9];
/** Çizgi roman ses efekti: ekranda patlayan yazı */
/** Çizgi roman sesi: her seferinde boş, rastgele bir yerde çıkar */
function wham(i, key, col = '') {
  const e = huds[i]?.sfx; if (!e || !opt.ink || real - sfxAt[i] < 0.35) return; sfxAt[i] = real;
  // aynı olayın yazısı ve pilot kartı da yerini alsın diye olay bitince yerleşir
  queueMicrotask(() => { if (!e.isConnected) return; e.textContent = T('sfxw.' + key); e.style.color = col; e.style.setProperty('--a', (Math.random() * 10 - 11) + 'deg'); scatter(huds[i], e); e.className = 'sfx'; void e.offsetWidth; e.classList.add('go2'); });
}
/** Yazıya göstergelerin, kartların ve arabanın dışında rastgele bir yer bulur; yer darsa yazı küçülür, en az örten yer kazanır. */
function scatter(h, e) {
  const hud = e.parentElement, W = hud.clientWidth, H = hud.clientHeight, o = hud.getBoundingClientRect(), busy = [[W * 0.34, H * 0.46, W * 0.66, H * 0.9, 1]], add = (x, y, w, t, k) => { if (w && t) busy.push([x - 8, y - 8, x + w + 8, y + t + 8, k]); };
  for (const q of hud.querySelectorAll('.pilot.on')) add(q.offsetLeft, q.offsetTop, q.offsetWidth, q.offsetHeight, 2); // kart kayarak girer: varacağı yer
  for (const q of [...hud.querySelectorAll('.tl,.tr,.bl,.clash.on'), ...document.querySelectorAll('#map,#pauseBtn,#wheel,#touch button')]) { const b = q.getBoundingClientRect(); add(b.left - o.left, b.top - o.top, b.width, b.height, 2); }
  if (h.msg.getAnimations().some((a) => a.playState === 'running')) { const r = document.createRange(); r.selectNodeContents(h.msg); const w = r.getBoundingClientRect().width; add((W - w) / 2, h.msg.offsetTop, w, h.msg.offsetHeight, 2); }
  e.style.setProperty('--s', 1); const w0 = e.offsetWidth * 1.04, h0 = e.offsetHeight + e.offsetWidth * 0.16; let best = null;
  for (let k = 0; k < 60 && best?.c !== 0; k++) {
    const s = (0.72 + Math.random() * 0.28) * (1 - k / 150), w = Math.min(W, w0 * s), t = h0 * s, x = Math.random() * (W - w), y = Math.random() * (H - t); let c = 0;
    for (const [l, u, r, d, m] of busy) c += m * Math.max(0, Math.min(x + w, r) - Math.max(x, l)) * Math.max(0, Math.min(y + t, d) - Math.max(y, u)) / (w * t);
    if (h.at && Math.hypot((x + w / 2 - h.at[0]) / W, (y + t / 2 - h.at[1]) / H) < 0.25) c += 0.3;
    if (!best || c < best.c) best = { c, s, x: x + w / 2, y: y + t / 2 };
  }
  h.at = [best.x, best.y]; e.style.left = best.x + 'px'; e.style.top = best.y + 'px'; e.style.setProperty('--s', best.s);
}
function say(i, t, cls = '') { const m = huds[i]?.msg; if (!m) return; m.textContent = t; m.className = 'msg ' + cls; void m.offsetWidth; m.classList.add('show'); }
function events(r, i, human) {
  const duel = race.racers.length > 1, say2 = (look, key, sec, prio) => talk(i, look, key, sec, prio);
  const g = rigs[i], P = (n, k) => human && audio.sfxPlay(n, k), kick = (k) => { if (human) g.kick = Math.min(1.4, Math.max(g.kick || 0, k)); };
  for (const e of r.events) switch (e.type) {
    case 'launch': P(['stall', 'gust', 'perfect'][e.q]); if (human) say(i, T('launch')[e.q], ['bad', '', 'warn'][e.q]); if (e.q === 2) { kick(0.9); if (human) g.punch = 9; ring(r, 0.8, 6, 0.5, '#ffd76a'); burst(r, 40, 0, 0.2, 14, 1, 1.1, MIST, 2.4); } break;
    case 'boost': P('boost'); if (human) { impact(i, 0, 0.45); wham(i, 'boost', '#7ff3ff'); } kick(0.8); if (human) g.punch = 9; ring(r, 0.8, 5, 0.42, '#8fe9ff'); burst(r, 18, 0, 0.4, 14, 0.7, 0.9, MIST, 2.2); break;
    case 'gust': P('gust'); kick(0.35); break;
    case 'charge': P('charge'); kick(0.6); if (human) say(i, T('charge'), 'warn'); burst(r, 40, 0, 0.6, 24, 0.7, 0.05, [1, 2.4, 4.4], 2.4); break;
    case 'clash': { say2('push', 'clash', 3.4, 3); P('lock'); kick(1); ring(r, 0.6, 3.2, 0.35, '#ffb35c'); const o = race.clash?.l === r ? race.clash.r : race.clash?.l; if (human && o) { impact(i, 1, 1); wham(i, 'lock'); cut(i, 'wheels', 0.62, { o, side: e.side }); slowmo(0.26, 0.6); } burst(r, 46, e.side * 1.7, 0.6, 20, 0.7, 0.05, HOT, 2.4); break; }
    case 'shove': P('shove'); kick(0.45); burst(r, 7, e.side * 1.7, 0.5, 20, 0.45, 0.045, HOT, 2); break;
    case 'grind': burst(r, 5, e.side * 1.7, 0.35, 17, 0.55, 0.04, HOT, 1.8); burst(r, 1, e.side * 1.7, 0.2, 6, 0.6, 0.7, [0.6, 0.62, 0.66], 1); break;
    case 'clashEnd': if (e.won !== null) say2(e.won ? 'win' : 'lose', e.won ? 'win' : 'lose', 2, 4); if (human) say(i, T(e.won === null ? 'even' : e.won ? 'broke' : 'shoved'), e.won === false ? 'bad' : 'warn'); P(e.won === null ? 'bump' : 'smash', 20); kick(1.3); if (human) { impact(i, e.won !== null, 0.95); if (e.won !== null) wham(i, 'smash', e.won ? '' : '#ff5a3c'); g.punch = e.won ? 10 : 4; g.reset = false; slowmo(0.34, 0.42); } ring(r, 0.8, e.won ? 7 : 4, 0.5, e.won ? '#ffd76a' : '#ff7a4a'); burst(r, 60, e.side * 1.7, 0.6, 26, 0.9, 0.055, HOT, 2.8); break;
    case 'zap': say2('lose', 'shock', 1.8, 2); if (human) { impact(i, 1, 0.8); wham(i, 'zap', '#7ff3ff'); } P('wreck'); kick(1.4); if (human) say(i, T('zap'), 'bad'); burst(r, 60, 0, 0.8, 30, 0.8, 0.05, [1.4, 2.6, 5], 3); break;
    case 'whirl': P('whirl'); if (!human && Math.abs(race.gap(r, race.racers[0])) < 30) audio.sfxPlay('whirl'); kick(0.5); ring(r, 0.4, 4.5, 0.4, '#ffffff'); break;
    case 'slash': say2('win', 'win', 1.8, 3); P('slash'); if (human) { impact(i, 1, 0.9); wham(i, 'slash'); slowmo(0.3, 0.45); g.punch = 7; } kick(0.9); burst(r, 60, e.side * 2.4, 0.5, 28, 0.8, 0.055, HOT, 2.8); break;
    case 'slashed': say2('lose', 'lose', 1.8, 3); P('slash'); if (human) { impact(i, 1, 0.8); wham(i, 'slash', '#ff5a3c'); } kick(1.3); break;
    case 'parry': P('parry'); if (human) { impact(i, 1, 1); wham(i, 'parry', '#7ff3ff'); say(i, T('parry'), 'warn'); slowmo(0.26, 0.5); g.punch = 6; } kick(1.1); ring(r, 0.6, 5, 0.4, '#8fe9ff'); burst(r, 50, e.side * 2.4, 0.6, 30, 0.7, 0.05, [1.6, 2.6, 4], 3); break;
    case 'post': say2('lose', 'lose', 1.6, 2); P('smash'); if (human) { impact(i, 1, 0.8); wham(i, 'post', '#ff5a3c'); } kick(1.4); burst(r, 55, e.side * 1.6, 0.8, 26, 0.9, 0.055, HOT, 2.8); break;
    case 'over': if (track.def.dive) { P('plunge'); if (human) { slowmo(0.55, 0.45); g.punch = 8; } } break;
    case 'dive': P('dive'); if (g.up) { Object.assign(g, { x: r.x, y: 0, hd: r.hd }); g.up.set(...track.at(r.dist, r.x).u); } if (human) { impact(i, 1, 1); wham(i, 'dive'); if (!r.out) say(i, T('dive'), 'warn'); shakeAll = 1; slowmo(0.4, 0.4); } else if (!i || humans() === 1) say2('win', 'pass', 1.8, 2); kick(1.4); slots[i]?.trails.forEach((t) => t.reset()); ring(r, 0.3, 9, 0.6, '#ffb35c'); burst(r, 80, 0, 0.2, 32, 1, 0.06, HOT, 3); burst(r, 34, 0, 0.1, 20, 1.2, 1.5, [0.4, 0.3, 0.3], 3); break;
    case 'dash': P('dash'); burst(r, 10, -e.dir * 1.6, 0.4, 16, 0.4, 0.6, MIST, 1.2); break;
    case 'bump': P('bump', e.hit); kick(Math.min(1, 0.2 + e.hit * 0.025)); burst(r, Math.min(46, 8 + e.hit), e.side * 1.7, 0.8, 22, 0.6, 0.045, HOT, 2.2); break;
    case 'rail': P('rail', e.hit); if (human && e.hit > 15) { impact(i, 0, 0.35); wham(i, 'rail'); } kick(Math.min(1.1, 0.2 + e.hit * 0.03)); burst(r, Math.min(50, 10 + e.hit * 1.4), e.side * 1.9, 0.7, 20, 0.7, 0.045, HOT, 2); break;
    case 'scrape': if (Math.random() < 0.3) { P('scrape'); burst(r, 2, e.side * 1.9, 0.6, 14, 0.5, 0.035, HOT, 1.4); } break;
    case 'jump': { P('jump'); const gap = track.gaps.find((q) => track.wrap(r.dist) >= q.s0 - 3 && track.wrap(r.dist) <= q.s1), lap = race.lap(r); if (human && gap && humans() === 1 && r.v > 66 && (lap === 1 || lap === race.laps)) { cut(i, 'side', 3, { gap, side: r.x > 0 ? 1 : -1 }); slowmo(0.5, 1); } break; }
    case 'land': P('land'); if (human && e.hit > 11) { impact(i, 0, 0.4); wham(i, 'land', '#fffdf2'); } kick(Math.min(1.3, e.hit * 0.06)); burst(r, 24, 0, 0.15, 20, 0.6, 0.045, HOT, 2.6); burst(r, 26, 0, 0.1, 18, 0.8, 1, MIST, 3); break;
    case 'fall': say2('lose', 'fall', 1.9, 3); if (human) wham(i, 'land', '#ffcf3a'); P('fall'); if (human) say(i, T('fall'), 'bad'); dust(r); break;
    case 'wreck': if (cards[i]?.prio !== 4 || cards[i].until < real) say2('lose', 'lose', 2, 3); P('wreck'); P('smash'); kick(1.4); if (human) { impact(i, 1, 1); wham(i, 'wreck', '#ff5a3c'); cut(i, 'orbit', 1.75); if (humans() === 1) slowmo(0.4, 0.6); } ring(r, 0.8, 8, 0.6, '#ff9a4a'); if (human) say(i, T('wreck'), 'bad'); burst(r, 90, 0, 0.8, 30, 1.2, 0.06, HOT, 3); burst(r, 26, 0, 0.8, 12, 1.6, 2, [0.16, 0.16, 0.18], 2); break;
    case 'respawn': if (human) g.reset = true; slots[i]?.trails.forEach((t) => t.reset()); break;
    case 'lap': P('lap'); if (e.lap === race.laps) { P('bell'); say2('calm', 'final', 2.4, 2); } if (human) say(i, e.lap === race.laps ? T('final') : T('lapN', e.lap), e.lap === race.laps ? 'warn' : ''); break;
    case 'finish': if (human) { say(i, T('finish'), 'warn'); cut(i, 'line', 3.4, { side: r.x > 0 ? -1 : 1 }); if (humans() === 1 || race.place(r) === 1) slowmo(0.32, 1.1); } break;
  }
  r.events.length = 0;
}
function ring(r, y, size, life, col) { if (!opt.calm) rings.add(frameMatrix(track, r.dist - 1.5, r.x, r.y + y, M2), size, life, col); }
const dustCol = new THREE.Color();
function dust(r) { toWorld(track, r.dist, r.x, 0, v1); v1.y = 0.5; for (let i = 0; i < 70; i++) { v2.set((Math.random() - 0.5) * 26, 16 + Math.random() * 38, (Math.random() - 0.5) * 26); parts.emit(v1, v2, 0.8 + Math.random() * 1.2, 1.6 + Math.random() * 2.4, dustCol.set(pal.rock).toArray()); } }

/* ---------- gösterge ---------- */
let huds = [], mapBase = null;
function makeHuds(n) {
  $('huds').innerHTML = Array.from({ length: n }, (_, i) => `<div class="hud"><div class="tl"><div class="place"></div><div class="lap"></div></div><div class="tr"><div class="time"></div><div class="gap"></div></div><div class="bl"><div class="kmh"><span></span><small>${T('kmh')}</small></div><div class="meter wind"><i></i></div><div class="meter hull"><i></i></div><div class="meterlab"><span>${T('wind')}</span><span>${T('hull')}</span></div></div><div class="clash"><p></p><div class="tug"><i></i></div></div><div class="sfx"></div><div class="msg"></div>${(n > 1 ? [i] : [0, 1]).map((k) => `<div class="pilot ${k ? 'right' : ''}" data-p="${k}"><div class="pic"></div><p></p></div>`).join('')}</div>`).join('');
  huds = [...document.querySelectorAll('.hud')].map((h) => ({ place: h.querySelector('.place'), lap: h.querySelector('.lap'), time: h.querySelector('.time'), gap: h.querySelector('.gap'), kmh: h.querySelector('.kmh span'), wind: h.querySelector('.wind'), hull: h.querySelector('.hull'), msg: h.querySelector('.msg'), sfx: h.querySelector('.sfx'), clash: h.querySelector('.clash'), c: {} }));
  cards = [0, 1].map((k) => document.querySelector(`.pilot[data-p="${k}"]`)).filter(Boolean); body.classList.toggle('two', n > 1);
}
function put(h, k, v, fn) { if (h.c[k] !== v) { h.c[k] = v; fn ? fn(v) : (h[k].innerHTML = v); } }
function drawHud() {
  for (const c of cards) if (c.until && real > c.until) { c.classList.remove('on'); c.until = 0; c.prio = 0; }
  body.classList.toggle('carded', !!cards[1]?.until && humans() === 1); body.classList.toggle('locked', !!race.clash);
  const solo = race.racers.length < 2, k = race.clash;
  huds.forEach((h, i) => {
    const r = race.racers[i], on = k && (k.l === r || k.r === r); put(h, 'ck', on ? (k.l === r ? 'shoveR' : 'shoveL') : '', (v) => { if (!i) { input.touch.duel = v ? (v === 'shoveR' ? 1 : -1) : 0; $('wheel').dataset.side = v; } h.clash.classList.toggle('on', !!v); if (v) { h.clash.querySelector('p').textContent = (v === 'shoveL' ? '◀ ' : '') + T(v) + (v === 'shoveR' ? ' ▶' : ''); h.clash.style.setProperty('--l', COL[k.l.craft.id]); h.clash.style.setProperty('--r', COL[k.r.craft.id]); } });
    if (on) h.clash.querySelector('i').style.width = 50 + k.bal * 50 + '%';
  });
  huds.forEach((h, i) => {
    const r = race.racers[i]; if (!r) return; const o = race.racers[1 - i];
    put(h, 'place', solo ? '' : `${race.place(r)}<small>${T('place')[race.place(r) - 1]}</small>`); put(h, 'lap', `${T('lapOf', race.lap(r), race.laps)}<span>${r.lapTimes.length ? fmt(r.lapTimes.at(-1)) : ''}</span>`);
    put(h, 'time', fmt(Math.max(0, r.finish ?? race.t))); put(h, 'kmh', String(Math.round(r.v * KMH)));
    let g = ''; if (o && race.t > 0) { const d = r.dist - o.dist, s = d / Math.max(30, (d > 0 ? o : r).v); g = `${s >= 0 ? '+' : '−'}${Math.min(99, Math.abs(s)).toFixed(1)}`; } else if (ghost && race.t > 0) { const d = r.dist - ghost.now[0], s = d / Math.max(30, r.v); g = `${s >= 0 ? '+' : '−'}${Math.min(99, Math.abs(s)).toFixed(1)}`; }
    put(h, 'gap', g); put(h, 'gc', g[0] === '+' ? 'gap up' : 'gap dn', (v) => (h.gap.className = v));
    put(h, 'w', Math.round(r.wind), (v) => { h.wind.firstChild.style.transform = `scaleX(${v / 100})`; h.wind.classList.toggle('full', v > 60); h.wind.classList.toggle('arm', v >= WHIRL.cost); }); put(h, 'hl', Math.round(r.hull), (v) => { h.hull.firstChild.style.transform = `scaleX(${v / 100})`; h.hull.classList.toggle('low', v < 35); });
  });
  drawMap();
}
const COL = { marti: '#4a8dff', vatoz: '#2fe08a', kilic: '#ffc917', yengec: '#ff3a62' };
function trackPath(t) { const xs = t.pos.map((p) => p[0]), zs = t.pos.map((p) => p[2]), x0 = Math.min(...xs), z0 = Math.min(...zs), w = Math.max(...xs) - x0, h = Math.max(...zs) - z0; return { x0, z0, w, h }; }
function drawMap() {
  const cv = $('map'), c = cv.getContext('2d'), S = cv.width;
  if (!mapBase) { const b = trackPath(track), k = (S - 50) / Math.max(b.w, b.h), tx = (p) => [(p[0] - b.x0) * k + (S - b.w * k) / 2, (p[2] - b.z0) * k + (S - b.h * k) / 2], img = document.createElement('canvas'); img.width = img.height = S; const q = img.getContext('2d'); q.lineJoin = 'round'; for (const [w, col] of [[17, 'rgba(10,24,48,.75)'], [8, '#fbf8ef']]) { q.lineWidth = w; q.strokeStyle = col; q.beginPath(); for (let i = 0; i <= track.n; i += 2) { const [x, y] = tx(track.pos[i % track.n]); i ? q.lineTo(x, y) : q.moveTo(x, y); } q.closePath(); q.stroke(); } const [sx, sy] = tx(track.pos[0]); q.fillStyle = '#d7263d'; q.fillRect(sx - 9, sy - 3, 18, 6); mapBase = { img, tx }; }
  c.clearRect(0, 0, S, S); c.drawImage(mapBase.img, 0, 0);
  const dot = (d, col, r) => { const [x, y] = mapBase.tx(track.frame(d).p); c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = col; c.fill(); c.lineWidth = 4; c.strokeStyle = '#0a1830'; c.stroke(); };
  for (const z of race.strikes) dot(z.s, z.hot ? '#6fd3ff' : '#ff5a2c', 7); if (ghost) dot(ghost.now[0], '#7fd8ff', 9); [...race.racers].reverse().forEach((r) => dot(r.dist, COL[r.craft.id], 12));
}

/* ---------- akış ---------- */
function show(id) { for (const s of ['load', 'title', 'setup', 'pause', 'result']) $(s).hidden = s !== id; }
function go(s) { state = s; audio.say(s === 'setup' && 'select-your-car'); body.dataset.state = s; input.capture = s === 'race'; show(s === 'race' ? null : s); if (s !== 'race') body.classList.remove('count'); const f = { title: 'play', setup: 'race', result: 'next' }[s]; if (f && !coarse) $(f).focus({ preventScroll: true }); }
function demo() {
  ghost = null; const A = CRAFTS[Math.floor(Math.random() * 2)], B = CRAFTS[2 + Math.floor(Math.random() * 2)]; setCraft(1, null); setCraft(0, A.id); setCraft(1, B.id); if (slots[2]) slots[2].g.visible = false;
  race = new Race(track, [new Racer(track, A, { x: -4, dist: track.length * 0.02 }), new Racer(track, B, { x: 4, dist: track.length * 0.018 })], { laps: 99, countdown: 0 }); race.racers.forEach((r) => (r.v = 90)); pilots = [new Pilot(LEVELS[1], 1), new Pilot(LEVELS[1], 2)]; showCrafts(2); shot = { i: 0, t: 0 };
}
function title() { const look = ['win', 'calm', 'push']; $('cast').innerHTML = ['vatoz', 'yengec', 'kilic', 'marti'].map((k, i) => bust(k, i === 3 ? 'win' : look[Math.floor(Math.random() * 3)])).join(''); resetDirector(); paused = false; audio.enginesOff(); audio.play('menu'); demo(); go('title'); }
function setup() {
  resetDirector(); paused = false; audio.enginesOff(); audio.play('menu'); go('setup'); renderSetup(); if (opt.chat) audio.cast(CRAFTS.map((c) => c.id)); race = null; ghost = null; visit(pick.track);
}
/** Garage on this track. If it is still being built, the old one stays until it is done */
function visit(id) {
  const st = want(id), here = () => state === 'setup' && pick.track === id, show = () => { if (here()) { if (stage !== st) eng.fx.fadeA.value = 1; enter(st); garageCrafts(); } }; $('tracks').classList.toggle('busy', !st.ready);
  if (st.ready) return show(); const t0 = performance.now(); laps?.gap(); jobs.first(st.job); garageCrafts(); st.job.done.then(() => { if (laps) { laps.push(`${id} +${Math.round(performance.now() - t0)} (${laps.gap()})`); showLaps(); } if (here()) $('tracks').classList.remove('busy'); show(); }, () => { if (here()) $('tracks').classList.remove('busy'); });
}
function garageCrafts() {
  const two = pick.mode === 'two'; if (slots[1]?.id !== pick.craft[1] || !two) setCraft(1, null); setCraft(0, pick.craft[0]); if (two) setCraft(1, pick.craft[1]); if (slots[2]) slots[2].g.visible = false;
  repaint = true; slots.forEach((c, i) => { if (!c || i > 1) return; c.on = i === 0 || two; c.g.visible = c.on; c.g.userData.shadow.visible = c.on; c.park = new Racer(track, CRAFTS[0], { dist: -16, x: two ? (i ? 2.9 : -2.9) * (U.sunDir.value.dot(v3.set(...track.frame(-16).r)) < 0 ? -1 : 1) * -1 : 0 }); c.trails.forEach((t) => { t.reset(); t.mesh.visible = false; }); });
}
let starting = false;
async function startRace() {
  if (starting) return; starting = true;
  try {
    const two = pick.mode === 'two', solo = pick.mode === 'time', C = (id) => CRAFTS.find((c) => c.id === id), lv = LEVELS.find((l) => l.id === pick.level), g = solo ? store.get('ghost.' + pick.track, null) : null, st = want(pick.track);
    let rival = pick.craft[1]; if (!two && rival === pick.craft[0]) rival = CRAFTS[(CRAFTS.findIndex((c) => c.id === rival) + 1) % 4].id;
    store.set('pick2', pick); audio.start(); if (opt.chat) audio.cast(CRAFTS.map((c) => c.id)); await hold(st.job); if (two) await hold(second(st));
    if (two && rival === pick.craft[0] && fleet.get(rival).length < 2) build(rival, false); if (g && !fleet.has(g.craft + '*')) build(g.craft, true);
    for (let i = 0; i < humans(); i++) await hold(jobs.add(ready(st, i))); // only finds work if one of those cars is new
    enter(st); for (const i of [0, 1, 2]) setCraft(i, null); setCraft(0, pick.craft[0]); if (!solo) setCraft(1, rival); if (g) setCraft(2, g.craft, true); lineUp(C, lv, rival, g);
  } catch (e) { broken(e); } finally { starting = false; }
}
function lineUp(C, lv, rival, g) {
  cams.forEach((c) => c.clearViewOffset()); paused = false; pickResult = null; const two = pick.mode === 'two', solo = pick.mode === 'time';
  const rs = [new Racer(track, C(pick.craft[0]), { x: solo ? 0 : -5, name: two ? T('p1') : T('you') })]; if (!solo) rs.push(new Racer(track, C(two ? pick.craft[1] : rival), { x: 5, name: two ? T('p2') : T('crafts.' + rival)[0] }));
  race = new Race(track, rs); pilots = [null, !two && !solo ? new Pilot(lv, 5) : null]; slots.forEach((c) => { if (c) c.on = true; });
  ghost = g ? { ...g, now: [-24, 0, 0, 0], r: new Racer(track, C(g.craft)) } : null; tape = solo ? [] : null;
  showCrafts(rs.length); rigs.forEach((g) => (g.reset = true)); makeHuds(two ? 2 : 1); U.flash.value = 0; count = -1; resetDirector(); go('race'); body.classList.add('count'); document.activeElement?.blur?.();
  $('start').querySelector('p').textContent = T(body.classList.contains('touching') ? 'gaugeTouch' : 'gauge');
  cut(0, 'introA', 1); if (two) cut(1, 'introA', 1); talk(0, 'calm', 'start', 2.1); if (two) setTimeout(() => talk(1, 'calm', 'start', 2.1), 500);
  audio.engines(rs.length, two); audio.play(track.def.id);
}
let count = -1, pickResult = null, endT = 0;
const humans = () => (pick.mode === 'two' ? 2 : 1);
function setPause(on) { if (state !== 'race' || on === paused) return; paused = on; $('pause').hidden = !on; input.capture = !on; audio.duck(on); if (on) audio.mute(); if (on) $('resume').focus(); }

function tick(dt) {
  if (!race || paused) return;
  const live = state === 'race', n = Math.max(1, Math.ceil(dt * 120)), h = dt / n, two = pick.mode === 'two';
  const ins = race.racers.map((r, i) => { if (!live || pilots[i]) return null; const q = input.read(i, two); if (input.touch.on && i === 0 && race.t >= 0) q.gas = 1; return q; });
  if (live && pilots[1]) { const me = race.racers[0], ai = race.racers[1], lv = pilots[1].lv, d = me.dist - ai.dist; ai.pace = lv.pace * (1 + clamp(d / 420, -0.07, 0.06)); }
  for (let q = 0; q < n; q++) { race.step(h, race.racers.map((r, i) => (ins[i] ? (q ? { ...ins[i], dash: 0, whirl: 0 } : ins[i]) : race.t > -0.25 || !live ? pilots[i]?.think(h, r, race) : null))); }
  race.racers.forEach((r, i) => events(r, i, live && !pilots[i]));
  for (const e of race.events) if (e.type === 'strike') { toWorld(track, e.z.s, e.z.x, 0, v1); storm.strike(v1); U.flash.value = opt.calm ? 0.08 : 0.55; if (live) audio.sfxPlay('thunder'); shakeAll = 0.6; for (let i = 0; i < 40; i++) parts.emit(v1, v2.set((Math.random() - 0.5) * 40, Math.random() * 26, (Math.random() - 0.5) * 40), 0.8, 0.05, [1.4, 2.6, 5]); } race.events.length = 0;
  if (!live) return;
  overtake(); if (race.t < 0 && opt.cine) for (let i = 0; i < humans(); i++) { const o = race.racers[1 - i]; if (race.t > -2.05 && plans[i]?.name === 'introB') cut(i, 'introC', 0.95); else if (race.t > -3 && race.t < -2.05 && plans[i]?.name !== 'introB') { cut(i, 'introB', 1.2, { o }); if (humans() === 1 && o) talk(1, 'calm', 'start', 2); } }
  if (race.t < 0.9) { const c = race.t >= 0 ? 3 : Math.floor(race.t + 4) - 1; if (c !== count) { count = c; const fl = $('start').querySelectorAll('.lights i'); $('start').classList.toggle('go', c === 3); fl.forEach((f, i) => f.classList.toggle('on', i <= Math.min(2, c))); if (c >= 0 && c < 3) audio.sfxPlay('count'); if (c === 3) audio.sfxPlay('go'); } $('start').querySelector('b').style.left = clamp((race.t + 3) / 3.1, 0, 1) * 100 + '%'; } else body.classList.remove('count');
  if (tape && race.racers[0].finish === null && race.t >= 0 && race.t * 15 >= tape.length) { const r = race.racers[0]; tape.push([+r.dist.toFixed(1), +r.x.toFixed(2), +r.y.toFixed(2), +r.hd.toFixed(3)]); }
  if (ghost) { const f = Math.max(0, race.t) * 15, a = ghost.tape[Math.min(ghost.tape.length - 1, Math.floor(f))], b = ghost.tape[Math.min(ghost.tape.length - 1, Math.floor(f) + 1)], w = f % 1; ghost.now = a.map((x, i) => lerp(x, i === 1 ? x + track.side(a[0], b[1], x) : b[i], w)); }
  const done = race.racers.slice(0, humans()).every((r) => r.finish !== null) || (two && race.racers.some((r) => r.finish !== null && race.t - r.finish > 25));
  if (done && !pickResult) { pickResult = true; endT = 2.1; } if (pickResult && endT > 0) { endT -= dt; if (endT <= 0) finish(); }
}
function finish() {
  const me = race.racers[0], id = track.def.id, rec = store.get('best', {}), b = rec[id] || {}, two = pick.mode === 'two', trackName = T('tracks.' + id)[0], order = [...race.racers].sort((a, z) => race.place(a) - race.place(z)); let sub = '';
  const hs = race.racers.slice(0, humans()).filter((r) => r.finish !== null), bestLap = Math.min(...hs.flatMap((r) => r.lapTimes)), bestTot = Math.min(...hs.map((r) => r.finish)), newLap = !(b.lap <= bestLap), newTot = !(b.total <= bestTot);
  if (tape && newTot) store.set('ghost.' + id, { craft: me.craft.id, tape }); rec[id] = { lap: newLap ? bestLap : b.lap, total: newTot ? bestTot : b.total }; store.set('best', rec);
  const won = order[0] === me; $('resTitle').textContent = two ? T('wins', order[0].name) : T(tape ? (newTot ? 'record' : 'done') : won ? 'win' : 'lose');
  if (order[1]) { const d = order[1].finish !== null ? order[1].finish - order[0].finish : (order[0].dist - order[1].dist) / 100; sub = T('margin', trackName, d.toFixed(2)) + ' '; } else sub = trackName + (lang() === 'ja' ? '。' : '. '); $('resSub').textContent = sub + T('best', fmt(rec[id].total), fmt(rec[id].lap));
  { const star = two ? order[0] : me, good = two || (tape ? newTot : won), id2 = star.craft.id, set = T(`lines.${id2}.${good ? 'first' : 'last'}`); $('hero').innerHTML = bust(id2, good ? 'win' : tape ? 'calm' : 'lose'); $('podium').innerHTML = `${portrait(id2, good ? 'win' : tape ? 'calm' : 'lose')}<p><b>${T('pilots.' + id2)[0]}</b>${set[0]}</p>`; }
  $('resHead').innerHTML = '<th></th>' + order.map((r) => `<th>${r.name}</th>`).join('');
  $('resBody').innerHTML = Array.from({ length: race.laps }, (_, l) => `<tr><td>${T('lapN', l + 1)}</td>${order.map((r) => `<td class="${r.lapTimes[l] === bestLap ? 'best' : ''}">${fmt(r.lapTimes[l])}</td>`).join('')}</tr>`).join('') + `<tr><td>${T('total')}</td>${order.map((r) => `<td>${fmt(r.finish)}</td>`).join('')}</tr>`;
  resetDirector(); audio.sfxPlay(won || two || tape ? 'win' : 'lose'); audio.enginesOff(); shot = { i: 3, t: 0 }; go('result');
}

/* ---------- menüler ---------- */
const MODES = ['duel', 'two', 'time'];
function seg(el, items, cur, on) { el.innerHTML = items.map(([id, n]) => `<button data-v="${id}" aria-pressed="${id === cur}">${n}</button>`).join(''); el.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; [...el.children].forEach((c) => c.setAttribute('aria-pressed', c === b)); audio.sfxPlay('move'); on(b.dataset.v); }; }
const paths = TRACKS.map((d) => { const t = new Track(d), b = trackPath(t); return `<svg viewBox="${b.x0 - 40} ${b.z0 - 40} ${b.w + 80} ${b.h + 80}" aria-hidden="true"><path d="M${t.pos.filter((_, i) => i % 4 === 0).map((p) => p[0].toFixed(0) + ' ' + p[2].toFixed(0)).join('L')}Z"/></svg>`; });
let cheer = -1, cheerT = 0;
function renderSetup() {
  const two = pick.mode === 'two'; $('setup').classList.toggle('solo', !two);
  seg($('mode'), MODES.map((k) => [k, T(k)]), pick.mode, (v) => { pick.mode = v; renderSetup(); garageCrafts(); $('mode').querySelector('[aria-pressed=true]').focus(); });
  $('tracks').innerHTML = TRACKS.map((t, i) => `<button data-v="${t.id}" aria-pressed="${t.id === pick.track}">${paths[i]}<span>${T('tracks.' + t.id)[0]}</span></button>`).join('');
  $('tracks').onclick = (e) => { const b = e.target.closest('button'); if (!b || b.dataset.v === pick.track) return; pick.track = b.dataset.v; [...$('tracks').children].forEach((c) => c.setAttribute('aria-pressed', c === b)); info(); audio.sfxPlay('move'); visit(pick.track); };
  const info = () => { const [, lv, blurb] = T('tracks.' + pick.track), b = store.get('best', {})[pick.track]; $('trackInfo').innerHTML = `<b>${lv}</b> ${blurb} ${b ? T('yourBest', fmt(b.total)) : ''}`; }; info();
  $('lvBox').hidden = pick.mode !== 'duel'; seg($('level'), LEVELS.map((l) => [l.id, T('levels.' + l.id)]), pick.level, (v) => (pick.level = v));
  const el = document.querySelector('.crafts'); el.innerHTML = (two ? [0, 1] : [0]).map((i) => { const c = CRAFTS.find((q) => q.id === pick.craft[i]); return `<div class="craft" data-i="${i}">${two ? `<div class="who">${T('p' + (i + 1))}</div>` : ''}<div class="star">${bust(c.id, cheer === i ? 'win' : 'calm')}<div class="tag"><div class="name">${T('crafts.' + c.id)[0]}</div><p><b>${T('pilots.' + c.id)[0]}</b> ${T('pilots.' + c.id)[1]}</p></div></div><div class="bars">${T('stats').map((n, k) => `<span>${n}</span><i style="--v:${c.bars[k] * 10}%"></i>`).join('')}</div><div class="pick"><button data-d="-1" aria-label="${T('prev')}">◀</button><span>${T('crafts.' + c.id)[1]}</span><button data-d="1" aria-label="${T('nextC')}">▶</button></div></div>`; }).join('');
  el.onclick = (e) => { const b = e.target.closest('[data-d]'); if (!b) return; const i = +b.closest('.craft').dataset.i, k = CRAFTS.findIndex((c) => c.id === pick.craft[i]), d = +b.dataset.d; pick.craft[i] = CRAFTS[(k + d + 4) % 4].id; audio.sfxPlay('move'); cheer = i; renderSetup(); garageCrafts(); clearTimeout(cheerT); cheerT = setTimeout(() => { const s = document.querySelector(`.craft[data-i="${i}"] .star svg`); cheer = -1; if (s) s.outerHTML = bust(pick.craft[i]); }, 1300); if (opt.chat) audio.voice(pick.craft[i], 'start', 0); el.querySelector(`[data-i="${i}"] [data-d="${d}"]`).focus(); };
}
function focusMove(dx, dy) { // ok tuşları ve oyun koluyla menü gezinme
  const top = ['opts', 'help', 'pause', 'result', 'setup', 'title'].map($).find((s) => !s.hidden); if (!top) return; const els = [...top.querySelectorAll('button,input')].filter((e) => e.offsetParent), a = document.activeElement; if (!els.includes(a)) return els[0]?.focus(); if (a.type === 'range' && dx) return;
  const c = (e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, [x, y] = c(a); let best = null, bs = 1e9; for (const e of els) { if (e === a) continue; const [p, q] = c(e), u = (p - x) * dx + (q - y) * dy, w = Math.abs((p - x) * dy) + Math.abs((q - y) * dx); if (u > 4 && u + w * 2.2 < bs) { bs = u + w * 2.2; best = e; } } best?.focus(); best?.scrollIntoView({ block: 'nearest' }); audio.sfxPlay('move');
}
function closeTop() { for (const s of ['opts', 'help']) if (!$(s).hidden) { $(s).hidden = true; return true; } return false; }
function escape_() { if (closeTop()) return; if (state === 'race') setPause(!paused); else if (state === 'setup') title(); else if (state === 'result') setup(); }
function wire() {
  const on = (id, f) => $(id).addEventListener('click', () => { audio.start(); audio.sfxPlay('ok'); f(); });
  on('play', setup); on('back', title); on('race', startRace); on('resume', () => setPause(false)); on('retry1', () => { $('pause').hidden = true; startRace(); audio.duck(false); }); on('quit1', () => { audio.duck(false); setup(); }); on('again', startRace); on('menu', setup); on('next', () => { pick.track = TRACKS[(TRACKS.findIndex((t) => t.id === pick.track) + 1) % TRACKS.length].id; startRace(); }); $('pauseBtn').onclick = () => setPause(true);
  document.addEventListener('click', (e) => { const o = e.target.closest('[data-open]'); if (o) { $(o.dataset.open).hidden = false; $(o.dataset.open).querySelector('.go').focus(); audio.start(); audio.sfxPlay('ok'); } if (e.target.closest('[data-close]')) { closeTop(); audio.sfxPlay('move'); } });
  addEventListener('pointerdown', () => audio.start(), { capture: true }); addEventListener('keydown', (e) => { audio.start(); if (e.code === 'Escape' || (e.code === 'KeyP' && state === 'race')) { e.preventDefault(); escape_(); return; } if (state === 'race' && !paused) return; const m = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.code]; if (m && !(document.activeElement.type === 'range' && m[0])) { e.preventDefault(); focusMove(...m); } });
  $('vMusic').value = opt.music; $('vSfx').value = opt.sfx; $('calm').checked = opt.calm; const save = () => store.set('opt', opt); $('vMusic').oninput = (e) => { opt.music = +e.target.value; audio.setVol({ music: opt.music }); save(); }; $('vSfx').oninput = (e) => { opt.sfx = +e.target.value; audio.setVol({ sfx: opt.sfx }); audio.sfxPlay('move'); save(); }; $('calm').onchange = (e) => { opt.calm = e.target.checked; save(); }; $('cine').checked = opt.cine; $('cine').onchange = (e) => { opt.cine = e.target.checked; save(); if (!opt.cine) { plans[0] = plans[1] = null; slowT = 0; body.classList.remove('cine'); } }; $('inkLook').checked = opt.ink; const lk = () => { eng.fx?.ink && (eng.fx.ink.value = opt.ink ? 1 : 0); }; $('inkLook').onchange = (e) => { opt.ink = e.target.checked; save(); lk(); }; $('chat').checked = opt.chat; $('chat').onchange = (e) => { opt.chat = e.target.checked; save(); if (!opt.chat) cards.forEach((c) => c.classList.remove('on')); };
  const L = () => { setLang(opt.lang); $('sub').textContent = T('sub'); $('tips').innerHTML = T('tips').map((x) => `<li>${x}</li>`).join(''); $('keyHead').innerHTML = `<tr>${T('keyHead').map((c) => `<th>${c}</th>`).join('')}</tr>`; $('keys').innerHTML = T('keys').map((r) => `<tr>${r.map((c, i) => (i ? `<td>${c}</td>` : `<th>${c}</th>`)).join('')}</tr>`).join(''); $('pads').innerHTML = Object.entries(T('pads')).map(([k, x]) => `<li><svg aria-hidden="true"><use href="#i-${k}"/></svg>${x}</li>`).join(''); document.querySelector('.lang').textContent = NAMES[opt.lang === 'ja' ? 'en' : 'ja']; seg($('quality'), Object.keys(QUALITY).map((k) => [k, T('q' + k)]), opt.quality, (v) => { opt.quality = v; save(); $('backend').textContent = T('reload'); }); seg($('langs'), Object.entries(NAMES), opt.lang, (v) => { opt.lang = v; save(); L(); if (state === 'setup') renderSetup(); $('langs').querySelector('[aria-pressed=true]').focus(); }); $('backend').textContent = T('engine', eng.backend || '…'); };
  L(); relabel = L; document.querySelector('.lang').onclick = () => { opt.lang = opt.lang === 'ja' ? 'en' : 'ja'; save(); L(); audio.sfxPlay('move'); };
  document.title = TITLE; $('logo').textContent = TITLE; preload();
  input.bindTouch($('touch')); const touch = () => { if (!input.touch.on) { input.touch.on = true; body.classList.add('touching'); } }; if (coarse) touch(); addEventListener('touchstart', touch, { passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) setPause(true); if (audio.c) document.hidden ? audio.c.suspend() : audio.c.resume(); }); addEventListener('resize', () => eng.resize());
  upright.addEventListener('change', () => { if (upright.matches) setPause(true); });
  const root = document.documentElement, tg = $('turnGo'); tg.hidden = !(screen.orientation?.lock && root.requestFullscreen); // Android can turn the screen itself, iPhones cannot
  tg.onclick = async () => { try { if (!document.fullscreenElement) await root.requestFullscreen(); await screen.orientation.lock('landscape'); } catch { tg.hidden = true; } };
  // framed on mrhakan.github.io: its window was minimised; frame() wakes up once the frame is on screen again
  addEventListener('message', (e) => { if (e.origin !== location.origin || e.data?.type !== 'game-pause') return; setPause(true); asleep = true; audio.c?.suspend(); });
}

/* ---------- döngü ---------- */
let repaint = false, last = 0, slow = 0, asleep = false, worked = false, touched = 0; // touched: when the player last did something
for (const e of ['pointerdown', 'pointermove', 'keydown']) addEventListener(e, () => { touched = performance.now(); }, { capture: true, passive: true });
/** Between races: build the picked track first, then the others in order, gently enough that the menus stay smooth, and not while somebody is choosing */
function chores() {
  if (state !== 'title' && state !== 'setup' && state !== 'result') return false; const i = TRACKS.findIndex((t) => t.id === pick.track), st = stages.get(pick.track);
  if (!jobs.list.length) { const next = TRACKS.map((_, k) => TRACKS[(i + k) % TRACKS.length].id).find((id) => !stages.has(id) && !failed.has(id)); if (st?.ready && humans() === 2 && !st.two) second(st); else if (next) want(next); }
  return performance.now() - touched > 1200 && jobs.tick(0.08);
}
/** A track is picked that is not built yet: hold the picture still and put everything into that track. Turning the camera meanwhile would only show how unevenly that work comes in */
function building() {
  const st = state === 'setup' && !failed.has(pick.track) && want(pick.track), on = !!st && !st.ready; body.classList.toggle('building', on); if (!on || repaint) { repaint = false; return false; }
  jobs.first(st.job); jobs.tick(1, 34); return true;
}
function frame(now) {
  if (asleep) { if (!window.frameElement?.getClientRects().length) return; asleep = false; last = now; audio.c?.resume(); }
  if (state === 'load' || upright.matches) { last = now; return; }
  if (building()) { last = now; pads(); return; }
  const raw = (now - last) / 1000; last = now; const dt = clamp(raw, 0, 0.06); if (!Q.has('sabit') && !worked) adapt(raw); step(dt); draw(paused ? 0 : dt); worked = chores(); pads(); // a frame that also built something says nothing about the graphics card
}
function pads() {
  for (const b of input.end()) { if (state === 'race' && !paused) { if (b === 9) setPause(true); } else if (b === 0) document.activeElement?.click?.(); else if (b === 1) escape_(); else if (b === 9 && paused) setPause(false); else if (b >= 12 && b <= 15) focusMove(...[[0, -1], [0, 1], [-1, 0], [1, 0]][b - 12]); }
}
function adapt(raw) { if (document.hidden || raw > 0.3) return; if (raw > 0.0235) slow += raw; else slow = Math.max(0, slow - raw); if (slow > 1.6 && eng.scale > 0.5) { eng.scale *= 0.85; slow = 0; eng.resize(); } }
function step(dt) {
  if (paused) { sdt = 0; return; } real += dt; slowT -= dt; if (slowT <= 0) slowTo = 1; if (state !== 'race') slowTo = 1; ts += (slowTo - ts) * (1 - Math.exp(-dt * (slowTo < ts ? 20 : 7))); if (Math.abs(1 - ts) < 0.004) ts = 1;
  sdt = dt * ts; passRest -= dt; chatRest -= dt; eng.fx.tick.value = real % 1000; audio.slow(ts); clock += sdt; U.time.value = clock; tick(sdt); tension(sdt);
}
function draw(dt) {
  U.flash.value *= Math.exp(-dt * 5.5); shakeAll = Math.max(0, shakeAll - dt * 1.6); stage.world.update(clock);
  const live = state === 'race'; views = [cams[0]];
  if (state === 'setup') { slots.forEach((c, i) => { if (c?.park && c.on && i < 2) { c.park.gasOn = 0.12; placeCraft(c, c.park, dt); } }); garage(dt); }
  else if (race) {
    race.racers.forEach((r, i) => { placeCraft(slots[i], r, paused ? 0 : sdt); if (r.boosting && !r.air && !paused && Math.random() < 0.6) burst(r, 1, (Math.random() - 0.5) * 1.4, 0.12, 9, 0.5, 0.035, HOT, 1); });
    if (ghost && slots[2]) { Object.assign(ghost.r, { dist: ghost.now[0], x: ghost.now[1], y: ghost.now[2], hd: ghost.now[3], v: 60 }); placeCraft(slots[2], ghost.r, dt); slots[2].g.visible = race.t > 0 && Math.abs(ghost.now[0] - race.racers[0].dist) > 7; }
    if (live) { const n = humans(); for (let i = 0; i < n; i++) { const r = race.racers[i]; chase(i, r, dt); direct(i, r, dt); }
      if (!paused) { const me = race.racers[0]; race.racers.forEach((r, i) => audio.engine(i, { v: r.v, gas: r.gasOn, boost: r.boosting || r.gustT > 0, air: r.air, flutter: !i && track.zone('tunnel', r.dist) ? Math.sin(r.dist / 14 * 6.283) * 0.8 : 0, ...(i >= n ? { far: Math.abs(r.dist - me.dist) + 2.5, dx: r.x - me.x, rel: (me.v - r.v) * Math.sign(r.dist - me.dist) } : {}) })); audio.grind(race.clash ? 1 : 0); }
      views = cams.slice(0, n); drawHud(); } else cinema(dt, race.racers[0]);
  }
  storm.update(dt, race?.strikes || [], (z, m) => frameMatrix(track, z.s, z.x, 0.12, m)); parts.flush(); rings.update(paused ? 0 : sdt); if (!paused) for (const n of ['hitA', 'hitB', 'focusA', 'focusB']) eng.fx[n].value = Math.max(0, eng.fx[n].value - dt * (n[0] === 'h' ? 9 : 2.1)); sun.intensity = mood.sunI + U.flash.value * 3;
  eng.render(scene, views.map((camera, i) => ({ camera, before() {
    const r = live ? race.racers[i] : race?.racers[0]; camS = r ? r.dist : -16; camera.updateMatrixWorld(); dive(camera); sky.position.copy(camera.position); sky.updateMatrixWorld(); stage.weather.track(camera.position, rigs[i].vel || v3.set(0, 0, 0)); stage.rain?.track(camera.position, rigs[i].vel || v3.set(0, 0, 0));
    if (r) toWorld(track, r.dist, r.x, 0, v1); else toWorld(track, -16, 0, 0, v1); sun.target.position.copy(v1); sun.target.updateMatrixWorld(); sun.position.copy(v1).addScaledVector(U.sunDir.value, 90); sun.updateMatrixWorld();
  } })));
}

/** Kamera yeraltına inince sis, ışık ve gökyüzü mağara karanlığına döner (her görünüm için ayrı) */
const cA = new THREE.Color();
function dive(cam) {
  const on = !!pal.under, k = on ? clamp((-cam.position.y - 2) / 12, 0, 1) : 0, inside = on && track.zone('tunnel', camS);
  U.under.value = k > 0.02 ? 1 : 0; sky.visible = k < 0.98; if (on) cA.set(pal.under).multiplyScalar(0.5);
  scene.fog.color.copy(mood.horizon); if (on) scene.fog.color.lerp(cA, k); scene.fog.density = lerp(mood.fog, 0.0085 + tens * 0.0025, k); scene.environmentIntensity = lerp(mood.env, 0.6 - tens * 0.25, k); sun.intensity = (mood.sunI + U.flash.value * 3) * (1 - k); fill.intensity = lerp(mood.fill, 1.9 - tens * 0.95, k); stage.weather.visible = !inside && track.curl(camS) < 0.9; audio.under(Math.max(k, track.dark(camS) * 0.75));
  if (!track.tube) return; const c = track.curl(camS), d = track.dark(camS), r = race?.racers[views.indexOf(cam)] || race?.racers[0]; // inside the pipe the day goes out; only the headlights are left
  sun.intensity *= 1 - c; scene.environmentIntensity *= (1 - c * 0.45) * (1 - d * 0.97); fill.intensity *= (1 + c * 0.5) * (1 - d * 0.96); scene.fog.color.lerp(cA.set('#080106'), c); scene.fog.density = lerp(scene.fog.density, 0.0035, c); beam.intensity = d * 260; glim.intensity = d * 34;
  if (r) { toWorld(track, r.dist + 2, r.x, 1.3, beam.position); toWorld(track, r.dist + 42, r.x + Math.sin(r.hd) * 40, 1, beam.target.position); beam.updateMatrixWorld(); beam.target.updateMatrixWorld(); toWorld(track, r.dist - 3.5, r.x, r.y + 3.6, glim.position); glim.updateMatrixWorld(); }
}
let camS = 0, views = [];
const broken = (e) => { console.error(e); go('load'); $('loadMsg').textContent = T('failed', e.message); };

async function boot() {
  lap('scripts'); if (TRACKS.some((t) => t.id === pick.track)) heights(pick.track); // the worker can start on the ground right away
  wire(); if (!('gpu' in navigator) && !document.createElement('canvas').getContext('webgl2')) { $('loadMsg').textContent = T('unsupported'); return; }
  await eng.init(opt.quality, { webgl: Q.has('webgl') }); lap('graphics'); relabel();
  sky = makeSky(); envScene = makeEnvScene(); pmrem = new THREE.PMREMGenerator(eng.r); scene.fog = new THREE.FogExp2('#fff', 0.0005);
  sun = new THREE.DirectionalLight('#fff', 2); if (eng.q.shadow) { sun.castShadow = true; sun.shadow.mapSize.setScalar(eng.q.shadow); const c = sun.shadow.camera; c.left = c.bottom = -34; c.right = c.top = 34; c.near = 1; c.far = 190; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05; }
  parts = new Particles(eng.q.bloom ? 1400 : 700); storm = new Storm(); rings = new Rings(); sky.userData.ink = 0; for (const o of [sky, parts.mesh, storm.group, rings.group]) inkify(o); eng.fx.ink.value = opt.ink ? 1 : 0; scene.add(rings.group, fill, sky, sun, sun.target, beam, beam.target, glim, parts.mesh, storm.group);
  if (!TRACKS.some((t) => t.id === pick.track)) pick.track = 'fener'; eng.resize(); setPalette(PALETTES[pick.track]); setMood(pick.track, 0); skylight();
  for (const c of CRAFTS) build(c.id, false); const st = want(pick.track); eng.prime(); lap('cars'); await jobs.finish(st.job); lap('track'); enter(st); demo(); draw(0); await Promise.all([eng.idle().then(() => lap('picture')), Q.has('test') || intro()]); title(); lap('title'); if (laps) { laps.push(laps.gap()); showLaps(); }
  if (Q.has('test')) { window.__g = { eng, scene, cams, go, pick, startRace, setup, title, step, draw, input, get race() { return race; }, get state() { return state; }, set pilots(p) { pilots = p; }, get pilots() { return pilots; }, Pilot, LEVELS, get track() { return track; }, jobs, stages, async loadTrack(id) { const st = want(id); await jobs.finish(st.job); enter(st); }, U, audio, rigs, plans, wham, impact, slowmo, cut, opt, get ts() { return ts; }, talk, get tens() { return tens; }, get stage() { return stage; }, set tens(v) { tens = v; mood = setMood(track.def.id, v); } }; }
  else { last = performance.now(); eng.r.setAnimationLoop(frame); }
}
boot().catch(broken);
