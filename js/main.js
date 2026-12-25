import * as THREE from 'three/webgpu';
import { TITLE } from './config.js';
import { t as T, setLang, lang, LANGS, NAMES } from './i18n.js';
import { TRACKS, Track, clamp, lerp } from './track.js';
import { CRAFTS, LEVELS, Racer, Pilot, Race } from './sim.js';
import { Engine, QUALITY } from './engine.js';
import { PALETTES, setPalette, makeSky, makeSea, makeEnvScene, U } from './sky.js';
import { buildRoad, toWorld, frameMatrix, tunnelParts } from './road.js';
import { buildWorld } from './world.js';
import { buildCraft, JET } from './crafts.js';
import { Particles, Trail, Storm, makeWeather } from './fx.js';
import { Audio } from './audio.js';
import { Input } from './input.js';
import { flagCanvas, plain } from './flags.js';

const $ = (id) => document.getElementById(id), body = document.body, Q = new URLSearchParams(location.search);
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('fmini.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('fmini.' + k, JSON.stringify(v)); } catch {} } };
const coarse = matchMedia('(pointer:coarse)').matches;
const opt = { quality: coarse ? 'balanced' : 'high', music: 0.6, sfx: 0.8, calm: matchMedia('(prefers-reduced-motion:reduce)').matches, ...store.get('opt', {}) };
if (LANGS[Q.get('lang')]) opt.lang = Q.get('lang'); if (!LANGS[opt.lang]) opt.lang = (navigator.language || 'en').startsWith('ja') ? 'ja' : 'en'; let relabel = () => {};
if (QUALITY[Q.get('gfx')]) opt.quality = Q.get('gfx');
const pick = { mode: 'duel', track: 'fener', level: 'kaptan', craft: ['marti', 'vatoz'], ...store.get('pick', {}) };
const KMH = 3.6 * 1.5, fmt = (t) => (t == null || !isFinite(t) ? '–' : `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`);

const eng = new Engine($('gl')), audio = new Audio(), input = new Input(), scene = new THREE.Scene();
let state = 'load', track, pal, stage, sky, sea, sun, envScene, pmrem, parts, storm, race = null, pilots = [], ghost = null, tape = null, clock = 0, paused = false, shakeAll = 0;
const fill = new THREE.AmbientLight('#ffe8cc', 0.5), cams = [0, 1].map(() => new THREE.PerspectiveCamera(66, 1, 0.35, 9000)), rigs = [{}, {}], slots = [null, null, null];
audio.setVol({ music: opt.music, sfx: opt.sfx });

/* ---------- sahne ---------- */
function dispose(o) { o.traverse((m) => { m.geometry?.dispose(); for (const q of [m.material].flat()) if (q) { q.map?.dispose(); q.dispose(); } if (m.isInstancedMesh) m.dispose(); }); }
function loadTrack(id) {
  if (track?.def.id === id) return;
  if (stage) { scene.remove(stage.root); dispose(stage.root); scene.remove(stage.weather); dispose(stage.weather); scene.remove(sea); dispose(sea); }
  track = new Track(TRACKS.find((t) => t.id === id)); pal = PALETTES[id]; setPalette(pal);
  const root = new THREE.Group(), world = buildWorld(track, pal, id, eng.q); root.add(buildRoad(track, pal), world.group); scene.add(root);
  const parts_ = tunnelParts(track); sea = makeSea(eng.q.detail, parts_?.holes, track.hw + 1.5); scene.add(sea);
  const weather = makeWeather(pal.weather, eng.q.weather); scene.add(weather); stage = { root, world, weather };
  sun.color.set(pal.sun); sun.intensity = pal.sunI; scene.environmentIntensity = pal.env; fill.intensity = pal.fill; eng.r.toneMappingExposure = pal.exposure; scene.fog.color.set(pal.horizon); scene.fog.density = pal.fog;
  const old = scene.environment; scene.environment = pmrem.fromScene(envScene, 0, 0.1, 100).texture; old?.dispose();
  mapBase = null;
}
function setCraft(slot, id, holo = false) {
  const c = slots[slot]; if (c?.id === id) return c;
  if (c) { scene.remove(c.g, c.g.userData.shadow); c.trails.forEach((t) => scene.remove(t.mesh)); }
  const g = buildCraft(id); g.matrixAutoUpdate = false;
  if (holo) { const m = new THREE.MeshBasicNodeMaterial({ color: '#7fd8ff', transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending }); g.traverse((o) => { if (o.isMesh) { o.material = m; o.castShadow = false; } }); }
  else scene.add(g.userData.shadow);
  const trails = holo ? [] : g.userData.tips.map(() => new Trail(JET[id])); if (!holo) for (const s of [-1, 1]) trails.push(Object.assign(new Trail('#000', 60, { width: 0.26, dark: true }), { wheel: s })); trails.forEach((t) => scene.add(t.mesh)); scene.add(g); return (slots[slot] = { id, g, trails, spin: 0, roll: 0, pitch: 0, bob: slot * 2 });
}
function showCrafts(n) { slots.forEach((c, i) => { if (!c) return; const v = i === 2 ? !!ghost : i < n; c.g.visible = v; c.g.userData.shadow.visible = v; c.trails.forEach((t) => (t.mesh.visible = v)); }); }

const M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), E = new THREE.Euler(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), up = new THREE.Vector3();
function placeCraft(c, r, dt) {
  const u = c.g.userData, k = Math.min(1, dt * 9), lean = r.steer * (r.drifting ? 0.09 : 0.05) + r.dashV * 0.006, jit = r.air ? 0 : (Math.random() - 0.5) * 0.018 * Math.min(1, r.v / 60);
  c.roll = lerp(c.roll, r.air ? -r.steer * 0.3 : 0, k * 0.6); c.lean = lerp(c.lean || 0, lean, k); c.squat = lerp(c.squat || 0, r.boosting || r.gustT > 0 ? 0.035 : r.gasOn > 0.3 ? 0.012 : -0.015, k); c.pitch = lerp(c.pitch, r.air ? clamp(r.vy * 0.014, -0.32, 0.28) : 0, k); c.yaw = lerp(c.yaw || 0, r.drifting ? r.steer * 0.3 : 0, k * 0.7);
  frameMatrix(track, r.dist, r.x, r.y + 0.62, M); E.set(c.pitch, -r.hd * 1.05 - c.yaw + (r.spin > 0 ? Math.sin(clock * 24) * 0.3 : 0), c.roll, 'YXZ'); M.multiply(M2.makeRotationFromEuler(E)); c.g.matrix.copy(M); c.g.matrixWorldNeedsUpdate = true;
  u.body.rotation.set(c.squat, 0, c.lean); u.body.position.y = jit; c.spin -= r.v * dt / 0.55; for (const w of u.wheels) { w.spin.rotation.x = c.spin; if (w.front) w.piv.rotation.y = -r.steer * 0.34 + c.yaw * 0.8; w.piv.position.y = w.r - 0.6 - (r.air ? 0.12 : 0) + (r.air ? 0 : Math.random() * 0.012); }
  c.g.visible = c.on !== false && !(r.out > 0 && r.y < -40) && !(r.safe > 0 && Math.sin(clock * 40) > 0.4) && !(r.out > 0 && !r.air);
  u.set(r.gasOn || 0, r.boosting || r.gustT > 0 ? 1 : 0);
  const sf = track.surface(r.dist), sh = u.shadow; if (sf && r.y > -1) { frameMatrix(track, r.dist, r.x, sf.y + 0.07, sh.matrix); sh.matrixWorldNeedsUpdate = true; u.shadowFade.value = clamp(1 - (r.y - sf.y) * 0.05, 0.25, 1); sh.visible = c.g.visible; } else sh.visible = false;
  const glow = r.v < 20 ? 0 : r.boosting || r.gustT > 0 ? 0.85 : r.drifting ? 0.7 : 0.12 + r.draft * 0.3; up.setFromMatrixColumn(M, 1);
  const skid = (r.drifting || r.spin > 0) && !r.air ? 0.6 : 0; v3.setFromMatrixColumn(M, 0);
  if (skid && dt > 0 && live()) for (const s of [-1, 1]) if (Math.random() < 0.7) { v1.set(s * u.rear[0], -0.45, u.rear[1] + 0.5).applyMatrix4(M); const f = track.frame(r.dist); v2.set(...f.t).multiplyScalar(r.v * 0.55).add(new THREE.Vector3(Math.random() * 4 - 2, 1 + Math.random() * 3, Math.random() * 4 - 2)); parts.emit(v1, v2, 0.5 + Math.random() * 0.5, 0.75, [0.72, 0.74, 0.78]); }
  c.trails.forEach((t, i) => { if (t.wheel) v1.set(t.wheel * u.rear[0], -0.57, u.rear[1]).applyMatrix4(M); else v1.set(...u.tips[i]).applyMatrix4(M); if (r.out > 0) t.reset(); else if (dt > 0) t.wheel ? t.push(v1, v3, skid) : t.push(v1, up, glow); t.mesh.visible = c.g.visible && r.v > 5; });
}

