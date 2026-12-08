/* =========================================================
   Masken aus dem Originalbild (einmalig beim Start)
   ---------------------------------------------------------
   Das Originalbild wird nur GELESEN, nie verändert.
   Ergebnis: drei RGBA-Texturen (je 942 × 1670), 12 Kanäle:

     maskA  R = Rauch (vorhandener Rauch im Bild)
            G = Neonrahmen (Linien)
            B = Energieringe (Linien)
            A = Boden
     maskB  R = Kronen
            G = PC-Lüfter (RGB)
            B = Halo um Rahmen + Kronen (Zone für Blitze)
            A = erlaubte Zone für Energiepartikel
     maskC  R = Halo um die Energieringe
            G = Rauch-Zone (weiche Ausdehnung in dunkle Bereiche)
            B = Neonumrandung des LIVE-Badges
            A = außerhalb der Spielfläche (0 = Spielfläche)
     maskD  R = Verformungszone Flammen/Rauch (wird vom Shader neu gezeichnet)
            G = Hitze (helle Flammenkerne, weichgezeichnet)
            B = Funkenbahnen (steigen aus den Flammen auf)
            A = –
   ========================================================= */

export const W = 942;
export const H = 1670;

/** Innenkante der schwarzen Spielfläche (gemessen) – hier wird NIE animiert. */
export const PLAY = { x0: 84, y0: 563, x1: 857, y1: 1012, chamfer: 34 };

/** Geometrie, die auch der Shader kennt. */
export const GEO = {
  frameCenter: [471, 788],
  ringTop: { c: [470, 118],  r: [218, 50] },
  ringBot: { c: [470, 1335], r: [178, 52] },
  fans: { cols: [52, 102], rows: [165, 212, 256] },
  /* LIVE-Badge: Stadionform (Pille), gemessen an der Mitte der Neonlinie */
  badge: { c: [472.5, 383.5], hw: 152.5, r: 40.5 }
};

/** Vorzeichenbehafteter Abstand zur Mittellinie der LIVE-Umrandung (negativ = innen). */
export function badgeSDF(x, y) {
  const { c, hw, r } = GEO.badge;
  const qx = Math.abs(x - c[0]) - (hw - r), qy = Math.abs(y - c[1]);
  return Math.hypot(Math.max(qx, 0), qy) - r;
}

const smooth = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Weiche Kante an Boxseiten, die nicht am Bildrand liegen. */
function feather(x, y, [bx, by, bw, bh], f) {
  if (x < bx || y < by || x >= bx + bw || y >= by + bh) return 0;
  let w = 1;
  if (bx > 0)      w = Math.min(w, smooth(0, f, x - bx));
  if (bx + bw < W) w = Math.min(w, smooth(0, f, bx + bw - x));
  if (by > 0)      w = Math.min(w, smooth(0, f, y - by));
  if (by + bh < H) w = Math.min(w, smooth(0, f, by + bh - y));
  return w;
}

/** Weiche Rechteck-Zugehörigkeit (für Ausschlusszonen), Kante nach außen weich. */
function softRect(x, y, [bx, by, bw, bh], f) {
  const dx = Math.max(bx - x, 0, x - (bx + bw));
  const dy = Math.max(by - y, 0, y - (by + bh));
  return 1 - smooth(0, f, Math.hypot(dx, dy));
}

function insidePlay(x, y, grow = 0) {
  const { x0, y0, x1, y1, chamfer: c } = PLAY;
  const a = x0 - grow, b = x1 + grow, t = y0 - grow, u = y1 + grow;
  if (x < a || x > b || y < t || y > u) return false;
  // abgeschrägte Ecken
  const cx = Math.min(x - a, b - x), cy = Math.min(y - t, u - y);
  return cx + cy >= c;
}

const ellipse = (x, y, cx, cy, rx, ry) => Math.hypot((x - cx) / rx, (y - cy) / ry);

/* Bereiche, in denen Logos, Schriftzug und LIVE-Badge liegen – dort keine Partikel/Rauchausdehnung */
const LOGO_ZONES = [
  [250, 0, 440, 215],     // obere Kobra + Krone + Ring
  [200, 200, 550, 150],   // Schriftzug THE VIPERTV
  [300, 335, 345, 100],   // LIVE-Badge
  [270, 1215, 400, 245]   // untere Kobra + Krone + Ring
];

/* Gaming-Equipment – bleibt frei von Rauch und Partikeln */
const EQUIPMENT_ZONES = [
  [0,   105, 150, 200],   // Gaming-PC
  [148, 140, 140, 150],   // Monitor links
  [55,  255, 150, 100],   // Controller
  [700, 100,  85, 240],   // Mikrofon
  [785,  95, 157, 175],   // Monitor rechts
  [755, 190, 187, 175]    // Kopfhörer
];

const SMOKE_BOXES = [
  [0,   0,    360, 150],  // oben links
  [582, 0,    360, 150],  // oben rechts
  [0,   1040, 350, 420],  // unten links
  [592, 1040, 350, 420]   // unten rechts
];

