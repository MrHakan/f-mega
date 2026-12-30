// Sesler WebAudio ile sentezlenir; kayıtlar yalnız iki anons (snd/) ve pilotların sözleridir (snd/pilots/, js/voices.js). Müzik 7/8 (2+2+3), kemençe tarzı paralel dörtlülerle özgün beste.
import { CLIPS, reel } from './voices.js';
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const DORIAN = [0, 2, 3, 5, 7, 9, 10], MIXO = [0, 2, 4, 5, 7, 9, 10], PHRYG = [0, 1, 4, 5, 7, 8, 10];
const parse = (s) => s.split('|').map((b) => b.trim().split(/\s+/).map((x) => (x === '.' ? null : x === '-' ? 'r' : +x)));
// dizideki basamaklar; '.' uzat, '-' sus
const THEME = {
  a: parse('4 5 4 3 4 . 2|3 4 3 2 3 . 1|2 3 2 1 2 1 0|1 . -1 . 0 . .'),
  b: parse('7 . 7 6 7 . 5|6 . 6 5 6 . 4|5 6 5 4 5 4 3|4 . 3 . 4 . .'),
  c: parse('7 . 4 . 7 8 9|8 . 4 . 7 8 6|7 . 5 . 6 7 5|4 5 6 5 4 . .'),
  d: parse('0 . 4 . 3 2 1|0 . 4 . 5 6 4|3 . 2 . 3 4 2|1 2 1 -1 0 . .'),
};
const BASS = { a: [0, -1, -2, 0], b: [0, -1, -2, -3], c: [0, 1, -2, -3], d: [0, 0, -1, 0] };
const SONGS = {
  kizil: { scale: PHRYG, root: 52, step: 0.09, order: 'ddaaccbb', drums: 1.1, lead: 0.95 },
  menu: { scale: DORIAN, root: 57, step: 0.15, order: 'ddab', drums: 0.35, lead: 0.5 },
  fener: { scale: MIXO, root: 60, step: 0.106, order: 'aabbaacd', drums: 0.9, lead: 1 },
  burun: { scale: DORIAN, root: 57, step: 0.098, order: 'aabbccdd', drums: 1, lead: 1 },
  kutup: { scale: PHRYG, root: 62, step: 0.102, order: 'ddaabbcc', drums: 0.95, lead: 0.9 },
  derin: { scale: PHRYG, root: 55, step: 0.096, order: 'ddccaabb', drums: 1, lead: 0.95 },
};