const live = () => state === 'race' || state === 'title';

/* ---------- kameralar ---------- */
function chase(i, r, dt) {
  const c = cams[i], g = rigs[i], f = track.frame(r.dist), k = (n) => 1 - Math.exp(-n * dt), sp = r.v / 120;
  if (g.owner !== r || g.reset) { Object.assign(g, { owner: r, hd: r.hd, x: r.x, y: r.y, fov: 66, back: 8, kick: 0, reset: false, up: new THREE.Vector3(...f.u) }); }
  g.hd = lerp(g.hd, r.hd * 0.62 + r.steer * 0.05, k(7)); g.x = lerp(g.x, r.x, k(11)); g.y = lerp(g.y, Math.max(r.y, -4), k(r.air ? 10 : 16)); g.kick = Math.max(0, g.kick - dt * 2.6);
  const fast = r.boosting || r.gustT > 0 ? 1 : 0, por = c.aspect < 1 ? (1 / c.aspect - 1) * 14 : 0; g.fov = lerp(g.fov, 60 + sp * 17 + fast * 13 + por, k(4)); g.back = lerp(g.back, 8 + sp * 0.6 + fast * 1.5, k(3)); g.up.lerp(v3.set(...f.u), k(10)).normalize();
  toWorld(track, r.dist, g.x, g.y + 1, v1); const cs = Math.cos(g.hd), sn = Math.sin(g.hd); v2.set(f.t[0] * cs + f.r[0] * sn, f.t[1] * cs + f.r[1] * sn, f.t[2] * cs + f.r[2] * sn);
  const q = opt.calm ? 0 : (g.kick * 0.5 + shakeAll * 0.5 + Math.max(0, sp - 0.75) * 0.05 + fast * 0.03);
  c.position.copy(v1).addScaledVector(v2, -g.back).addScaledVector(g.up, 2.75); c.position.x += (Math.random() - 0.5) * q; c.position.y += (Math.random() - 0.5) * q;
  c.up.copy(g.up); v3.copy(v1).addScaledVector(v2, 18).addScaledVector(g.up, 0.4); c.lookAt(v3); c.rotateZ(-r.steer * 0.035 * Math.min(1, sp * 1.4)); c.fov = g.fov;
  (g.vel ||= new THREE.Vector3()).copy(v2).multiplyScalar(r.v);
  const b = i ? eng.fx.blurB : eng.fx.blurA; b.value = opt.calm ? 0 : lerp(b.value, clamp(sp - 0.55, 0, 1) * 0.07 + fast * 0.13, k(5));
  const fd = i ? eng.fx.fadeB : eng.fx.fadeA; fd.value = r.out > 0 ? clamp(1 - r.out / 0.4, 0, 1) : Math.max(0, fd.value - dt * 3);
}
function garage(dt) {
  const c = cams[0], two = pick.mode === 'two', wide = innerWidth > 700 && innerWidth > innerHeight, lit = U.sunDir.value.dot(v3.set(...track.frame(-16).r)) < 0 ? -1 : 1, a = lit * (0.66 + Math.sin(clock * 0.22) * 0.3), d = (two ? 14.5 : 11.6) * (wide ? 1 : Math.max(1.05, 1.5 / Math.max(c.aspect, 0.35) * 0.62));
  frameMatrix(track, -16, 0, 0, M); v1.set(Math.sin(a) * d, 2.4 + Math.sin(clock * 0.31) * 0.5, -Math.cos(a) * d).applyMatrix4(M); c.position.copy(v1); c.up.set(0, 1, 0); v2.set(0, 0.6, 0).applyMatrix4(M); c.lookAt(v2); c.fov = 42;
  if (wide) c.setViewOffset(100, 100, Math.min(26, 21500 / innerWidth), 2, 100, 100); else c.setViewOffset(100, 100, 0, 27, 100, 100);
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
  const c = cams[0]; c.clearViewOffset(); shot.t += dt; if (shot.t > 5.5) shot = { i: (shot.i + 1) % SHOTS.length, t: 0 }; if (shot.i % 2 && (track.zone('tunnel', r.dist) || track.zone('tunnel', r.dist + 170))) shot = { i: shot.i - 1, t: 0 };
  SHOTS[shot.i](c, r, shot.t, shot); c.up.set(0, 1, 0); toWorld(track, r.dist, r.x, r.y + 1, v1); c.lookAt(v1); if (c.aspect < 1) c.fov *= 1.3;
  const f = track.frame(r.dist); (rigs[0].vel ||= new THREE.Vector3()).set(...f.t).multiplyScalar(shot.i === 1 ? 0 : r.v); eng.fx.blurA.value = 0; eng.fx.fadeA.value = 0;
}

