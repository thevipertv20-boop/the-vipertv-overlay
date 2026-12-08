/* =========================================================
   GLSL-Shader (WebGL 1) – alle Lichteffekte in EINEM Durchlauf.
   Ausgabe = reines Zusatzlicht (wird per "screen" über das
   Originalbild gelegt, das Bild selbst wird nie verändert).
   Qualitätsstufen steuern #defines (OCT, WARP_FULL, VOLUME, PARTICLE_LAYERS).
   ========================================================= */

export const VERTEX = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

export const FRAGMENT = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

uniform vec2  uRes;
uniform float uTime;
uniform float uDebug;
uniform sampler2D uImg;
uniform sampler2D uMaskA;
uniform sampler2D uMaskB;
uniform sampler2D uMaskC;
uniform sampler2D uMaskD;

#define W 942.0
#define H 1670.0
#define TAU 6.2831853

const vec3 CYAN    = vec3(0.10, 0.85, 1.00);
const vec3 BLUE    = vec3(0.12, 0.45, 1.00);
const vec3 VIOLET  = vec3(0.58, 0.22, 1.00);
const vec3 MAGENTA = vec3(0.95, 0.30, 1.00);

/* ---------- Noise ---------- */
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
/* Gradient-Noise, Wertebereich ca. -0.7 … 0.7 */
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = dot(hash22(i) * 2.0 - 1.0, f);
  float b = dot(hash22(i + vec2(1.0, 0.0)) * 2.0 - 1.0, f - vec2(1.0, 0.0));
  float c = dot(hash22(i + vec2(0.0, 1.0)) * 2.0 - 1.0, f - vec2(0.0, 1.0));
  float d = dot(hash22(i + 1.0) * 2.0 - 1.0, f - 1.0);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
