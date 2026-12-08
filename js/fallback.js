/* =========================================================
   Fallback ohne WebGL (= bewährte Effekte aus Version 1.0)
   Reine CSS-Animationen über bildmaskierte Ebenen.
   ========================================================= */
import { W, H } from './masks.js';

const smooth = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function feather(x, y, [bx, by, bw, bh], f) {
  let w = 1;
  if (bx > 0)      w = Math.min(w, smooth(0, f, x - bx));
  if (bx + bw < W) w = Math.min(w, smooth(0, f, bx + bw - x));
  if (by > 0)      w = Math.min(w, smooth(0, f, y - by));
  if (by + bh < H) w = Math.min(w, smooth(0, f, by + bh - y));
  return w;
}
const ellipse = (x, y, cx, cy, rx, ry) => Math.hypot((x - cx) / rx, (y - cy) / ry);
const smokeAlpha = box => (x, y, l) => feather(x, y, box, 45) * smooth(12, 60, l) * (1 - smooth(150, 235, l));

const ZONES = [
  { kind: 'smoke', tex: 'blue',   box: [0,   0,    330, 150] },
  { kind: 'smoke', tex: 'violet', box: [612, 0,    330, 150] },
  { kind: 'smoke', tex: 'blue',   box: [0,   1070, 335, 390] },
  { kind: 'smoke', tex: 'violet', box: [607, 1070, 335, 390] },
  { kind: 'frame', box: [20, 480, 902, 610], alpha: (x, y, l) => smooth(95, 215, l) },
  { kind: 'ring', mod: 'top', box: [235, 45, 470, 160], center: [470, 118],
    alpha: (x, y, l) => { const d = ellipse(x, y, 470, 118, 218, 50);
      return smooth(0.6, 0.85, d) * (1 - smooth(1.18, 1.4, d)) * smooth(88, 112, Math.abs(x - 470)) * smooth(110, 210, l); } },
  { kind: 'ring', mod: 'bot', box: [270, 1255, 400, 175], center: [470, 1335],
    alpha: (x, y, l) => { const d = ellipse(x, y, 470, 1335, 178, 52);
      return smooth(0.6, 0.85, d) * (1 - smooth(1.18, 1.4, d)) * smooth(80, 105, Math.abs(x - 470)) * smooth(110, 210, l); } },
  { kind: 'floor', box: [0, 1448, 942, 222], alpha: (x, y, l) => smooth(35, 190, l) * smooth(0, 18, y - 1448) }
];
ZONES.forEach(z => { if (z.kind === 'smoke') z.alpha = smokeAlpha(z.box); });

function toURL(imageData) {
  const c = document.createElement('canvas');
  c.width = imageData.width; c.height = imageData.height;
  c.getContext('2d').putImageData(imageData, 0, 0);
  return new Promise(res => c.toBlob(b => res(URL.createObjectURL(b)), 'image/png'));
}

function makeMask(src, zone) {
  const [bx, by, bw, bh] = zone.box;
  const out = new ImageData(bw, bh), o = out.data;
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    const si = ((by + y) * W + (bx + x)) * 4, oi = (y * bw + x) * 4;
    o[oi] = o[oi + 1] = o[oi + 2] = 255;
    o[oi + 3] = Math.round(zone.alpha(bx + x, by + y, Math.max(src[si], src[si + 1], src[si + 2])) * 255);
  }
  return toURL(out);
}

function makeSmokeTexture(rgb, seed) {
  const S = 256;
  let s = seed;
  const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const oct = [4, 8, 16, 32].map(n => { const g = new Float32Array(n * n); for (let i = 0; i < g.length; i++) g[i] = rand(); return { n, g }; });
  const fade = t => t * t * (3 - 2 * t);
  const img = new ImageData(S, S), d = img.data;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let v = 0, amp = 0.55, sum = 0;
    for (const { n, g } of oct) {
      const fx = x / S * n, fy = y / S * n, x0 = Math.floor(fx), y0 = Math.floor(fy);
      const tx = fade(fx - x0), ty = fade(fy - y0), x1 = (x0 + 1) % n, y1 = (y0 + 1) % n;
      const a = g[y0 * n + x0], b = g[y0 * n + x1], c = g[y1 * n + x0], e = g[y1 * n + x1];
      v += amp * ((a + (b - a) * tx) * (1 - ty) + (c + (e - c) * tx) * ty); sum += amp; amp *= 0.5;
    }
    v /= sum;
    const i = (y * S + x) * 4;
    d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2];
    d[i + 3] = Math.round(Math.pow(smooth(0.42, 0.78, v), 1.4) * 255);
  }
  return toURL(img);
}

function el(cls, parent) { const e = document.createElement('div'); e.className = cls; parent.appendChild(e); return e; }

export async function startFallback(src, fx) {
  const [blue, violet] = await Promise.all([makeSmokeTexture([40, 160, 255], 1337), makeSmokeTexture([185, 80, 255], 4242)]);
  const masks = await Promise.all(ZONES.map(z => makeMask(src, z)));
  ZONES.forEach((z, i) => {
    const [bx, by, bw, bh] = z.box;
    const c = el(`mfx ${z.kind}${z.mod ? ` ${z.kind}--${z.mod}` : ''}`, fx);
    Object.assign(c.style, { left: bx + 'px', top: by + 'px', width: bw + 'px', height: bh + 'px',
      webkitMaskImage: `url(${masks[i]})`, maskImage: `url(${masks[i]})` });
    const center = z.center || [bx + bw / 2, by + bh / 2];
    c.style.setProperty('--cx', center[0] - bx);
    c.style.setProperty('--cy', center[1] - by);
    if (z.kind === 'smoke') {
      c.style.setProperty('--tex', `url(${z.tex === 'blue' ? blue : violet})`);
      el('smoke__layer smoke__layer--a', c); el('smoke__layer smoke__layer--b', c);
    } else if (z.kind === 'frame') { el('frame__breath', c); el('sweep frame__sweep', c); }
    else if (z.kind === 'ring')    { el('ring__breath', c);  el('sweep ring__sweep', c); }
    else if (z.kind === 'floor')   { el('floor__layer floor__layer--a', c); el('floor__layer floor__layer--b', c); }
  });
}