/* ---------- efekt ve ses olayları ---------- */
const HOT = [3.2, 2, 0.7], MIST = [0.75, 0.82, 0.88];
function burst(r, n, x, y, spd, life, size, col, spread = 1) {
  const f = track.frame(r.dist); toWorld(track, r.dist, r.x + x, r.y + y, v1);
  for (let i = 0; i < n; i++) { const a = (Math.random() - 0.5) * spread, b = Math.random() * spread, s = spd * (0.4 + Math.random()); v2.set(...f.t).multiplyScalar(r.v * (0.35 + Math.random() * 0.4)).add(v3.set(...f.u).multiplyScalar(b * s)).add(v3.set(...f.r).multiplyScalar(a * s - Math.sign(x) * s * 0.4)); parts.emit(v1, v2, life * (0.5 + Math.random()), size * (0.6 + Math.random() * 0.8), col); }
}
function say(i, t, cls = '') { const m = huds[i]?.msg; if (!m) return; m.textContent = t; m.className = 'msg ' + cls; void m.offsetWidth; m.classList.add('show'); }
function events(r, i, human) {
  const g = rigs[i], P = (n, k) => human && audio.sfxPlay(n, k), kick = (k) => { if (human) g.kick = Math.min(1.4, Math.max(g.kick || 0, k)); };
  for (const e of r.events) switch (e.type) {
    case 'launch': P(['stall', 'gust', 'perfect'][e.q]); if (human) say(i, T('launch')[e.q], ['bad', '', 'warn'][e.q]); if (e.q === 2) { kick(0.7); burst(r, 40, 0, 0.2, 14, 1, 1.1, MIST, 2.4); } break;
    case 'boost': P('boost'); kick(0.5); burst(r, 14, 0, 0.4, 12, 0.7, 0.8, MIST, 2); break;
    case 'gust': P('gust'); kick(0.35); break;
    case 'charge': P('charge'); kick(0.6); if (human) say(i, T('charge'), 'warn'); burst(r, 40, 0, 0.6, 24, 0.7, 0.05, [1, 2.4, 4.4], 2.4); break;
    case 'zap': P('wreck'); kick(1.4); if (human) say(i, T('zap'), 'bad'); burst(r, 60, 0, 0.8, 30, 0.8, 0.05, [1.4, 2.6, 5], 3); break;
    case 'dash': P('dash'); burst(r, 10, -e.dir * 1.6, 0.4, 16, 0.4, 0.6, MIST, 1.2); break;
    case 'bump': P('bump', e.hit); kick(Math.min(1, 0.2 + e.hit * 0.025)); burst(r, Math.min(46, 8 + e.hit), e.side * 1.7, 0.8, 22, 0.6, 0.045, HOT, 2.2); break;
    case 'rail': P('rail', e.hit); kick(Math.min(1.1, 0.2 + e.hit * 0.03)); burst(r, Math.min(50, 10 + e.hit * 1.4), e.side * 1.9, 0.7, 20, 0.7, 0.045, HOT, 2); break;
    case 'scrape': if (Math.random() < 0.3) { P('scrape'); burst(r, 2, e.side * 1.9, 0.6, 14, 0.5, 0.035, HOT, 1.4); } break;
    case 'jump': P('jump'); break;
    case 'land': P('land'); kick(Math.min(1, e.hit * 0.045)); burst(r, 26, 0, 0.1, 18, 0.8, 1, MIST, 3); break;
    case 'fall': P('fall'); if (human) say(i, T('fall'), 'bad'); splash(r); break;
    case 'wreck': P('wreck'); kick(1.4); if (human) say(i, T('wreck'), 'bad'); burst(r, 90, 0, 0.8, 30, 1.2, 0.06, HOT, 3); burst(r, 26, 0, 0.8, 12, 1.6, 2, [0.16, 0.16, 0.18], 2); break;
    case 'respawn': if (human) g.reset = true; slots[i]?.trails.forEach((t) => t.reset()); break;
    case 'lap': P('lap'); if (human) say(i, e.lap === race.laps ? T('final') : T('lapN', e.lap), e.lap === race.laps ? 'warn' : ''); break;
    case 'finish': if (human) say(i, T('finish'), 'warn'); break;
  }
  r.events.length = 0;
}
function splash(r) { toWorld(track, r.dist, r.x, 0, v1); v1.y = 0.5; for (let i = 0; i < 70; i++) { v2.set((Math.random() - 0.5) * 26, 16 + Math.random() * 38, (Math.random() - 0.5) * 26); parts.emit(v1, v2, 0.8 + Math.random() * 1.2, 1.6 + Math.random() * 2.4, [0.8, 0.9, 0.95]); } }