const mat2 ROT = mat2(1.6, 1.2, -1.2, 1.6);
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < OCT; i++) { v += a * noise(p); p = ROT * p; a *= 0.5; }
  return v;
}
vec3 hsv2rgb(vec3 c) {
  vec3 p = abs(fract(c.xxx + vec3(1.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0);
  return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y);
}
/* Seitenfarbe: links Cyan/Blau, rechts Violett/Magenta */
vec3 sideColor(float x, vec3 l, vec3 r) { return mix(l, r, smoothstep(300.0, 640.0, x)); }

/* ---------- 1) Volumetrischer Rauch (Domain-Warping) ---------- */
float smokeDensity(vec2 p, float t) {
  vec2 q = vec2(fbm(p + vec2(0.0, t * 0.030)),
                fbm(p + vec2(5.2, 1.3) + vec2(t * 0.018, t * 0.026)));
#ifdef WARP_FULL
  vec2 r = vec2(fbm(p + 3.2 * q + vec2(1.7, 9.2) + vec2(t * 0.040, 0.0)),
                fbm(p + 3.2 * q + vec2(8.3, 2.8) - vec2(t * 0.035, 0.0)));
#else
  vec2 r = q;
#endif
  /* +t in y => Strukturen steigen nach oben */
  return fbm(p * 1.35 + 2.4 * r + vec2(0.0, t * 0.055));
}

vec3 smoke(vec2 d, float img, float zone, float t) {
  vec2 p = d / 210.0;
  float n = smokeDensity(p, t);
  float dens = smoothstep(-0.12, 0.42, n);
  float shade = 1.0;
#ifdef VOLUME
  /* Selbstschattierung: Licht von oben -> wirkt plastisch/volumetrisch */
  float n2 = smokeDensity(p + vec2(0.025, -0.055), t);
  shade = clamp(0.75 + (n2 - n) * 5.0, 0.35, 1.45);
#endif
  float m = clamp(img * 1.1 + zone * 0.32, 0.0, 1.0);
  vec3 col = sideColor(d.x, mix(BLUE, CYAN, dens * 0.6), mix(VIOLET, MAGENTA, dens * 0.5));
  col += vec3(0.55, 0.6, 0.9) * pow(dens, 3.0) * 0.35;          /* helle Kerne */
  return col * dens * shade * m * 0.62;
}

/* ---------- 2) Energie entlang des Neonrahmens ---------- */
vec3 frameEnergy(vec2 d, float frame, float t, out float sParam) {
  vec2 rel = d - vec2(471.0, 788.0);
  float ang = atan(rel.y, rel.x * 0.68);
  float s = ang / TAU + 0.5;
  sParam = s;
  /* weiche, fließende Energiepulse (verschiedene Geschwindigkeiten) */
  float f1 = pow(0.5 + 0.5 * sin((s * 3.0 - t * 0.085) * TAU), 14.0);
  float f2 = pow(0.5 + 0.5 * sin((s * 5.0 + t * 0.052) * TAU + 1.3), 20.0) * 0.75;
  float f3 = pow(0.5 + 0.5 * sin((s * 2.0 - t * 0.031) * TAU + 4.0), 6.0) * 0.35;
  /* nahtloses Knistern: Noise auf einem Kreis (kein Sprung bei 360°) */
  vec2 cp = vec2(cos(ang - t * 0.35), sin(ang - t * 0.35)) * 38.0;
  float crack = smoothstep(0.08, 0.55, noise(cp + vec2(t * 0.9, -t * 0.6)));
  float flow = f1 + f2 + f3;
  float e = frame * (0.16 + 0.85 * flow + 0.42 * crack * (0.35 + flow));
  vec3 col = sideColor(d.x, CYAN, MAGENTA);
  return mix(col, vec3(1.0), clamp(flow * 0.45, 0.0, 0.6)) * e;
}

/* ---------- 3) Kleine elektrische Blitze (Rahmenkanten + Kronen) ---------- */
float arcs(vec2 d, float halo, float s, float t, bool crown) {
  /* Segmente entlang des Rahmens zünden selten und blenden weich ein/aus */
  float segs = crown ? 9.0 : 22.0;
  float coord = crown ? fract(d.x / 170.0) : s;
  float k = coord * segs;
  float seg = floor(k);
  float h = hash12(vec2(seg, crown ? 91.0 : 7.0));
  float period = crown ? 4.5 + h * 6.0 : 3.5 + h * 7.0;
  float ph = fract(t / period + h * 7.13);
  float env = smoothstep(0.0, 0.035, ph) * smoothstep(0.17, 0.07, ph);
  env *= sin(fract(k) * 3.14159);                         /* weiche Segmentgrenzen */
  if (env < 0.001) return 0.0;
  if (crown) {
    /* Kronen: feines Knistern */
    vec2 ap = d * 0.11 + vec2(t * 1.9, -t * 1.45) + h * 40.0;
    float v = abs(noise(ap) + 0.5 * noise(ap * 2.3 + 3.1));
    return (smoothstep(0.05, 0.0, v) + smoothstep(0.22, 0.0, v) * 0.35) * env * halo;
  }
  /* Rahmen: Der Halo dient als Distanzfeld zur Neonlinie. Der Blitz folgt einer
     Höhenlinie, deren Lage per Noise gezackt entlang des Rahmens wandert
     -> zusammenhängende, gezackte Bögen, die sich an den Rahmen schmiegen. */
  float tc = s * 2900.0;                                   /* ~Umfang in Bildpixeln */
  float lvl = 0.30 + 0.24 * noise(vec2(tc * 0.040 + h * 13.0, t * 1.7))
                   + 0.12 * noise(vec2(tc * 0.150, -t * 3.3))
                   + 0.05 * noise(vec2(tc * 0.550, t * 7.0));
  float dh = abs(halo - lvl);
  float core = smoothstep(0.05, 0.0, dh);
  float glow = smoothstep(0.20, 0.0, dh) * 0.5;
  return (core * 2.2 + glow) * env * smoothstep(0.03, 0.12, halo);
}

/* ---------- 4) Energieringe um die Kobras ---------- */
vec3 rings(vec2 d, float ringM, float ringH, float t) {
  bool top = d.y < 800.0;
  vec2 c  = top ? vec2(470.0, 118.0) : vec2(470.0, 1335.0);
  vec2 rr = top ? vec2(218.0, 50.0)  : vec2(178.0, 52.0);
  float dir = top ? 1.0 : -1.0;
  float spd = top ? 0.62 : 0.48;
  float a = atan((d.y - c.y) / rr.y, (d.x - c.x) / rr.x);
  float a1 = a - dir * t * spd;
  float w1 = pow(0.5 + 0.5 * cos(a1), 16.0);
  float w2 = pow(0.5 + 0.5 * cos(a1 + 3.14159), 16.0);
  /* fließende Energie: Noise auf rotierendem Kreis (nahtlos) */
  float a2 = a - dir * t * spd * 1.7;
  float n = 0.5 + 0.5 * noise(vec2(cos(a2), sin(a2)) * 5.0 + vec2(t * 0.25, 0.0));
  vec3 base = sideColor(d.x, CYAN, MAGENTA);
  vec3 col = CYAN * w1 * 1.3 + MAGENTA * w2 * 1.3 + base * (0.18 + 0.45 * n * n);
  col += vec3(1.0) * (w1 + w2) * ringM * 0.6;              /* heller Kometenkern */
  return col * (ringM * 1.0 + ringH * 0.55);
}

/* ---------- 5) Kronen: dezentes elektrisches Schimmern ---------- */
vec3 crownGlow(vec2 d, float crown, float t) {
  float sweep = pow(0.5 + 0.5 * sin(d.x * 0.045 - t * 1.1 + d.y * 0.03), 8.0);
  float flick = 0.6 + 0.4 * noise(vec2(d.x * 0.08, t * 1.7));
  return sideColor(d.x, CYAN, MAGENTA) * crown * (0.10 + 0.45 * sweep) * flick;
}

/* ---------- 10) Echte Flammen-/Rauchbewegung (Verformung des Originals) ----------
   Die Flammen- und Rauchbereiche werden aus den Originalpixeln neu gezeichnet:
   - Flowmap: zwei zeitversetzte Abtastungen, die nach oben wandern und weich
     überblendet werden -> Inhalt steigt endlos auf, ohne Neustart.
   - Domain-Warping-Turbulenz: Flammen schlängeln und verwirbeln, mit der Höhe stärker.
   - Erosion: Rauch löst sich beim Aufsteigen dynamisch auf.
   Die Originalfläche darunter wird per statischer CSS-Maske abgedunkelt
   (.fire-erase), daher ersetzt das Ergebnis die Flammen statt sie zu überlagern. */
#define FLAME_L 215.0     /* Flammenzentrum links (Boden)  */
#define FLAME_R 730.0     /* Flammenzentrum rechts (Boden) */

/* Flackern der Flammen links/rechts (für Bodenreflexion) */
float flameFlicker(float side, float t) {
  return 0.62 + 0.28 * noise(vec2(t * 1.6, side * 7.3)) + 0.16 * noise(vec2(t * 4.3, side * 3.1 + 9.0));
}

/* Abtastung mit Schutz: liegt die Quelle außerhalb der Flammenzone (Kobra,
   Schriftzug, Rahmen …), wird stattdessen das unbewegte Originalpixel genutzt.
   So können auch große Verformungen niemals geschützte Inhalte mitziehen. */
vec3 fireSample(vec2 s, vec3 orig) {
  vec2 su = s / vec2(W, H);
  float inZone = smoothstep(0.12, 0.55, texture2D(uMaskD, su).r);
  return mix(orig, texture2D(uImg, su).rgb, inZone);
}

vec3 fireWarp(vec2 d, vec2 uv, float zone, float heat, float t) {
  float T = t * 2.0;                                      /* doppelte Geschwindigkeit */
  bool bottom = d.y > 800.0;
  float base = bottom ? 1446.0 : 250.0;
  float height = clamp((base - d.y) / 300.0, 0.0, 1.0);   /* 0 = Flammenfuß */

  /* großräumige Verwirbelung: Curl-Noise (quellenfreies Wirbelfeld, steigt auf) */
  vec2 pc = d / 210.0 + vec2(0.0, T * 0.10);
  float n0 = fbm(pc);
  vec2 curl = vec2(fbm(pc + vec2(0.0, 0.06)) - n0, -(fbm(pc + vec2(0.06, 0.0)) - n0)) / 0.06;

  /* feine Turbulenz (Domain Warping) – lässt die Flammen schlängeln */
  vec2 p = d / 105.0;
  vec2 w1 = vec2(fbm(p * 0.8 + vec2(0.0, T * 0.32)), fbm(p * 0.8 + vec2(3.1, T * 0.27)));
  vec2 turb = vec2(fbm(p + 1.9 * w1 + vec2(0.0, T * 0.55)),
                   fbm(p + 1.9 * w1 + vec2(4.7, T * 0.47)));

  /* 4-fache Verformungsstärke gegenüber vorher, mit der Höhe zunehmend */
  float amp = zone * (12.0 + 52.0 * height) * mix(1.0, 1.3, heat);
  vec2 disp = (vec2(turb.x * 1.5, turb.y * 0.55) + curl * 0.30) * amp;

  /* Flowmap: Inhalt steigt kontinuierlich auf (Abtastung von weiter unten),
     zwei um eine halbe Periode versetzte Phasen werden weich überblendet */
  float P = 1.2;                                          /* halbe Periode = doppeltes Tempo */
  float jit = noise(d * 0.007) * 0.6;
  float ph1 = fract(t / P + jit);
  float ph2 = fract(t / P + jit + 0.5);
  float L = zone * mix(26.0, 54.0, heat);
  vec2 s1 = d + disp + vec2(0.0, ph1 * L);
  vec2 s2 = d + disp + vec2(0.0, ph2 * L);
  if (bottom) { s1.y = min(s1.y, 1444.0); s2.y = min(s2.y, 1444.0); }   /* Flammenfuß speist nach */
  vec3 orig = texture2D(uImg, uv).rgb;
  vec3 c1 = fireSample(s1, orig);
  vec3 c2 = fireSample(s2, orig);
  float k = 1.0 - abs(1.0 - 2.0 * ph1);                   /* 0 an den Sprungstellen */
  vec3 c = mix(c2, c1, k);

  /* Rauch löst sich beim Aufsteigen großflächig auf (nicht in den Flammenkernen) */
  float ero = smoothstep(-0.28, 0.32, fbm(d / 70.0 + vec2(0.0, T * 0.22) + w1 + curl * 0.15));
  c *= mix(1.0, 0.45 + 0.75 * ero, (1.0 - heat) * height * zone);
  /* lebendige Flammenkerne */
  c *= 1.0 + heat * 0.22 * noise(vec2(T * 2.7, d.x * 0.03 + d.y * 0.01));

  return c * zone;
}

/* ---------- 11) Aufsteigende Funken ---------- */
vec3 sparks(vec2 d, float region, float t) {
  vec3 col = vec3(0.0);
  for (int L = 0; L < SPARK_LAYERS; L++) {
    float fl = float(L);
    float cs = 22.0 + fl * 11.0;                /* Zellgröße */
    float sp = 1.5 - fl * 0.35;                 /* Zellen pro Sekunde nach oben */
    vec2 q = d / cs + vec2(fl * 5.3, t * sp);
    vec2 id = floor(q), f = fract(q);
    float h = hash12(id + fl * 31.0);
    if (h < 0.58) continue;
    vec2 pos = vec2(0.5 + 0.3 * (hash12(id + 4.4) - 0.5), 0.5);
    pos.x += 0.22 * sin(t * (1.5 + h * 2.0) + h * 50.0 + q.y * 1.7);   /* tänzeln */
    vec2 dv = (f - pos) * vec2(cs, cs * 0.55);  /* leicht in Flugrichtung gestreckt */
    float dist2 = dot(dv, dv);
    float r = 0.6 + 0.7 * hash12(id + 2.3);
    float g = exp(-dist2 / (2.0 * r * r)) + 0.25 * exp(-dist2 / (14.0 * r * r));
    float life = 0.45 + 0.55 * sin(t * (1.8 + h * 2.5) + h * 20.0);
    vec3 c = sideColor(d.x, vec3(0.55, 0.92, 1.0), vec3(0.98, 0.62, 1.0));
    col += c * g * max(life, 0.0) * 1.3;
  }
  return col * region;
}

/* ---------- 6) Bodenreflexionen (reagieren auf die Flammen) ---------- */
vec3 floorLight(vec2 d, vec2 uv, float fl, float t) {
  float wl = exp(-pow((d.x - FLAME_L) / 120.0, 2.0));
  float wr = exp(-pow((d.x - FLAME_R) / 120.0, 2.0));
  float fL = flameFlicker(0.0, t), fR = flameFlicker(1.0, t);
  /* unter den Flammen stärker bewegte Spiegelung */
  float wob = 1.0 + 1.6 * (wl + wr);
  vec2 disp = vec2(noise(d * vec2(0.018, 0.055) + vec2(t * 0.30, t * 0.17)),
                   noise(d * vec2(0.022, 0.045) - vec2(t * 0.26, 0.0))) * vec2(6.0, 3.5) * wob / vec2(W, H);
  vec3 a0 = texture2D(uImg, uv).rgb;
  vec3 a1 = texture2D(uImg, uv + disp).rgb;
  vec3 shimmer = max(a1 - a0, 0.0) * 1.5;
  float band = pow(0.5 + 0.5 * sin(d.x * 0.017 + d.y * 0.007 - t * 0.55), 10.0)
             + pow(0.5 + 0.5 * sin(d.x * 0.011 - d.y * 0.005 + t * 0.37 + 2.0), 14.0) * 0.8;
  /* flackernder Flammenschein, nach unten abnehmend */
  float near = exp(-(d.y - 1448.0) / 110.0);
  vec3 glow = a1 * (wl * fL + wr * fR) * near * 0.55
            + (BLUE * wl * fL + VIOLET * wr * fR) * near * 0.10;
  return (shimmer + a0 * band * 0.5 + glow) * fl;
}

/* ---------- 7) RGB-Beleuchtung des Gaming-PCs ---------- */
vec3 fanLight(vec2 d, float fan, float t) {
  float cx = d.x < 77.0 ? 52.0 : 102.0;
  float cy = d.y < 188.0 ? 165.0 : (d.y < 234.0 ? 212.0 : 256.0);
  float a = atan(d.y - cy, d.x - cx);
  float hue = fract(t * 0.045 + a / TAU + cy * 0.0021 + cx * 0.0035);
  float spin = 0.55 + 0.45 * cos(a * 2.0 - t * 2.2);
  return hsv2rgb(vec3(hue, 0.8, 1.0)) * fan * spin * 0.8;
}

/* ---------- 9) Neonumrandung des LIVE-Badges ----------
   Stadionform, exakt vermessen: Mitte (472.5|383.5), halbe Breite 152.5, Radius 40.5.
   sdf = Abstand zur Neonlinie (negativ = innen). Alles tiefer als 11 px innen
   wird auf 0 gesetzt -> TikTok-Logo, Punkt und Schriftzug LIVE bleiben unberührt. */
#define B_C  vec2(472.5, 383.5)
#define B_HS 112.0      /* halbe Länge der Geraden (152.5 - 40.5) */
#define B_R  40.5

vec3 liveBadge(vec2 d, float line, float t) {
  vec2 q = d - B_C;
  float sdf = length(vec2(max(abs(q.x) - B_HS, 0.0), q.y)) - B_R;
  /* innen: Logo/Punkt/LIVE schützen · außen: max. 14 px (Schriftzug THE VIPERTV
     endet ca. 24 px über der Umrandung und bleibt unberührt) */
  float protect = smoothstep(-11.0, -7.0, sdf) * (1.0 - smoothstep(9.0, 14.0, sdf));
  if (protect <= 0.0) return vec3(0.0);

  /* Bogenlängen-Parameter s (0..1) im Uhrzeigersinn -> gleichmäßige Geschwindigkeit */
  float P = 4.0 * B_HS + TAU * B_R;
  float u;
  if (q.x > B_HS) {
    u = 2.0 * B_HS + (atan(q.y, q.x - B_HS) + 1.5707963) * B_R;
  } else if (q.x < -B_HS) {
    float ph = atan(q.y, q.x + B_HS);
    if (ph < 0.0) ph += TAU;
    u = 4.0 * B_HS + 3.14159265 * B_R + (ph - 1.5707963) * B_R;
  } else if (q.y < 0.0) {
    u = q.x + B_HS;
  } else {
    u = 2.0 * B_HS + 3.14159265 * B_R + (B_HS - q.x);
  }
  float s = u / P;

  /* sanftes Pulsieren der ganzen Umrandung (4,2 s) */
  float breathe = 0.62 + 0.38 * sin(t * TAU / 4.2);

  /* kontinuierlich fließende blaue und violette Energie (gegenläufig, nahtlos) */
  float fb = pow(0.5 + 0.5 * sin(TAU * (s * 2.0 - t * 0.085)), 5.0);
  float fv = pow(0.5 + 0.5 * sin(TAU * (s * 3.0 + t * 0.061) + 1.7), 5.0);
  float a2 = TAU * (s - t * 0.05);
  float n  = 0.5 + 0.5 * noise(vec2(cos(a2), sin(a2)) * 7.0 + vec2(t * 0.22, 0.0));
  vec3 energy = BLUE * fb * 0.9 + VIOLET * fv * 0.9 + sideColor(d.x, CYAN, MAGENTA) * (0.22 + 0.4 * n);

  /* heller Lichtimpuls mit Schweif, eine Runde in 5,5 s */
  float ds = fract(s - t / 5.5 + 0.5) - 0.5;
  float head = exp(-ds * ds / (2.0 * 0.007 * 0.007));
  float tail = ds < 0.0 ? exp(ds / 0.07) * 0.55 : 0.0;
  vec3 pulse = mix(sideColor(d.x, CYAN, MAGENTA), vec3(1.0), 0.65) * (head + tail);

  /* Licht auf der Neonlinie + weicher Schein um die Linie */
  float glow = exp(-abs(sdf) / 4.5);
  vec3 col = (energy * breathe + pulse * 1.4) * (line + glow * 0.5);

  /* dezente elektrische Energie: gezackte Bögen knapp außerhalb der Linie */
  float seg = floor(s * 12.0);
  float h = hash12(vec2(seg, 53.0));
  float period = 3.0 + h * 5.0;
  float ph = fract(t / period + h * 5.31);
  float env = smoothstep(0.0, 0.04, ph) * smoothstep(0.2, 0.08, ph) * sin(fract(s * 12.0) * 3.14159);
  if (env > 0.001) {
    float lvl = 3.5 + 3.0 * noise(vec2(s * 95.0 + h * 17.0, t * 2.1)) + 1.4 * noise(vec2(s * 300.0, -t * 4.2));
    float da = abs(sdf - lvl);
    float arc = smoothstep(0.75, 0.0, da) * 1.3 + smoothstep(2.6, 0.0, da) * 0.3;
    col += sideColor(d.x, vec3(0.7, 0.95, 1.0), vec3(1.0, 0.75, 1.0)) * arc * env * 0.85;
  }
  return col * protect;
}

/* ---------- 8) Schwebende Energiepartikel ---------- */
vec3 particles(vec2 d, float allow, float t) {
  vec3 col = vec3(0.0);
  for (int L = 0; L < PARTICLE_LAYERS; L++) {
    float fl = float(L);
    float cs = 52.0 + fl * 34.0;                /* Zellgröße */
    float sp = 0.10 - fl * 0.022;               /* Steiggeschwindigkeit */
    vec2 q = d / cs + vec2(fl * 3.7, t * sp);
    vec2 id = floor(q), f = fract(q);
    float h = hash12(id + fl * 17.0);
    if (h < 0.62) continue;                     /* nur ein Teil der Zellen */
    vec2 pos = 0.3 + 0.4 * hash22(id + 3.1);
    pos.x += 0.12 * sin(t * (0.5 + h) + h * 40.0);
    float dist = length((f - pos) * cs);
    float r = 0.9 + 1.6 * hash12(id + 9.7) + fl * 0.4;
    float g = exp(-dist * dist / (2.0 * r * r)) + 0.22 * exp(-dist * dist / (18.0 * r * r));
    float tw = 0.55 + 0.45 * sin(t * (0.6 + h * 0.8) + h * 30.0);
    vec3 c = mix(CYAN, MAGENTA, step(0.5, hash12(id + 5.3)));
    c = mix(c, sideColor(d.x, CYAN, MAGENTA), 0.5);
    col += c * g * tw * 0.75;
  }
  return col * allow;
}

void main() {
  vec2 uv = vec2(gl_FragCoord.x / uRes.x, 1.0 - gl_FragCoord.y / uRes.y);
  vec2 d = uv * vec2(W, H);                       /* Koordinaten in Bildpixeln */
  float t = uTime;

  vec4 mA = texture2D(uMaskA, uv);
  vec4 mB = texture2D(uMaskB, uv);
  vec4 mC = texture2D(uMaskC, uv);
  vec4 mD = texture2D(uMaskD, uv);

  if (uDebug > 2.5) {                                     /* ?debug=3: Flammen-Masken */
    gl_FragColor = vec4(mD.g, mD.r * 0.6, mD.b, 1.0);
    return;
  }
  if (uDebug > 1.5) {                                     /* ?debug=2: nur Blitze */
    float sd = 0.0;
    vec3 dummy = frameEnergy(d, 0.0, t, sd);
    bool cr = d.y < 300.0 || d.y > 1150.0;
    gl_FragColor = vec4(vec3(arcs(d, mB.b, sd, t, cr)) * mC.a + vec3(0.0, mB.b * 0.15, 0.0), 1.0);
    return;
  }
  if (uDebug > 0.5) {
    gl_FragColor = vec4(mA.g + mA.b + mB.r + mB.b * 0.4, mA.r + mC.g * 0.3 + mB.a * 0.15, mA.a + mB.g + mC.r * 0.5, 1.0) * mC.a;
    return;
  }
  if (mC.a < 0.01) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }  /* Spielfläche: nichts */

  vec3 light = vec3(0.0);
  float s = 0.0;

  if (mA.r + mC.g > 0.01)  light += smoke(d, mA.r, mC.g, t);
  if (mA.g + mB.b > 0.01) {
    light += frameEnergy(d, mA.g, t, s);
    if (mB.b > 0.02) {
      bool crown = d.y < 300.0 || d.y > 1150.0;
      light += sideColor(d.x, vec3(0.65, 0.95, 1.0), vec3(1.0, 0.7, 1.0)) * arcs(d, mB.b, s, t, crown) * (crown ? 0.7 : 1.0);
    }
  }
  if (mA.b + mC.r > 0.01)  light += rings(d, mA.b, mC.r, t);
  if (mB.r > 0.01)         light += crownGlow(d, mB.r, t);
  if (mA.a > 0.01)         light += floorLight(d, uv, mA.a, t);
  if (mB.g > 0.01)         light += fanLight(d, mB.g, t);
  if (mB.a > 0.01)         light += particles(d, mB.a, t);
  if (d.x > 290.0 && d.x < 655.0 && d.y > 320.0 && d.y < 450.0)
                           light += liveBadge(d, mC.b, t);   /* nur im Badge-Bereich berechnet */
  if (mD.b > 0.01)         light += sparks(d, mD.b, t);

  light = 1.0 - exp(-light * 1.15);              /* weiche Sättigung statt hartem Clipping */

  /* bewegte Flammen/Rauch (ersetzt die per CSS abgedunkelte Originalfläche) */
  vec3 fire = mD.r > 0.004 ? fireWarp(d, uv, mD.r, mD.g, t) : vec3(0.0);
  vec3 col = fire + light - fire * light;        /* screen-Kombination */
  gl_FragColor = vec4(col * mC.a, 1.0);
}
`;
