/* =========================================================
   THE VIPERTV – Stream Overlay  ·  Version 2.0
   ---------------------------------------------------------
   Start-Ablauf:
   1. Bühne auf Fenstergröße skalieren (Seitenverhältnis bleibt exakt).
   2. Originalbild lesen (nie verändern) und Masken erzeugen.
   3. WebGL-Shader starten (alle Lichteffekte in einem Durchlauf).
      Ohne WebGL: automatisch die CSS-Effekte aus Version 1.0.
   Augen und LIVE-Punkt laufen als CSS-Animation (gestochen scharf).

   URL-Optionen (keine sichtbaren Einstellungen im Stream):
     ?quality=low|high|ultra   Qualitätsstufe (Standard: high)
     ?cutout=1                 Spielfläche transparent ausstanzen
     ?bg=black                 schwarzer Seitenhintergrund
     ?debug=1                  Masken farbig anzeigen
     ?stats=1                  FPS in der Browser-Konsole ausgeben
     ?webgl=0                  WebGL abschalten (CSS-Fallback erzwingen)
   ========================================================= */
import { W, H, PLAY, buildMasks } from './js/masks.js';
import { createRenderer, QUALITY } from './js/renderer.js';
import { startFallback } from './js/fallback.js';

const stage  = document.getElementById('stage');
const base   = document.getElementById('base');
const canvas = document.getElementById('gl');
const fx     = document.getElementById('fx');
const erase  = document.getElementById('erase');
const params = new URLSearchParams(location.search);

const qualityName = QUALITY[params.get('quality')] ? params.get('quality') : 'high';
const quality = QUALITY[qualityName];
const debug = Number(params.get('debug')) || 0;   // 1 = Masken, 2 = nur Blitze
const stats = params.get('stats') === '1';

if (params.get('bg') === 'black') document.body.classList.add('bg-black');
document.documentElement.dataset.quality = qualityName;

// Status für Tests/Diagnose (unsichtbar)
const status = window.__viper = { version: '2.0', quality: qualityName, mode: 'init', stats: null, gpu: null };

/* ---------- Skalierung ---------- */
let renderer = null;
function fit() {
  const s = Math.min(window.innerWidth / W, window.innerHeight / H);
  stage.style.setProperty('--scale', s);
  if (renderer) renderer.resize();
}
window.addEventListener('resize', fit);
fit();

/* ---------- Spielfläche ausstanzen (?cutout=1) ---------- */
async function applyCutout() {
  const { x0, y0, x1, y1, chamfer: c } = PLAY;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  ctx.moveTo(x0 + c, y0); ctx.lineTo(x1 - c, y0); ctx.lineTo(x1, y0 + c);
  ctx.lineTo(x1, y1 - c); ctx.lineTo(x1 - c, y1); ctx.lineTo(x0 + c, y1);
  ctx.lineTo(x0, y1 - c); ctx.lineTo(x0, y0 + c);
  ctx.closePath();
  ctx.fill();
  const url = await new Promise(res => cv.toBlob(b => res(URL.createObjectURL(b)), 'image/png'));
  stage.style.webkitMaskImage = stage.style.maskImage = `url(${url})`;
  stage.style.webkitMaskSize = stage.style.maskSize = '100% 100%';
}

/* ---------- Start ---------- */
async function init() {
  if (!base.complete) await new Promise(r => base.addEventListener('load', r, { once: true }));

  let src;
  try {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(base, 0, 0, W, H);
    src = ctx.getImageData(0, 0, W, H).data;
  } catch (err) {
    console.warn('[VIPERTV] Bild nicht lesbar – bitte über einen Webserver öffnen (GitHub Pages oder "npm start"), nicht per Doppelklick.', err);
    status.mode = 'static';
    stage.classList.add('ready');
    return;
  }

  if (params.get('cutout') === '1') await applyCutout();

  try {
    if (params.get('webgl') === '0') throw new Error('per URL deaktiviert');
    const t = performance.now();
    const masks = buildMasks(src);
    status.maskMs = Math.round(performance.now() - t);
    // Abdunkel-Maske für die bewegten Flammen/Rauchbereiche (= maskD.R)
    const er = new ImageData(W, H);
    for (let p = 0; p < W * H; p++) er.data[p * 4 + 3] = masks.maskD[p * 4];
    const ec = document.createElement('canvas');
    ec.width = W; ec.height = H;
    ec.getContext('2d').putImageData(er, 0, 0);
    const eraseURL = await new Promise(res => ec.toBlob(b => res(URL.createObjectURL(b)), 'image/png'));
    erase.style.webkitMaskImage = erase.style.maskImage = `url(${eraseURL})`;

    renderer = createRenderer(canvas, {
      img: base, masks, quality, debug,
      // Geht der WebGL-Kontext verloren, sofort das Original wieder zeigen
      onLost: () => erase.classList.remove('active'),
      onRestored: () => erase.classList.add('active'),
      onStats: s => {
        status.stats = s;
        if (stats) console.log(`[VIPERTV] ${qualityName}: ${s.fps.toFixed(1)} FPS · ${s.width}×${s.height}`);
      }
    });
    erase.classList.add('active');
    status.mode = 'webgl';
    status.gpu = renderer.gpu;
  } catch (err) {
    console.warn('[VIPERTV] WebGL nicht verfügbar – CSS-Fallback aktiv.', err);
    canvas.remove();
    stage.classList.add('fallback');
    await startFallback(src, fx);
    status.mode = 'css-fallback';
  }

  requestAnimationFrame(() => stage.classList.add('ready'));
}

init();