/* ---------- gösterge ---------- */
let huds = [], mapBase = null;
function makeHuds(n) {
  $('huds').innerHTML = Array.from({ length: n }, () => `<div class="hud"><div class="tl"><div class="place"></div><div class="lap"></div></div><div class="tr"><div class="time"></div><div class="gap"></div></div><div class="bl"><div class="kmh"><span></span><small>${T('kmh')}</small></div><div class="meter wind"><i></i></div><div class="meter hull"><i></i></div><div class="meterlab"><span>${T('wind')}</span><span>${T('hull')}</span></div></div><div class="msg"></div></div>`).join('');
  huds = [...document.querySelectorAll('.hud')].map((h) => ({ place: h.querySelector('.place'), lap: h.querySelector('.lap'), time: h.querySelector('.time'), gap: h.querySelector('.gap'), kmh: h.querySelector('.kmh span'), wind: h.querySelector('.wind'), hull: h.querySelector('.hull'), msg: h.querySelector('.msg'), c: {} }));
  body.classList.toggle('two', n > 1);
}
function put(h, k, v, fn) { if (h.c[k] !== v) { h.c[k] = v; fn ? fn(v) : (h[k].innerHTML = v); } }
function drawHud() {
  const solo = race.racers.length < 2;
  huds.forEach((h, i) => {
    const r = race.racers[i]; if (!r) return; const o = race.racers[1 - i];
    put(h, 'place', solo ? '' : `${race.place(r)}<small>${T('place')[race.place(r) - 1]}</small>`); put(h, 'lap', `${T('lapOf', race.lap(r), race.laps)}<span>${r.lapTimes.length ? fmt(r.lapTimes.at(-1)) : ''}</span>`);
    put(h, 'time', fmt(Math.max(0, r.finish ?? race.t))); put(h, 'kmh', String(Math.round(r.v * KMH)));
    let g = ''; if (o && race.t > 0) { const d = r.dist - o.dist, s = d / Math.max(30, (d > 0 ? o : r).v); g = `${s >= 0 ? '+' : '−'}${Math.min(99, Math.abs(s)).toFixed(1)}`; } else if (ghost && race.t > 0) { const d = r.dist - ghost.now[0], s = d / Math.max(30, r.v); g = `${s >= 0 ? '+' : '−'}${Math.min(99, Math.abs(s)).toFixed(1)}`; }
    put(h, 'gap', g); put(h, 'gc', g[0] === '+' ? 'gap up' : 'gap dn', (v) => (h.gap.className = v));
    put(h, 'w', Math.round(r.wind), (v) => { h.wind.firstChild.style.transform = `scaleX(${v / 100})`; h.wind.classList.toggle('full', v > 60); }); put(h, 'hl', Math.round(r.hull), (v) => { h.hull.firstChild.style.transform = `scaleX(${v / 100})`; h.hull.classList.toggle('low', v < 35); });
  });
  drawMap();
}
const COL = { marti: '#fbf8ef', vatoz: '#a37bff', kilic: '#ffc917', yengec: '#ff8a2a' };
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
function go(s) { state = s; body.dataset.state = s; input.capture = s === 'race'; show(s === 'race' ? null : s); if (s !== 'race') body.classList.remove('count'); const f = { title: 'play', setup: 'race', result: 'next' }[s]; if (f && !coarse) $(f).focus({ preventScroll: true }); }
function demo() {
  ghost = null; const A = CRAFTS[Math.floor(Math.random() * 2)], B = CRAFTS[2 + Math.floor(Math.random() * 2)]; setCraft(0, A.id); setCraft(1, B.id); if (slots[2]) slots[2].g.visible = false;
  race = new Race(track, [new Racer(track, A, { x: -4, dist: track.length * 0.02 }), new Racer(track, B, { x: 4, dist: track.length * 0.018 })], { laps: 99, countdown: 0 }); race.racers.forEach((r) => (r.v = 90)); pilots = [new Pilot(LEVELS[1], 1), new Pilot(LEVELS[1], 2)]; showCrafts(2); shot = { i: 0, t: 0 };
}
function title() { paused = false; audio.enginesOff(); audio.play('menu'); demo(); go('title'); }
async function setup() {
  paused = false; audio.enginesOff(); audio.play('menu'); go('setup'); renderSetup(); race = null; ghost = null; loadTrack(pick.track); garageCrafts();
}
function garageCrafts() {
  const two = pick.mode === 'two'; setCraft(0, pick.craft[0]); if (two) setCraft(1, pick.craft[1]); if (slots[2]) slots[2].g.visible = false;
  slots.forEach((c, i) => { if (!c || i > 1) return; c.on = i === 0 || two; c.g.visible = c.on; c.g.userData.shadow.visible = c.on; c.park = new Racer(track, CRAFTS[0], { dist: -16, x: two ? (i ? 2.9 : -2.9) * (U.sunDir.value.dot(v3.set(...track.frame(-16).r)) < 0 ? -1 : 1) * -1 : 0 }); c.trails.forEach((t) => { t.reset(); t.mesh.visible = false; }); });
}
function startRace() {
  store.set('pick', pick); loadTrack(pick.track); audio.start(); cams.forEach((c) => c.clearViewOffset()); paused = false; pickResult = null;
  const two = pick.mode === 'two', solo = pick.mode === 'time', C = (id) => CRAFTS.find((c) => c.id === id), lv = LEVELS.find((l) => l.id === pick.level);
  let rival = pick.craft[1]; if (!two && rival === pick.craft[0]) rival = CRAFTS[(CRAFTS.findIndex((c) => c.id === rival) + 1) % 4].id;
  const rs = [new Racer(track, C(pick.craft[0]), { x: solo ? 0 : -5, name: two ? T('p1') : T('you') })]; if (!solo) rs.push(new Racer(track, C(two ? pick.craft[1] : rival), { x: 5, name: two ? T('p2') : T('crafts.' + rival)[0] }));
  race = new Race(track, rs); pilots = [null, !two && !solo ? new Pilot(lv, 5) : null]; setCraft(0, rs[0].craft.id); if (rs[1]) setCraft(1, rs[1].craft.id); slots.forEach((c) => { if (c) c.on = true; });
  ghost = null; tape = null; if (solo) { tape = []; const g = store.get('ghost.' + track.def.id, null); if (g) { ghost = { ...g, now: [-24, 0, 0, 0], r: new Racer(track, C(g.craft)) }; if (slots[2]?.id !== g.craft) setCraft(2, g.craft, true); } }
  showCrafts(rs.length); rigs.forEach((g) => (g.reset = true)); makeHuds(two ? 2 : 1); U.flash.value = 0; count = -1; go('race'); body.classList.add('count'); document.activeElement?.blur?.();
  $('start').querySelector('p').textContent = T(body.classList.contains('touching') ? 'gaugeTouch' : 'gauge');
  audio.engines(two ? 2 : 1); audio.play(track.def.id);
}
let count = -1, pickResult = null, endT = 0;
const humans = () => (pick.mode === 'two' ? 2 : 1);
function setPause(on) { if (state !== 'race' || on === paused) return; paused = on; $('pause').hidden = !on; input.capture = !on; audio.duck(on); audio.eng.forEach((e) => { if (on) { e.out.gain.setTargetAtTime(0, audio.c.currentTime, 0.03); e.wg.gain.setTargetAtTime(0, audio.c.currentTime, 0.03); } }); if (on) $('resume').focus(); }

