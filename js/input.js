// Klavye (iki oyuncu), oyun kolu ve dokunmatik. Fiziksel tuş konumu (event.code) kullanılır, Türkçe Q/F fark etmez.
const SOLO = { left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], gas: ['ArrowUp', 'KeyW'], brake: ['ArrowDown', 'KeyS'], boost: ['Space'], drift: ['ShiftLeft', 'ShiftRight'], dl: ['KeyQ', 'KeyZ'], dr: ['KeyE', 'KeyX'], whirl: ['KeyC', 'KeyR', 'Enter'] };
const P1 = { left: ['KeyA'], right: ['KeyD'], gas: ['KeyW'], brake: ['KeyS'], boost: ['KeyF', 'Space'], drift: ['KeyG', 'ShiftLeft'], dl: ['KeyQ'], dr: ['KeyE'], whirl: ['KeyR'] };
const P2 = { left: ['ArrowLeft'], right: ['ArrowRight'], gas: ['ArrowUp'], brake: ['ArrowDown'], boost: ['KeyL', 'Numpad1'], drift: ['KeyK', 'Numpad2', 'ShiftRight'], dl: ['KeyI', 'Numpad4'], dr: ['KeyO', 'Numpad5'], whirl: ['KeyU', 'Numpad6'] };
const BIND = [...new Set([SOLO, P1, P2].flatMap((m) => Object.values(m).flat()))];

export class Input {
  constructor() {
    this.keys = new Set(); this.edge = new Set(); this.touch = { left: 0, right: 0, boost: 0, drift: 0, dash: 0, whirl: 0, on: false }; this.capture = false; this.padPrev = [];
    addEventListener('keydown', (e) => { if (this.capture && BIND.includes(e.code)) e.preventDefault(); if (!e.repeat) this.edge.add(e.code); this.keys.add(e.code); });
    addEventListener('keyup', (e) => this.keys.delete(e.code)); addEventListener('blur', () => this.keys.clear());
  }
  bindTouch(root) {
    for (const b of root.querySelectorAll('[data-t]')) {
      const k = b.dataset.t; let last = 0;
      const down = (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch {} this.touch[k] = 1; b.classList.add('on'); if (k === 'left' || k === 'right') { const n = performance.now(); if (n - last < 260) this.touch.dash = k === 'left' ? -1 : 1; last = n; } };
      const up = () => { this.touch[k] = 0; b.classList.remove('on'); };
      b.addEventListener('pointerdown', down); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up); b.addEventListener('contextmenu', (e) => e.preventDefault());
    }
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
    if (this.touch.on && i === 0) { const t = this.touch; if (t.left || t.right) o.steer = t.right - t.left; if (t.boost) o.boost = 1; if (t.drift) o.drift = 1; if (t.dash) o.dash = t.dash; if (t.whirl) o.whirl = 1; }
    return o;
  }
  /** kare sonu: kenar tetiklerini temizle; oyun kolu menü kenarlarını döndür */
  end() { this.edge.clear(); this.touch.dash = this.touch.whirl = 0; const out = []; for (const p of this.pads()) { const now = p.buttons.map((b) => b.value), pr = this.padPrev[p.index] || []; now.forEach((v, k) => { if (v > 0.5 && !(pr[k] > 0.5)) out.push(k); }); this.padPrev[p.index] = now; } return out; }
}
