/* =========================================================
   WebGL-Renderer: ein Vollbild-Dreieck, ein Fragment-Shader.
   ========================================================= */
import { VERTEX, FRAGMENT } from './shaders.js';
import { W, H } from './masks.js';

/** Qualitätsstufen (URL: ?quality=low|high|ultra) */
export const QUALITY = {
  low:   { res: 0.5,  fps: 30, oct: 3, warp: false, volume: false, particles: 1, sparks: 1 },
  high:  { res: 0.75, fps: 60, oct: 4, warp: true,  volume: false, particles: 2, sparks: 2 },
  ultra: { res: 1.0,  fps: 60, oct: 5, warp: true,  volume: true,  particles: 3, sparks: 3 }
};

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s);
    gl.deleteShader(s);
    throw new Error('Shader-Fehler: ' + log);
  }
  return s;
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{img: HTMLImageElement, masks: object, quality: object, debug: boolean, onStats?: Function}} opts
 */
export function createRenderer(canvas, { img, masks, quality, debug, onStats, onLost, onRestored }) {
  const gl = canvas.getContext('webgl', {
    alpha: false, antialias: false, depth: false, stencil: false,
    premultipliedAlpha: true, preserveDrawingBuffer: false
  });
  if (!gl) throw new Error('WebGL nicht verfügbar');

  let prog, uRes, uTime, raf = 0, running = false;
  const t0 = performance.now();

  function setup() {
    const defines =
      `#define OCT ${quality.oct}\n` +
      `#define PARTICLE_LAYERS ${quality.particles}\n` +
      `#define SPARK_LAYERS ${quality.sparks}\n` +
      (quality.warp ? '#define WARP_FULL\n' : '') +
      (quality.volume ? '#define VOLUME\n' : '');

    prog = gl.createProgram();
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, defines + FRAGMENT));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);

    // Vollbild-Dreieck
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    // Texturen: Originalbild + 3 Masken (einmalig hochladen)
    const tex = (unit, name, upload) => {
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      upload();
      gl.uniform1i(gl.getUniformLocation(prog, name), unit);
    };
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    tex(0, 'uImg', () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img));
    const raw = data => () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    tex(1, 'uMaskA', raw(masks.maskA));
    tex(2, 'uMaskB', raw(masks.maskB));
    tex(3, 'uMaskC', raw(masks.maskC));
    tex(4, 'uMaskD', raw(masks.maskD));

    uRes  = gl.getUniformLocation(prog, 'uRes');
    uTime = gl.getUniformLocation(prog, 'uTime');
    gl.uniform1f(gl.getUniformLocation(prog, 'uDebug'), debug);
    resize();
  }

  /** Interne Auflösung = sichtbare Größe × Qualitätsfaktor. */
  function resize() {
    const scale = parseFloat(getComputedStyle(canvas.parentElement).getPropertyValue('--scale')) || 1;
    const k = scale * quality.res;
    canvas.width  = Math.max(1, Math.round(W * k));
    canvas.height = Math.max(1, Math.round(H * k));
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(uRes, canvas.width, canvas.height);
  }

  // Bildratenbegrenzung + Statistik
  const interval = 1000 / quality.fps;
  let last = 0, frames = 0, statT = performance.now(), gpuMs = 0;

  function draw(now) {
    gl.uniform1f(uTime, (now - t0) / 1000);   // durchgehende Zeit -> kein Neustart
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function loop(now) {
    raf = requestAnimationFrame(loop);
    const elapsed = now - last;
    if (elapsed < interval - 1.5) return;
    last = now - (elapsed % interval);
    const a = performance.now();
    draw(now);
    gpuMs += performance.now() - a;
    frames++;
    if (now - statT >= 2000) {
      onStats && onStats({ fps: frames * 1000 / (now - statT), jsMsPerFrame: gpuMs / frames,
                           width: canvas.width, height: canvas.height });
      frames = 0; gpuMs = 0; statT = now;
    }
  }

  function start() { if (!running) { running = true; raf = requestAnimationFrame(loop); } }
  function stop()  { running = false; cancelAnimationFrame(raf); }

  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); stop(); onLost && onLost(); });
  canvas.addEventListener('webglcontextrestored', () => { setup(); start(); onRestored && onRestored(); });

  setup();
  start();

  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return {
    resize, start, stop,
    gpu: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unbekannt'
  };
}