function tick(dt) {
  if (!race || paused) return;
  const live = state === 'race', n = Math.max(1, Math.ceil(dt * 120)), h = dt / n, two = pick.mode === 'two';
  const ins = race.racers.map((r, i) => { if (!live || pilots[i]) return null; const q = input.read(i, two); if (input.touch.on && i === 0 && race.t >= 0) q.gas = 1; return q; });
  if (live && pilots[1]) { const me = race.racers[0], ai = race.racers[1], lv = pilots[1].lv, d = me.dist - ai.dist; ai.pace = lv.pace * (1 + clamp(d / 420, -0.07, 0.06)); }
  for (let q = 0; q < n; q++) { race.step(h, race.racers.map((r, i) => (ins[i] ? (q ? { ...ins[i], dash: 0 } : ins[i]) : race.t > -0.25 || !live ? pilots[i]?.think(h, r, race) : null))); }
  race.racers.forEach((r, i) => events(r, i, live && !pilots[i]));
  for (const e of race.events) if (e.type === 'strike') { toWorld(track, e.z.s, e.z.x, 0, v1); storm.strike(v1); U.flash.value = opt.calm ? 0.08 : 0.55; if (live) audio.sfxPlay('thunder'); shakeAll = 0.6; for (let i = 0; i < 40; i++) parts.emit(v1, v2.set((Math.random() - 0.5) * 40, Math.random() * 26, (Math.random() - 0.5) * 40), 0.8, 0.05, [1.4, 2.6, 5]); } race.events.length = 0;
  if (!live) return;
  if (race.t < 0.9) { const c = race.t >= 0 ? 3 : Math.floor(race.t + 4) - 1; if (c !== count) { count = c; const fl = $('start').querySelectorAll('canvas'); fl.forEach((f, i) => f.classList.toggle('on', i <= Math.min(2, c))); if (c >= 0 && c < 3) audio.sfxPlay('count'); if (c === 3) audio.sfxPlay('go'); } $('start').querySelector('b').style.left = clamp((race.t + 3) / 3.1, 0, 1) * 100 + '%'; } else body.classList.remove('count');
  if (tape && race.racers[0].finish === null && race.t >= 0 && race.t * 15 >= tape.length) { const r = race.racers[0]; tape.push([+r.dist.toFixed(1), +r.x.toFixed(2), +r.y.toFixed(2), +r.hd.toFixed(3)]); }
  if (ghost) { const f = Math.max(0, race.t) * 15, a = ghost.tape[Math.min(ghost.tape.length - 1, Math.floor(f))], b = ghost.tape[Math.min(ghost.tape.length - 1, Math.floor(f) + 1)], w = f % 1; ghost.now = a.map((x, i) => lerp(x, b[i], w)); }
  const done = race.racers.slice(0, humans()).every((r) => r.finish !== null) || (two && race.racers.some((r) => r.finish !== null && race.t - r.finish > 25));
  if (done && !pickResult) { pickResult = true; endT = 2.1; } if (pickResult && endT > 0) { endT -= dt; if (endT <= 0) finish(); }
}
function finish() {
  const me = race.racers[0], id = track.def.id, rec = store.get('best', {}), b = rec[id] || {}, two = pick.mode === 'two', trackName = T('tracks.' + id)[0], order = [...race.racers].sort((a, z) => race.place(a) - race.place(z)); let sub = '';
  const hs = race.racers.slice(0, humans()).filter((r) => r.finish !== null), bestLap = Math.min(...hs.flatMap((r) => r.lapTimes)), bestTot = Math.min(...hs.map((r) => r.finish)), newLap = !(b.lap <= bestLap), newTot = !(b.total <= bestTot);
  if (tape && newTot) store.set('ghost.' + id, { craft: me.craft.id, tape }); rec[id] = { lap: newLap ? bestLap : b.lap, total: newTot ? bestTot : b.total }; store.set('best', rec);
  const won = order[0] === me; $('resTitle').textContent = two ? T('wins', order[0].name) : T(tape ? (newTot ? 'record' : 'done') : won ? 'win' : 'lose');
  if (order[1]) { const d = order[1].finish !== null ? order[1].finish - order[0].finish : (order[0].dist - order[1].dist) / 100; sub = T('margin', trackName, d.toFixed(2)) + ' '; } else sub = trackName + (lang() === 'ja' ? '。' : '. '); $('resSub').textContent = sub + T('best', fmt(rec[id].total), fmt(rec[id].lap));
  $('resHead').innerHTML = '<th></th>' + order.map((r) => `<th>${r.name}</th>`).join('');
  $('resBody').innerHTML = Array.from({ length: race.laps }, (_, l) => `<tr><td>${T('lapN', l + 1)}</td>${order.map((r) => `<td class="${r.lapTimes[l] === bestLap ? 'best' : ''}">${fmt(r.lapTimes[l])}</td>`).join('')}</tr>`).join('') + `<tr><td>${T('total')}</td>${order.map((r) => `<td>${fmt(r.finish)}</td>`).join('')}</tr>`;
  audio.sfxPlay(won || two || tape ? 'win' : 'lose'); audio.enginesOff(); shot = { i: 3, t: 0 }; go('result');
}

