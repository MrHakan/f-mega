// Klavye (iki oyuncu), oyun kolu ve dokunmatik. Fiziksel tuş konumu (event.code) kullanılır, Türkçe Q/F fark etmez.
const SOLO = { left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], gas: ['ArrowUp', 'KeyW'], brake: ['ArrowDown', 'KeyS'], boost: ['Space'], drift: ['ShiftLeft', 'ShiftRight'], dl: ['KeyQ', 'KeyZ'], dr: ['KeyE', 'KeyX'], whirl: ['KeyC', 'KeyR', 'Enter'] };
const P1 = { left: ['KeyA'], right: ['KeyD'], gas: ['KeyW'], brake: ['KeyS'], boost: ['KeyF', 'Space'], drift: ['KeyG', 'ShiftLeft'], dl: ['KeyQ'], dr: ['KeyE'], whirl: ['KeyR'] };
const P2 = { left: ['ArrowLeft'], right: ['ArrowRight'], gas: ['ArrowUp'], brake: ['ArrowDown'], boost: ['KeyL', 'Numpad1'], drift: ['KeyK', 'Numpad2', 'ShiftRight'], dl: ['KeyI', 'Numpad4'], dr: ['KeyO', 'Numpad5'], whirl: ['KeyU', 'Numpad6'] };
const BIND = [...new Set([SOLO, P1, P2].flatMap((m) => Object.values(m).flat()))];

const LOCK = Math.PI / 3; // the touch wheel turns 60 degrees each way

export class Input {
  constructor() {
    this.keys = new Set(); this.edge = new Set(); this.touch = { wheel: 0, hold: 0, duel: 0, boost: 0, drift: 0, dash: 0, whirl: 0, on: false }; this.capture = false; this.padPrev = [];
    addEventListener('keydown', (e) => { if (this.capture && BIND.includes(e.code)) e.preventDefault(); if (!e.repeat) this.edge.add(e.code); this.keys.add(e.code); });
    addEventListener('keyup', (e) => this.keys.delete(e.code)); addEventListener('blur', () => this.keys.clear());
  }
  bindTouch(root) {
    for (const b of root.querySelectorAll('[data-t]')) {
      const k = b.dataset.t;
      const down = (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch {} this.touch[k] = 1; b.classList.add('on'); };
      const up = () => { this.touch[k] = 0; b.classList.remove('on'); };
      b.addEventListener('pointerdown', down); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up); b.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    this.bindWheel(root.querySelector('#wheel'));
  }
  /** Held by the rim it turns with the finger; held by the hub a sideways slide turns it. Two quick taps on one side slam that way.
      While the cars are locked together (touch.duel, the rival's side) every tap on that side is one shove. */
  bindWheel(w) {
    const t = this.touch, art = w.querySelector('svg'); let id = null, a = 0, px = 0, py = 0, hub = false, t0 = 0, moved = 0, tapAt = 0, tapSide = 0, side = 0;
    const at = (e) => { const r = w.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 2 - 1, (e.clientY - r.top) / r.height * 2 - 1]; };
    const set = (v) => { a = Math.max(-LOCK, Math.min(LOCK, v)); t.wheel = Math.sign(a) * Math.pow(Math.max(0, Math.abs(a) / LOCK - 0.05) / 0.95, 1.2); art.style.transform = `rotate(${a}rad)`; };
    w.addEventListener('pointerdown', (e) => {
      e.preventDefault(); if (id !== null) return; id = e.pointerId; try { w.setPointerCapture(id); } catch {}
      [px, py] = at(e); hub = Math.hypot(px, py) < 0.4; side = px < 0 ? -1 : 1; moved = 0; w.classList.add('on'); const n = performance.now();
      if (t.duel) { t.hold = px * t.duel > -0.25 ? t.duel : -t.duel; set(t.hold * LOCK * 0.6); } else if (n - tapAt < 280 && side === tapSide) t.dash = side;
      t0 = n;
    });
    w.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id || t.hold) return; const [x, y] = at(e); moved += Math.hypot(x - px, y - py);
      set(a + (hub ? (x - px) * LOCK * 1.1 : Math.atan2(px * y - py * x, px * x + py * y) * Math.min(1, Math.hypot(px, py) / 0.5))); px = x; py = y;
    });
    const up = (e) => { if (e.pointerId !== id) return; id = null; const n = performance.now(); if (!t.hold && n - t0 < 200 && moved < 0.3) { tapAt = n; tapSide = side; } else tapAt = 0; t.hold = 0; w.classList.remove('on'); set(0); };
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) w.addEventListener(n, up); w.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  pads() { try { return [...(navigator.getGamepads?.() || [])].filter(Boolean); } catch { return []; } }
  read(i, two) {
    const M = two ? (i ? P2 : P1) : SOLO, K = (n) => M[n].some((c) => this.keys.has(c)), E = (n) => M[n].some((c) => this.edge.has(c));
    const o = { steer: (K('right') ? 1 : 0) - (K('left') ? 1 : 0), gas: K('gas') ? 1 : 0, brake: K('brake') ? 1 : 0, boost: K('boost') ? 1 : 0, drift: K('drift') ? 1 : 0, dash: (E('dr') ? 1 : 0) - (E('dl') ? 1 : 0), whirl: E('whirl') ? 1 : 0 };
    const pads = this.pads(), p = pads[two ? (pads.length > 1 ? i : i === 1 ? 0 : -1) : 0];
    if (p) {
      const b = (n) => p.buttons[n]?.value || 0, pr = this.padPrev[p.index] || [], ax = Math.abs(p.axes[0]) > 0.14 ? p.axes[0] : 0, dp = (b(15) > 0.5 ? 1 : 0) - (b(14) > 0.5 ? 1 : 0);
      if (ax || dp) o.steer = dp || Math.sign(ax) * Math.pow((Math.abs(ax) - 0.14) / 0.86, 1.3); o.gas = Math.max(o.gas, b(7), b(0) > 0.5 ? 1 : 0); o.brake = Math.max(o.brake, b(6)); if (b(1) > 0.5 && !(pr[1] > 0.5)) o.whirl = 1; if (b(2) > 0.5) o.boost = 1; if (b(3) > 0.5) o.drift = 1;
      if (b(5) > 0.5 && !(pr[5] > 0.5)) o.dash = 1; if (b(4) > 0.5 && !(pr[4] > 0.5)) o.dash = -1;
    }
    if (this.touch.on && i === 0) { const t = this.touch; if (t.hold || t.wheel) o.steer = t.hold || t.wheel; if (t.boost) o.boost = 1; if (t.drift) o.drift = 1; if (t.dash) o.dash = t.dash; if (t.whirl) o.whirl = 1; }
    return o;
  }
  /** kare sonu: kenar tetiklerini temizle; oyun kolu menü kenarlarını döndür */
  end() { this.edge.clear(); this.touch.dash = this.touch.whirl = 0; const out = []; for (const p of this.pads()) { const now = p.buttons.map((b) => b.value), pr = this.padPrev[p.index] || []; now.forEach((v, k) => { if (v > 0.5 && !(pr[k] > 0.5)) out.push(k); }); this.padPrev[p.index] = now; } return out; }
}