const FRAME_BOX  = [20, 480, 902, 610];
const CROWN_BOXES = [[388, 8, 170, 82], [398, 1225, 155, 72]];
const FAN_BOX    = [0, 112, 142, 156];
const FLOOR_Y    = 1448;

/* Zonen für die echte Flammen-/Rauchverformung (inkl. Flammen hinter der oberen Kobra).
   Geschützte Objekte werden darin per Formmaske präzise ausgespart. */
const FIRE_BOXES = [
  [0, 0,    942, 255],     // obere Zone
  [0, 1030, 942, 425]      // untere Zone
];

/**
 * Kobra-Haube als Form: oben halbe Ellipse, unten zur Spitze zulaufend.
 * Liefert 1 = geschützt, mit 16 px weichem Rand nach außen.
 */
function hoodProtect(x, y, cx, cy, rx, ry, tipY) {
  let hw;
  if (y <= cy) {
    const t = (cy - y) / ry;
    hw = t >= 1 ? -40 : rx * Math.sqrt(1 - t * t);
  } else {
    hw = y >= tipY ? -40 : rx * (1 - Math.pow((y - cy) / (tipY - cy), 1.6));
  }
  return smooth(-16, 2, hw - Math.abs(x - cx));
}

/** Schutz für alles, was bei der Flammenverformung unverändert bleiben muss. */
function fireProtect(x, y, equip) {
  let p = equip;
  if (y < 420) {
    p = Math.max(p,
      hoodProtect(x, y, 473, 120, 125, 62, 250),                       // obere Kobra
      softRect(x, y, [388, 6, 172, 86], 14),                           // obere Krone
      1 - smooth(0.10, 0.20, Math.abs(ellipse(x, y, 470, 118, 218, 50) - 1)),  // oberer Ring
      softRect(x, y, [200, 200, 550, 150], 18),                        // Schriftzug
      softRect(x, y, [300, 335, 345, 100], 18));                       // LIVE-Symbol
  } else if (y > 1150) {
    p = Math.max(p,
      hoodProtect(x, y, 470, 1332, 172, 54, 1460),                     // untere Kobra
      softRect(x, y, [398, 1222, 157, 78], 14),                        // untere Krone
      1 - smooth(0.10, 0.20, Math.abs(ellipse(x, y, 470, 1335, 178, 52) - 1)));  // unterer Ring
  }
  return p;
}

/** Separierbarer Box-Blur (zweimal angewendet ≈ Gauß). */
function blur(src, r) {
  const tmp = new Float32Array(W * H);
  const out = new Float32Array(W * H);
  const pass = (a, b, horizontal) => {
    const len = horizontal ? W : H, lines = horizontal ? H : W;
    const norm = 1 / (2 * r + 1);
    for (let l = 0; l < lines; l++) {
      const idx = i => horizontal ? l * W + i : i * W + l;
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += a[idx(Math.min(len - 1, Math.max(0, i)))];
      for (let i = 0; i < len; i++) {
        b[idx(i)] = sum * norm;
        sum += a[idx(Math.min(len - 1, i + r + 1))] - a[idx(Math.max(0, i - r))];
      }
    }
  };
  pass(src, tmp, true);  pass(tmp, out, false);
  pass(out, tmp, true);  pass(tmp, out, false);
  return out;
}

/**
 * @param {Uint8ClampedArray} src RGBA-Pixel des Originalbildes (W × H)
 * @returns {{maskA: Uint8Array, maskB: Uint8Array, maskC: Uint8Array}}
 */