/* ---------- menüler ---------- */
const MODES = ['duel', 'two', 'time'];
function seg(el, items, cur, on) { el.innerHTML = items.map(([id, n]) => `<button data-v="${id}" aria-pressed="${id === cur}">${n}</button>`).join(''); el.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; [...el.children].forEach((c) => c.setAttribute('aria-pressed', c === b)); audio.sfxPlay('move'); on(b.dataset.v); }; }
const paths = TRACKS.map((d) => { const t = new Track(d), b = trackPath(t); return `<svg viewBox="${b.x0 - 40} ${b.z0 - 40} ${b.w + 80} ${b.h + 80}" aria-hidden="true"><path d="M${t.pos.filter((_, i) => i % 4 === 0).map((p) => p[0].toFixed(0) + ' ' + p[2].toFixed(0)).join('L')}Z"/></svg>`; });
function renderSetup() {
  const two = pick.mode === 'two'; $('setup').classList.toggle('solo', !two);
  seg($('mode'), MODES.map((k) => [k, T(k)]), pick.mode, (v) => { pick.mode = v; renderSetup(); garageCrafts(); $('mode').querySelector('[aria-pressed=true]').focus(); });
  $('tracks').innerHTML = TRACKS.map((t, i) => `<button data-v="${t.id}" aria-pressed="${t.id === pick.track}">${paths[i]}<span>${T('tracks.' + t.id)[0]}</span></button>`).join('');
  $('tracks').onclick = (e) => { const b = e.target.closest('button'); if (!b || b.dataset.v === pick.track) return; pick.track = b.dataset.v; [...$('tracks').children].forEach((c) => c.setAttribute('aria-pressed', c === b)); info(); audio.sfxPlay('move'); eng.fx.fadeA.value = 1; setTimeout(() => { loadTrack(pick.track); garageCrafts(); }, 30); };
  const info = () => { const [, lv, blurb] = T('tracks.' + pick.track), b = store.get('best', {})[pick.track]; $('trackInfo').innerHTML = `<b>${lv}</b> ${blurb} ${b ? T('yourBest', fmt(b.total)) : ''}`; }; info();
  $('lvBox').hidden = pick.mode !== 'duel'; seg($('level'), LEVELS.map((l) => [l.id, T('levels.' + l.id)]), pick.level, (v) => (pick.level = v));
  const el = document.querySelector('.crafts'); el.innerHTML = (two ? [0, 1] : [0]).map((i) => { const c = CRAFTS.find((q) => q.id === pick.craft[i]); return `<div class="craft" data-i="${i}">${two ? `<div class="who">${T('p' + (i + 1))}</div>` : ''}<div class="name">${T('crafts.' + c.id)[0]}</div><div class="bars">${T('stats').map((n, k) => `<span>${n}</span><i style="--v:${c.bars[k] * 10}%"></i>`).join('')}</div><div class="pick"><button data-d="-1" aria-label="${T('prev')}">◀</button><span>${T('crafts.' + c.id)[1]}</span><button data-d="1" aria-label="${T('nextC')}">▶</button></div></div>`; }).join('');
  el.onclick = (e) => { const b = e.target.closest('[data-d]'); if (!b) return; const i = +b.closest('.craft').dataset.i, k = CRAFTS.findIndex((c) => c.id === pick.craft[i]), d = +b.dataset.d; pick.craft[i] = CRAFTS[(k + d + 4) % 4].id; audio.sfxPlay('move'); renderSetup(); garageCrafts(); el.querySelector(`[data-i="${i}"] [data-d="${d}"]`).focus(); };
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
  $('vMusic').value = opt.music; $('vSfx').value = opt.sfx; $('calm').checked = opt.calm; const save = () => store.set('opt', opt); $('vMusic').oninput = (e) => { opt.music = +e.target.value; audio.setVol({ music: opt.music }); save(); }; $('vSfx').oninput = (e) => { opt.sfx = +e.target.value; audio.setVol({ sfx: opt.sfx }); audio.sfxPlay('move'); save(); }; $('calm').onchange = (e) => { opt.calm = e.target.checked; save(); };
  const L = () => { setLang(opt.lang); $('sub').textContent = T('sub'); $('tips').innerHTML = T('tips').map((x) => `<li>${x}</li>`).join(''); $('keyHead').innerHTML = `<tr>${T('keyHead').map((c) => `<th>${c}</th>`).join('')}</tr>`; $('keys').innerHTML = T('keys').map((r) => `<tr>${r.map((c, i) => (i ? `<td>${c}</td>` : `<th>${c}</th>`)).join('')}</tr>`).join(''); document.querySelector('.lang').textContent = NAMES[opt.lang === 'ja' ? 'en' : 'ja']; seg($('quality'), Object.keys(QUALITY).map((k) => [k, T('q' + k)]), opt.quality, (v) => { opt.quality = v; save(); $('backend').textContent = T('reload'); }); seg($('langs'), Object.entries(NAMES), opt.lang, (v) => { opt.lang = v; save(); L(); if (state === 'setup') renderSetup(); $('langs').querySelector('[aria-pressed=true]').focus(); }); $('backend').textContent = T('engine', eng.backend || '…'); };
  L(); relabel = L; document.querySelector('.lang').onclick = () => { opt.lang = opt.lang === 'ja' ? 'en' : 'ja'; save(); L(); audio.sfxPlay('move'); };
  document.title = TITLE; $('logo').textContent = TITLE; const fl = [...plain(TITLE)]; document.querySelector('.hoist').append(...fl.map((c, i) => { const q = flagCanvas(c, 160); q.style.animationDelay = -i * 0.37 + 's'; return q; })); document.querySelector('.lights').append(...'KLP'.split('').map((c) => flagCanvas(c, 128)));
  input.bindTouch($('touch')); const touch = () => { if (!input.touch.on) { input.touch.on = true; body.classList.add('touching'); } }; if (coarse) touch(); addEventListener('touchstart', touch, { passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) setPause(true); if (audio.c) document.hidden ? audio.c.suspend() : audio.c.resume(); }); addEventListener('resize', () => eng.resize());
}

