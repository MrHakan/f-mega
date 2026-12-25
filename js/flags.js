// Uluslararası işaret flamaları (ICS). Oyunun görsel dili: başlık, geri sayım, start takı.
const R = '#d7263d', B = '#1546a0', Y = '#ffc917', W = '#fbf8ef', K = '#14181f';
const poly = (c, col, ...p) => { c.fillStyle = col; c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); };
const rect = (c, col, x, y, w, h) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
const cols = (c, a) => a.forEach((q, i) => rect(c, q, i / a.length, 0, 1 / a.length + 0.004, 1));
const rows = (c, a) => a.forEach((q, i) => rect(c, q, 0, i / a.length, 1, 1 / a.length + 0.004));
const line = (c, col, w, x0, y0, x1, y1) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); };
const quad = (c, a, b) => { rect(c, a, 0, 0, 1, 1); rect(c, b, 0.5, 0, 0.5, 0.5); rect(c, b, 0, 0.5, 0.5, 0.5); };
const tail = (c) => { c.globalCompositeOperation = 'destination-out'; poly(c, '#000', [1.01, 0], [0.72, 0.5], [1.01, 1]); c.globalCompositeOperation = 'source-over'; };
const D = {
  A: (c) => { cols(c, [W, B]); tail(c); }, B: (c) => { rect(c, R, 0, 0, 1, 1); tail(c); }, C: (c) => rows(c, [B, W, R, W, B]),
  D: (c) => rows(c, [Y, B, B, Y]), E: (c) => rows(c, [B, R]), F: (c) => { rect(c, W, 0, 0, 1, 1); poly(c, R, [0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]); },
  G: (c) => cols(c, [Y, B, Y, B, Y, B]), H: (c) => cols(c, [W, R]), I: (c) => { rect(c, Y, 0, 0, 1, 1); c.fillStyle = K; c.beginPath(); c.arc(0.5, 0.5, 0.25, 0, 7); c.fill(); },
  J: (c) => rows(c, [B, W, B]), K: (c) => cols(c, [Y, B]), L: (c) => quad(c, Y, K), M: (c) => { rect(c, B, 0, 0, 1, 1); line(c, W, 0.18, 0, 0, 1, 1); line(c, W, 0.18, 1, 0, 0, 1); },
  N: (c) => { for (let i = 0; i < 16; i++) rect(c, (i + (i >> 2)) % 2 ? W : B, (i % 4) / 4, (i >> 2) / 4, 0.254, 0.254); },
  O: (c) => { rect(c, R, 0, 0, 1, 1); poly(c, Y, [0, 0], [1, 1], [0, 1]); }, P: (c) => { rect(c, B, 0, 0, 1, 1); rect(c, W, 0.3, 0.3, 0.4, 0.4); },
  Q: (c) => rect(c, Y, 0, 0, 1, 1), R: (c) => { rect(c, R, 0, 0, 1, 1); rect(c, Y, 0.4, 0, 0.2, 1); rect(c, Y, 0, 0.4, 1, 0.2); },
  S: (c) => { rect(c, W, 0, 0, 1, 1); rect(c, B, 0.3, 0.3, 0.4, 0.4); }, T: (c) => cols(c, [R, W, B]), U: (c) => quad(c, R, W),
  V: (c) => { rect(c, W, 0, 0, 1, 1); line(c, R, 0.18, 0, 0, 1, 1); line(c, R, 0.18, 1, 0, 0, 1); },
  W: (c) => { rect(c, B, 0, 0, 1, 1); rect(c, W, 0.2, 0.2, 0.6, 0.6); rect(c, R, 0.38, 0.38, 0.24, 0.24); },
  X: (c) => { rect(c, W, 0, 0, 1, 1); rect(c, B, 0.4, 0, 0.2, 1); rect(c, B, 0, 0.4, 1, 0.2); },
  Y: (c) => { rect(c, Y, 0, 0, 1, 1); for (let i = 0; i < 5; i++) { const o = i * 0.4; poly(c, R, [o + 0.2, 0], [o + 0.4, 0], [o - 0.6, 1], [o - 0.8, 1]); } },
  Z: (c) => { poly(c, Y, [0, 0], [1, 0], [0.5, 0.5]); poly(c, B, [1, 0], [1, 1], [0.5, 0.5]); poly(c, R, [0, 1], [1, 1], [0.5, 0.5]); poly(c, K, [0, 0], [0, 1], [0.5, 0.5]); },
};
export function drawFlag(ctx, ch, x, y, s) {
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, s, s); ctx.clip(); ctx.translate(x, y); ctx.scale(s, s); (D[ch] || D.S)(ctx); ctx.restore();
}
export function flagCanvas(ch, size = 96) {
  const c = document.createElement('canvas'); c.width = c.height = size; drawFlag(c.getContext('2d'), ch, 0, 0, size); return c;
}
export const plain = (t) => t.toUpperCase().normalize('NFD').replace(/[^A-Z]/g, '');