export function buildMasks(src) {
  const N = W * H;
  const maskA = new Uint8Array(N * 4);
  const maskB = new Uint8Array(N * 4);
  const maskC = new Uint8Array(N * 4);
  const maskD = new Uint8Array(N * 4);
  const heatF  = new Float32Array(N);
  const sparkAllowF = new Float32Array(N);
  const frameF = new Float32Array(N);
  const crownF = new Float32Array(N);
  const ringF  = new Float32Array(N);

  const { ringTop: rt, ringBot: rb } = GEO;

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x, i = p * 4;
      const r = src[i], g = src[i + 1], b = src[i + 2];
      const l = Math.max(r, g, b);
      const sat = l > 0 ? (l - Math.min(r, g, b)) / l : 0;
      // 4 px Schutzrand: auch beim Hochskalieren der Lichtebene gelangt kein Licht in die Spielfläche
      const outside = !insidePlay(x, y, 4);

      let equip = 0;
      if (y < 380) for (const z of EQUIPMENT_ZONES) equip = Math.max(equip, softRect(x, y, z, 14));
      let logo = equip;
      for (const z of LOGO_ZONES) logo = Math.max(logo, softRect(x, y, z, 30));

      // --- Rauch ---
      let zone = 0;
      for (const bx of SMOKE_BOXES) zone = Math.max(zone, feather(x, y, bx, 60));
      zone *= 1 - logo;
      if (!outside || insidePlay(x, y, 24)) zone = 0;
      const smokeImg = zone * smooth(10, 55, l) * (1 - smooth(160, 240, l));

      // --- Verformungszone Flammen/Rauch: Rauchzone ohne Rahmen, ohne Boden ---
      const frameKeep = softRect(x, y, FRAME_BOX, 28);
      let fz = 0;
      for (const bx of FIRE_BOXES) fz = Math.max(fz, feather(x, y, bx, 60));
      if (insidePlay(x, y, 30)) fz = 0;
      const warp = fz * (1 - fireProtect(x, y, equip)) * (1 - frameKeep) * (1 - smooth(1440, 1452, y));
      heatF[p] = warp * smooth(140, 235, l);
      sparkAllowF[p] = (1 - logo) * (1 - frameKeep) * (insidePlay(x, y, 30) ? 0 : 1);
      maskD[i] = warp * 255;

      // --- Rahmen ---
      const frame = feather(x, y, FRAME_BOX, 4) * smooth(95, 215, l) * (outside ? 1 : 0);

      // --- Ringe ---
      let ring = 0;
      if (y < 260) {
        const d = ellipse(x, y, rt.c[0], rt.c[1], rt.r[0], rt.r[1]);
        ring = smooth(0.6, 0.85, d) * (1 - smooth(1.18, 1.4, d)) *
               smooth(88, 112, Math.abs(x - rt.c[0])) * smooth(110, 210, l) * (1 - equip);
      } else if (y > 1240 && y < 1440) {
        const d = ellipse(x, y, rb.c[0], rb.c[1], rb.r[0], rb.r[1]);
        ring = smooth(0.6, 0.85, d) * (1 - smooth(1.18, 1.4, d)) *
               smooth(80, 105, Math.abs(x - rb.c[0])) * smooth(110, 210, l);
      }

      // --- Boden ---
      const floor = y >= FLOOR_Y ? smooth(35, 190, l) * smooth(0, 18, y - FLOOR_Y) : 0;

      // --- Kronen ---
      let crown = 0;
      for (const bx of CROWN_BOXES) crown = Math.max(crown, feather(x, y, bx, 6) * smooth(120, 225, l));

      // --- PC-Lüfter ---
      const fans = feather(x, y, FAN_BOX, 8) * smooth(100, 210, l) * smooth(0.25, 0.5, sat);

      // --- Partikelzone ---
      let allow = insidePlay(x, y, 30) ? 0 : 1;
      allow *= 1 - logo;
      allow *= 1 - softRect(x, y, [PLAY.x0 - 30, PLAY.y0 - 30, PLAY.x1 - PLAY.x0 + 60, PLAY.y1 - PLAY.y0 + 60], 25);

      // --- LIVE-Umrandung: nur die helle Neonlinie (Logo/Schrift liegen ≥ 14 px weiter innen) ---
      let badge = 0;
      if (x > 290 && x < 655 && y > 320 && y < 450) {
        const sd = Math.abs(badgeSDF(x, y));
        badge = smooth(110, 215, l) * (1 - smooth(5, 8, sd));
      }

      frameF[p] = frame; crownF[p] = crown; ringF[p] = ring;

      maskA[i] = smokeImg * 255; maskA[i + 1] = frame * 255; maskA[i + 2] = ring * 255; maskA[i + 3] = floor * 255;
      maskB[i] = crown * 255;    maskB[i + 1] = fans * 255;  maskB[i + 3] = allow * 255;
      maskC[i + 1] = zone * 255; maskC[i + 2] = badge * 255; maskC[i + 3] = outside ? 255 : 0;
    }
  }

  // Halos (Blitz-Zone um Rahmen/Kronen, Glow um Ringe)
  const fc = new Float32Array(N);
  for (let p = 0; p < N; p++) fc[p] = Math.max(frameF[p], crownF[p]);
  const halo = blur(fc, 10);
  const ringHalo = blur(ringF, 5);
  for (let p = 0; p < N; p++) {
    const i = p * 4;
    maskB[i + 2] = Math.min(1, halo[p] * 1.6) * 255 * (maskC[i + 3] ? 1 : 0);
    maskC[i]     = Math.min(1, ringHalo[p] * 2.2) * 255;
  }

  // Hitze (weich) und Funkenbahnen: Hitze wird nach oben "verschmiert" und klingt ab
  const heat = blur(heatF, 6);
  const trail = new Float32Array(N);
  for (let x = 0; x < W; x++) {
    for (let y = H - 1; y >= 0; y--) {
      const p = y * W + x;
      const h = Math.min(1, heat[p] * 2);
      trail[p] = y < H - 1 ? Math.max(h, trail[p + W] * 0.988) : h;
    }
  }
  for (let p = 0; p < N; p++) {
    const i = p * 4;
    maskD[i + 1] = Math.min(1, heat[p] * 2) * 255;
    maskD[i + 2] = Math.min(1, trail[p]) * sparkAllowF[p] * 255;
  }

  return { maskA, maskB, maskC, maskD };
}