/* ---------- döngü ---------- */
let last = 0, slow = 0, fast = 0;
function frame(now) {
  const raw = (now - last) / 1000; last = now; const dt = clamp(raw, 0, 0.06); if (!Q.has('sabit')) adapt(raw); step(dt); draw(paused ? 0 : dt);
  for (const b of input.end()) { if (state === 'race' && !paused) { if (b === 9) setPause(true); } else if (b === 0) document.activeElement?.click?.(); else if (b === 1) escape_(); else if (b === 9 && paused) setPause(false); else if (b >= 12 && b <= 15) focusMove(...[[0, -1], [0, 1], [-1, 0], [1, 0]][b - 12]); }
}
function adapt(raw) { if (document.hidden || raw > 0.3) return; if (raw > 0.0235) { slow += raw; fast = 0; } else { slow = Math.max(0, slow - raw); fast += raw; } if (slow > 1.6 && eng.scale > 0.5) { eng.scale *= 0.85; slow = 0; eng.resize(); } }
function step(dt) { if (!paused) { clock += dt; U.time.value = clock; } tick(dt); }
function draw(dt) {
  U.flash.value *= Math.exp(-dt * 5.5); if (track.def.lightning && !opt.calm && Math.random() < dt * 0.16) U.flash.value = Math.max(U.flash.value, 0.35); shakeAll = Math.max(0, shakeAll - dt * 1.6); stage.world.update(clock);
  const live = state === 'race'; let views = [cams[0]];
  if (state === 'setup') { slots.forEach((c, i) => { if (c?.park && c.on && i < 2) { c.park.gasOn = 0.12; placeCraft(c, c.park, dt); } }); garage(dt); }
  else if (race) {
    race.racers.forEach((r, i) => placeCraft(slots[i], r, dt));
    if (ghost && slots[2]) { Object.assign(ghost.r, { dist: ghost.now[0], x: ghost.now[1], y: ghost.now[2], hd: ghost.now[3], v: 60 }); placeCraft(slots[2], ghost.r, dt); slots[2].g.visible = race.t > 0 && Math.abs(ghost.now[0] - race.racers[0].dist) > 7; }
    if (live) { const n = humans(); for (let i = 0; i < n; i++) { const r = race.racers[i]; chase(i, r, dt); if (!paused) audio.engine(i, r.v, r.gasOn, r.boosting, r.air); } views = cams.slice(0, n); drawHud(); } else cinema(dt, race.racers[0]);
  }
  storm.update(dt, race?.strikes || [], (z, m) => frameMatrix(track, z.s, z.x, 0.12, m)); parts.flush(); sun.intensity = pal.sunI + U.flash.value * 3;
  eng.render(scene, views.map((camera, i) => ({ camera, before() {
    const r = live ? race.racers[i] : race?.racers[0]; camS = r ? r.dist : -16; camera.updateMatrixWorld(); dive(camera); sea.follow(camera.position); sky.position.copy(camera.position); sky.updateMatrixWorld(); stage.weather.track(camera.position, rigs[i].vel || v3.set(0, 0, 0));
    if (r) toWorld(track, r.dist, r.x, 0, v1); else toWorld(track, -16, 0, 0, v1); sun.target.position.copy(v1); sun.target.updateMatrixWorld(); sun.position.copy(v1).addScaledVector(U.sunDir.value, 90); sun.updateMatrixWorld();
  } })));
}