export class Audio {
  constructor() { this.vol = { music: 0.6, sfx: 0.8 }; this.eng = []; this.last = {}; this.clips = {}; this.reels = {}; this.films = {}; this.heard = {}; this.said = []; this.pilot = null; for (const n of ['f-mega', 'select-your-car']) this.clips[n] = fetch(`snd/${n}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null); }
  start() {
    if (this.c) { if (this.c.state === 'suspended') this.c.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const c = this.c = new C();
    this.master = c.createDynamicsCompressor(); this.master.threshold.value = -14; this.master.ratio.value = 5; this.master.connect(c.destination);
    this.music = c.createGain(); this.sfx = c.createGain(); this.muf = c.createBiquadFilter(); this.muf.type = 'lowpass'; this.muf.frequency.value = 18000; this.bed = c.createGain(); this.vox = c.createGain(); this.music.connect(this.muf).connect(this.bed).connect(this.master); this.sfx.connect(this.master); this.vox.connect(this.master); this.setVol();
    const n = c.sampleRate * 2, b = this.noise = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    // kısa yankı
    const dl = c.createDelay(0.5), fb = c.createGain(), wet = c.createGain(); dl.delayTime.value = 0.21; fb.gain.value = 0.3; wet.gain.value = 0.22; dl.connect(fb).connect(dl); dl.connect(wet).connect(this.music); this.echo = dl;
    for (const n in this.clips) this.clips[n] = this.clips[n].then((b) => b && c.decodeAudioData(b)).catch(() => null);
    for (const id in this.reels) this.film(id); if (this.want) this.play(this.want);
  }
  setVol(v) { Object.assign(this.vol, v); if (!this.c) return; this.music.gain.value = this.vol.music ** 2 * 0.55; this.sfx.gain.value = this.vol.sfx ** 2 * 0.9; this.vox.gain.value = this.vol.sfx ** 2 * 1.15; }
  play(id) {
    this.want = id; if (!this.c || this.song === SONGS[id]) return; this.song = SONGS[id]; this.pos = 0; this.next = this.c.currentTime + 0.08;
    clearInterval(this.timer); this.timer = setInterval(() => this.sched(), 30);
  }
  stop() { clearInterval(this.timer); this.song = null; this.want = null; }
  /** Yeraltında müzik boğuklaşır */
  under(k) { this.uk = k; this.tone_(); }
  duck(on) { if (this.c) this.master.threshold.setTargetAtTime(on ? -40 : -14, this.c.currentTime, 0.1); }
  /** Yarışın gerilimi 0..1: müzik hızlanır, son turda ton yükselir, davul sıklaşır */
  tension(k) { this.tn = k; }
  sched() {
    const c = this.c, S = this.song; if (!S || c.state !== 'running') return; if (this.next < c.currentTime - 0.3) this.next = c.currentTime + 0.05;
    while (this.next < c.currentTime + 0.16) {
      const i = this.pos % 7, bar = Math.floor(this.pos / 7), part = S.order[Math.floor(bar / 4) % S.order.length], row = THEME[part][bar % 4], t = this.next; if (i === 0) this.tc = this.tn || 0; const T = this.tc, st = S.step * (1 - 0.075 * T), up = T > 0.9 ? 2 : 0;
      const deg = (d, oct = 0) => { const n = S.scale.length; return S.root + up + 12 * (oct + Math.floor(d / n)) + S.scale[((d % n) + n) % n]; };
      const x = row[i];
      if (x !== null && x !== 'r') { let len = 1; while (i + len < 7 && row[i + len] === null) len++; this.fiddle(deg(x, 1), t, len * st * 0.95, 0.1 * S.lead); this.fiddle(deg(x - 3, 1), t, len * st * 0.9, 0.05 * S.lead); }
      const br = BASS[part][bar % 4]; if (i === 0 || i === 2 || i === 4 || i === 6) this.bass(deg(br + (i === 4 ? 4 : 0), -1), t, st * (i === 4 ? 1.7 : 1.3), 0.2);
      if (i === 0) { this.pad(deg(br, 0), t, st * 7); this.pad(deg(br + 4, 0), t, st * 7); }
      if (i === 0 || i === 4) this.kick(t, S.drums); if (i === 2 || i === 6) this.hit(t, 1800, 0.09, 0.16 * S.drums); this.hit(t, 7500, 0.03, (i % 2 ? 0.035 : 0.06) * S.drums);
      if (T > 0.35) { if (i % 2) this.kick(t, 0.34 * T); if (i === 0) this.fiddle(deg(br, 2), t, st * 6.6, 0.026 * T); }
      if (T > 0.9 && (i === 0 || i === 2 || i === 4)) { this.hit(t, 260, 0.12, 0.3); this.bass(deg(br, -2), t, st * 1.6, 0.2); }
      this.pos++; this.next += st;
    }
  }
  env(g, t, a, peak, len) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.setValueAtTime(peak * 0.8, t + Math.max(a, len * 0.6)); g.gain.exponentialRampToValueAtTime(0.0006, t + len + 0.05); }
  osc(type, f, t, len, dst) { const o = this.c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.connect(dst); o.start(t); o.stop(t + len + 0.1); return o; }
  fiddle(m, t, len, v) { const c = this.c, g = c.createGain(), f = c.createBiquadFilter(), k = mtof(m); f.type = 'bandpass'; f.frequency.value = k * 2.6; f.Q.value = 0.6; g.connect(f); f.connect(this.music); f.connect(this.echo); this.env(g, t, 0.012, v * 2.2, len); const o = this.osc('sawtooth', k * 0.97, t, len, g); o.frequency.linearRampToValueAtTime(k, t + 0.025); const p = this.osc('square', k * 1.003, t, len, g); if (len > 0.18) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = 7; lg.gain.value = k * 0.011; l.connect(lg); lg.connect(o.frequency); lg.connect(p.frequency); l.start(t + 0.09); l.stop(t + len + 0.1); } }
  bass(m, t, len, v) { const c = this.c, g = c.createGain(), f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(180, t + len); g.connect(f).connect(this.music); this.env(g, t, 0.005, v, len); this.osc('sawtooth', mtof(m), t, len, g); this.osc('triangle', mtof(m - 12), t, len, g); }
  pad(m, t, len) { const g = this.c.createGain(); g.connect(this.music); this.env(g, t, 0.06, 0.028, len); this.osc('triangle', mtof(m), t, len, g); this.osc('sawtooth', mtof(m) * 1.004, t, len, g).detune.value = 6; }
  kick(t, v) { const g = this.c.createGain(); g.connect(this.music); g.gain.setValueAtTime(0.5 * v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2); const o = this.osc('sine', 150, t, 0.2, g); o.frequency.exponentialRampToValueAtTime(46, t + 0.1); }
  hit(t, freq, len, v, dst = this.music, type = 'bandpass', to) { const c = this.c, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; f.type = type; f.Q.value = 0.8; f.frequency.setValueAtTime(freq, t); if (to) f.frequency.exponentialRampToValueAtTime(to, t + len); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0008, t + len); s.connect(f).connect(g).connect(dst); s.start(t, Math.random()); s.stop(t + len + 0.02); }
  tone(f0, f1, len, v, type = 'square', delay = 0) { const t = this.c.currentTime + delay, g = this.c.createGain(); g.connect(this.sfx); this.env(g, t, 0.004, v, len); this.osc(type, f0, t, len, g).frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len); }

  sfxPlay(n, k = 1) {
    if (!this.c || this.c.state !== 'running') return; const t = this.c.currentTime; if (t - (this.last[n] || -9) < 0.05) return; this.last[n] = t; const N = (f, l, v, ty, to) => this.hit(t, f, l, v, this.sfx, ty, to);
    switch (n) {
      case 'move': this.tone(520, 560, 0.04, 0.09); break;
      case 'ok': this.tone(440, 660, 0.07, 0.13); this.tone(880, 880, 0.12, 0.12, 'square', 0.06); break;
      case 'count': this.horn(196, 0.32, 0.22); break;
      case 'go': this.horn(392, 0.9, 0.28); this.horn(294, 0.9, 0.2); break;
      case 'perfect': N(900, 1.1, 0.7, 'bandpass', 5200); this.tone(330, 990, 0.35, 0.14, 'sawtooth'); break;
      case 'stall': this.tone(150, 50, 0.6, 0.3, 'sawtooth'); N(300, 0.5, 0.4); break;
      case 'boost': N(400, 1.1, 0.95, 'bandpass', 5200); N(160, 0.5, 0.9, 'lowpass', 60); this.tone(70, 340, 0.5, 0.26, 'sawtooth'); this.tone(62, 38, 0.45, 0.6, 'sine'); break;
      case 'gust': N(1400, 0.5, 0.5, 'bandpass', 6000); this.tone(660, 1320, 0.16, 0.1); break;
      case 'charge': N(3000, 0.6, 0.5, 'bandpass', 9000); [0, 0.06, 0.12, 0.18].forEach((d, i) => this.tone(520 * 1.26 ** i, 540 * 1.26 ** i, 0.1, 0.12, 'square', d)); break;
      case 'dash': N(2400, 0.22, 0.55, 'bandpass', 600); break;
      case 'bump': N(700, 0.24, Math.min(1, 0.4 + k * 0.03), 'bandpass', 240); this.tone(120, 38, 0.24, 0.6, 'sine'); this.metal(310 + Math.random() * 120, 0.05 + Math.min(0.08, k * 0.004), 0.3); break;
      case 'rail': N(2600, 0.3, Math.min(0.9, 0.3 + k * 0.025), 'highpass'); this.tone(110, 40, 0.22, 0.45, 'sine'); this.metal(190 + Math.random() * 60, 0.09, 0.45); break;
      case 'lock': N(1600, 0.35, 1, 'bandpass', 300); this.tone(95, 30, 0.5, 0.8, 'sine'); this.metal(236, 0.13, 0.9); break;
      case 'shove': N(1300, 0.1, 0.4, 'bandpass', 500); this.tone(150, 90, 0.07, 0.25, 'triangle'); break;
      case 'smash': N(900, 0.9, 1, 'lowpass', 120); N(5200, 0.3, 0.6, 'highpass'); this.tone(80, 24, 0.9, 0.9, 'sine'); this.metal(164, 0.15, 1.2); break;
      case 'whirl': for (let i = 0; i < 7; i++) this.hit(t + i * 0.105, 1500 + i * 160, 0.1, 0.55 - i * 0.03, this.sfx, 'bandpass', 5200); this.metal(620, 0.05, 0.5); this.tone(180, 760, 0.7, 0.13, 'sawtooth'); break;
      case 'slash': N(5200, 0.35, 0.9, 'highpass'); N(1900, 0.5, 0.8, 'bandpass', 300); this.metal(415, 0.13, 0.8); this.tone(90, 34, 0.4, 0.6, 'sine'); break;
      case 'parry': N(6800, 0.2, 0.7, 'highpass'); this.metal(880, 0.14, 1.3); this.metal(1174, 0.08, 1); break;
      case 'plunge': N(500, 1.7, 0.6, 'bandpass', 2600); this.tone(520, 70, 1.6, 0.16, 'triangle'); break;
      case 'dive': N(700, 1.2, 1, 'lowpass', 70); N(4200, 0.35, 0.7, 'highpass'); this.tone(74, 22, 1.2, 1, 'sine'); this.metal(130, 0.16, 1.3); break;
      case 'dark': this.tone(220, 27, 1.5, 0.4, 'sine'); N(2600, 0.5, 0.35, 'bandpass', 200); break;
      case 'heart': this.tone(62, 36, 0.13, 0.55, 'sine'); this.tone(54, 32, 0.17, 0.42, 'sine', 0.19); break;
      case 'pass': N(700, 0.6, 0.7, 'bandpass', 3600); this.tone(420, 190, 0.5, 0.08, 'sawtooth'); break;
      case 'crack': N(6200, 0.09, 0.9, 'highpass'); [0.04, 0.09, 0.17, 0.24].forEach((d) => this.hit(t + d, 3800 + Math.random() * 3000, 0.06, 0.5, this.sfx, 'bandpass')); this.tone(1900, 700, 0.12, 0.08, 'triangle', 0.03); this.tone(70, 30, 0.9, 0.55, 'sine'); break;
      case 'creak': [0, 0.35, 0.8].forEach((d, i) => this.tone(92 - i * 11, 61 - i * 6, 0.7, 0.12, 'sawtooth', d)); N(180, 1.6, 0.5, 'lowpass', 60); break;
      case 'rumble': N(130, 3.2, 0.7, 'lowpass', 40); break;
      case 'bell': [0, 0.2, 0.4, 0.6].forEach((d) => { this.tone(1318, 1312, 0.5, 0.13, 'triangle', d); this.tone(3560, 3540, 0.22, 0.05, 'sine', d); }); break; // last lap
      case 'slowin': this.tone(300, 60, 0.5, 0.22, 'sine'); N(3000, 0.4, 0.25, 'bandpass', 300); break;
      case 'scrape': N(3800, 0.12, 0.16, 'bandpass'); break;
      case 'jump': N(700, 0.7, 0.3, 'bandpass', 1600); break;
      case 'land': N(260, 0.3, 0.6, 'lowpass'); this.tone(110, 40, 0.25, 0.4, 'sine'); break;
      case 'fall': N(900, 1.2, 0.8, 'lowpass', 140); this.tone(400, 60, 0.7, 0.18, 'triangle'); break;
      case 'wreck': N(1200, 1.3, 1, 'lowpass', 90); this.tone(120, 28, 0.9, 0.5, 'sawtooth'); break;
      case 'thunder': N(4200, 0.18, 0.9, 'highpass'); N(420, 2.6, 1, 'lowpass', 50); this.tone(70, 26, 1.6, 0.6, 'sine'); break;
      case 'lap': this.tone(784, 784, 0.1, 0.13); this.tone(1175, 1175, 0.2, 0.13, 'square', 0.1); break;
      case 'win': [0, 4, 7, 12, 16].forEach((s, i) => this.tone(mtof(64 + s), mtof(64 + s), 0.26, 0.14, 'square', i * 0.1)); this.horn(196, 1.2, 0.16); break;
      case 'lose': [7, 3, 0, -5].forEach((s, i) => this.tone(mtof(57 + s), mtof(57 + s), 0.3, 0.13, 'triangle', i * 0.16)); break;
    }
  }
  /** Konuşma bitene kadar müziği kısar */
  hush(sec) { const t = this.c.currentTime, g = this.bed.gain; this.quiet = Math.max(this.quiet || 0, t + sec); g.cancelScheduledValues(t); g.setTargetAtTime(0.28, t, 0.03); g.setTargetAtTime(1, this.quiet, 0.25); }
  /** Tarayıcı sese izin verene (ilk dokunuş ya da tuş) kadar bekler */
  awake() { const c = this.c; return new Promise((r) => { const f = () => { if (c.state === 'running') { c.removeEventListener('statechange', f); r(); } }; c.addEventListener('statechange', f); c.resume()?.catch(() => {}); f(); }); }
  /** Anons: snd/ içindeki kaydı çalar, öncekini susturur; adsız çağrı yalnız susturur. Süreyi döndürür, wait ms içinde başlayamazsa 0 */
  async say(name, wait = 2000) {
    this.hushPilot(); const id = this.call = {}, c = this.c, old = this.caller, t0 = performance.now(); if (!c) return 0;
    if (old) { this.caller = null; const t = c.currentTime, g = this.bed.gain; old.g.gain.setTargetAtTime(0, t, 0.03); old.s.stop(t + 0.2); this.quiet = 0; g.cancelScheduledValues(t); g.setTargetAtTime(1, t, 0.1); }
    const b = name && await this.clips[name]; if (!b) return 0; if (c.state !== 'running') await this.awake(); if (this.call !== id || performance.now() - t0 > wait) return 0;
    const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.connect(g).connect(this.sfx); s.onended = () => { if (this.caller?.s === s) this.caller = null; }; s.start(); this.caller = { s, g }; this.hush(b.duration); return b.duration;
  }
  /** Pilotların kayıtlarını önceden indirir, kimseyi bekletmez */
  cast(ids) { if (this.vol.sfx) for (const id of ids) { this.reels[id] ??= fetch(reel(id)).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null).then((b) => { if (!b) delete this.reels[id]; return b; }); this.film(id); } }
  async film(id) { const b = await this.reels[id]; if (!b || !this.c || id in this.films) return; this.films[id] = null; this.films[id] = await this.c.decodeAudioData(b).catch(() => null); }
  /** Pilotun Japonca sözü. Aynı anda tek pilot konuşur: önemli söz (prio) ötekini keser, eşiti kısa süre sırasını bekler, gerisi sessiz geçer. Aynı söz 12 saniye içinde yinelenmez. Çalacaksa true */
  voice(id, key, k, pan = 0, prio = 0) {
    const c = this.c, cut = CLIPS[id]?.[key]?.[k], b = this.films[id]; if (!c || c.state !== 'running' || !this.vol.sfx || !cut || !b || this.caller) return false;
    const t = c.currentTime, name = `${id}.${key}.${k}`, [at, len] = cut, v = this.pilot; if (t < (this.heard[name] ?? -1e9) + 12) return false; let start = t + 0.02;
    if (v && v.end > t) { if (prio > v.prio) this.hushPilot(); else if (prio < v.prio || v.next || v.end - t > 1.6) return false; else start = v.end + 0.12; }
    const s = c.createBufferSource(), g = c.createGain(), pn = c.createStereoPanner?.(); s.buffer = b; g.gain.value = 1; s.connect(g); if (pn) { pn.pan.value = pan; g.connect(pn).connect(this.vox); } else g.connect(this.vox);
    s.start(start, at, len); this.heard[name] = t; this.said.push(s); s.onended = () => { this.said = this.said.filter((q) => q !== s); }; this.pilot = { end: start + len, prio, next: start > t + 0.1 }; this.hush(start + len - t); return true;
  }
  hushPilot() { for (const s of this.said) s.stop(); this.said = []; this.pilot = null; }
  horn(f, len, v) { const c = this.c, t = c.currentTime, g = c.createGain(), l = c.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = f * 5; g.connect(l).connect(this.sfx); this.env(g, t, 0.03, v, len); for (const m of [1, 1.006, 1.5]) this.osc('sawtooth', f * m, t, len, g); }

  metal(base, v, len = 0.5) { [1, 1.48, 2.11, 2.74, 3.91].forEach((m, i) => this.tone(base * m, base * m * 0.985, len * (1 - i * 0.14), v / (1 + i * 0.7), i % 2 ? 'square' : 'triangle')); }

  /** Sürekli sesler: motorlar (duo: iki kulağa ayrılır, yoksa 2. ses rakiptir), turbo ıslığı, rüzgâr, metal sürtünmesi */
  engines(n, duo = false) {
    this.enginesOff(); if (!this.c) return; const c = this.c;
    const curve = new Float32Array(257); for (let i = 0; i < 257; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(x * 2.6); }
    for (let i = 0; i < n; i++) {
      const out = c.createGain(), pan = c.createStereoPanner ? c.createStereoPanner() : c.createGain(); if (pan.pan) pan.pan.value = duo ? (i ? 0.6 : -0.6) : 0; out.gain.value = 0; out.connect(pan).connect(this.sfx);
      const lp = c.createBiquadFilter(), sh = c.createWaveShaper(); lp.type = 'lowpass'; lp.Q.value = 2.4; sh.curve = curve; sh.connect(lp).connect(out);
      const o = [['sawtooth', 0.34], ['square', 0.24], ['sawtooth', 0.1], ['triangle', 0.42]].map(([ty, v]) => { const q = c.createOscillator(), g = c.createGain(); q.type = ty; g.gain.value = v; q.connect(g).connect(sh); q.start(); return q; });
      const tw = c.createOscillator(), tg = c.createGain(); tw.type = 'sine'; tg.gain.value = 0; tw.connect(tg).connect(pan); tw.start(); o.push(tw);
      const w = c.createBufferSource(), wf = c.createBiquadFilter(), wg = c.createGain(); w.buffer = this.noise; w.loop = true; wf.type = 'bandpass'; wf.Q.value = 0.5; wg.gain.value = 0; w.connect(wf).connect(wg).connect(pan); w.start(); this.eng.push({ out, lp, o, tg, w, wf, wg, pan, gear: 0 });
    }
    const w = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), lo = c.createOscillator(), lg = c.createGain(); w.buffer = this.noise; w.loop = true; f.type = 'bandpass'; f.frequency.value = 3100; f.Q.value = 1.6; g.gain.value = 0; lo.type = 'sawtooth'; lo.frequency.value = 43; lg.gain.value = 0.5; w.connect(f).connect(g); lo.connect(lg).connect(g); g.connect(this.sfx); w.start(); lo.start(); this.gr = { w, f, g, lo };
  }
  /** o: { v, gas, boost, air, dist (metre, rakip için), dx, rel (yaklaşma hızı), flutter } */
  engine(i, { v, gas = 0, boost = false, air = false, far = 0, dx = null, rel = 0, flutter = 0 }) {
    const e = this.eng[i]; if (!e) return; const t = this.c.currentTime, k = v / 120, gear = Math.min(6, Math.floor(v / 19)), rpm = Math.min(1.25, (v - gear * 19) / 19), sl = 0.42 + 0.58 * (this.ts ?? 1), S = (p, x, q = 0.05) => p.setTargetAtTime(x, t, q);
    const f = (58 + gear * 10 + rpm * (gear ? 66 : 92) + (boost ? 34 : 0) + (air ? 30 : 0)) * sl * (1 + Math.max(-0.35, Math.min(0.35, rel * 0.004))), near = 1 / (1 + (far / 9) ** 1.4);
    if (gear > e.gear && !far && v > 25) this.hit(t, 900, 0.09, 0.3, this.sfx, 'lowpass', 200); e.gear = gear;
    S(e.o[0].frequency, f); S(e.o[1].frequency, f * 0.502); S(e.o[2].frequency, f * 3.01); S(e.o[3].frequency, f * 0.25 + 20); S(e.o[4].frequency, (900 + k * 1500 + (boost ? 1100 : 0)) * sl, 0.18); S(e.tg.gain, (0.006 + gas * 0.01 + (boost ? 0.05 : 0)) * near, 0.12);
    S(e.lp.frequency, (240 + k * 1500 + gas * 800 + (boost ? 2200 : 0)) * sl); S(e.out.gain, (0.2 + gas * 0.2 + (boost ? 0.12 : 0)) * near); S(e.wf.frequency, (350 + k * 1700) * sl); S(e.wg.gain, far ? 0 : (k * k * 0.26 + (boost ? 0.2 : 0)) * (1 + flutter));
    if (dx !== null && e.pan.pan) S(e.pan.pan, Math.max(-0.85, Math.min(0.85, dx / 9)));
  }
  grind(k) { if (!this.gr) return; const t = this.c.currentTime; this.gr.g.gain.setTargetAtTime(k * (0.2 + Math.random() * 0.12), t, 0.03); this.gr.f.frequency.setTargetAtTime(2300 + Math.random() * 1900, t, 0.02); }
  /** Ağır çekim: müzik boğulur, motorların perdesi düşer */
  slow(ts) { this.ts = ts; this.tone_(); }
  tone_() { if (!this.c) return; const k = Math.max(this.uk || 0, (1 - (this.ts ?? 1)) * 1.05); if (Math.abs((this.mk ?? 0) - k) > 0.03) { this.mk = k; this.muf.frequency.setTargetAtTime(18000 * Math.pow(0.045, k), this.c.currentTime, 0.06); } }
  mute() { this.hushPilot(); for (const e of this.eng) { const t = this.c.currentTime; for (const g of [e.out, e.wg, e.tg]) g.gain.setTargetAtTime(0, t, 0.03); } this.grind(0); }
  enginesOff() { for (const e of this.eng) { e.out.gain.value = e.wg.gain.value = e.tg.gain.value = 0; e.o.forEach((q) => q.stop()); e.w.stop(); } this.eng = []; if (this.gr) { this.gr.g.gain.value = 0; this.gr.w.stop(); this.gr.lo.stop(); this.gr = null; } }
}