/** Kamera suyun altına inince sis, ışık ve gökyüzü derin denize döner (her görünüm için ayrı) */
const cA = new THREE.Color();
function dive(cam) {
  const on = !!pal.under, k = on ? clamp((-cam.position.y - 2) / 12, 0, 1) : 0, inside = on && track.zone('tunnel', camS);
  U.under.value = k > 0.02 ? 1 : 0; sky.visible = k < 0.98; if (on) { scene.background.set(pal.under).multiplyScalar(0.5); cA.set(pal.under).multiplyScalar(0.5); }
  scene.fog.color.set(pal.horizon); if (on) scene.fog.color.lerp(cA, k); scene.fog.density = lerp(pal.fog, 0.0085, k); scene.environmentIntensity = lerp(pal.env, 0.6, k); sun.intensity = (pal.sunI + U.flash.value * 3) * (1 - k); fill.intensity = lerp(pal.fill, 1.9, k); stage.weather.visible = !inside; audio.under(k);
}
let camS = 0;

async function boot() {
  wire(); if (!('gpu' in navigator) && !document.createElement('canvas').getContext('webgl2')) { $('loadMsg').textContent = T('unsupported'); return; }
  await eng.init(opt.quality, { webgl: Q.has('webgl') }); relabel();
  sky = makeSky(); scene.background = new THREE.Color('#000'); envScene = makeEnvScene(); pmrem = new THREE.PMREMGenerator(eng.r); scene.fog = new THREE.FogExp2('#fff', 0.0005);
  sun = new THREE.DirectionalLight('#fff', 2); if (eng.q.shadow) { sun.castShadow = true; sun.shadow.mapSize.setScalar(eng.q.shadow); const c = sun.shadow.camera; c.left = c.bottom = -34; c.right = c.top = 34; c.near = 1; c.far = 190; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05; }
  parts = new Particles(eng.q.bloom ? 1400 : 700); storm = new Storm(); scene.add(fill, sky, sun, sun.target, parts.mesh, storm.group);
  loadTrack(TRACKS.some((t) => t.id === pick.track) ? pick.track : 'fener'); eng.resize(); title(); $('load').hidden = true;
  if (Q.has('test')) { window.__g = { eng, scene, cams, go, pick, startRace, setup, title, step, draw, input, get race() { return race; }, get state() { return state; }, set pilots(p) { pilots = p; }, get pilots() { return pilots; }, Pilot, LEVELS, get track() { return track; }, loadTrack, U, audio, rigs }; }
  else { last = performance.now(); eng.r.setAnimationLoop(frame); }
}
boot().catch((e) => { console.error(e); $('load').hidden = false; $('loadMsg').textContent = T('failed', e.message); });
