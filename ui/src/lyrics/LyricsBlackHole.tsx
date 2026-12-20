import { memo, useEffect, useRef } from 'react';
import { isPageVisible, startVisibleRaf } from '../core';
import { usePerfGates } from '../ui';
import './LyricsBlackHole.css';

const VERT = `
attribute vec2 a_pos;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

// Crisp analytic Interstellar/Gargantua black hole overlay (transparent alpha over 4K starfield).
// Zero nested fbm loops -> razor-sharp high-res accretion disk & photon ring at minimal GPU cost.
const FRAG = `
precision mediump float;
uniform vec2 u_res;
uniform float u_time;
uniform float u_snow;
uniform vec3 u_accent;
uniform float u_playing;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float plasmaBand(float r, float a, float t) {
  float w1 = sin(a * 3.0 + r * 14.0 - t * 1.4);
  float w2 = sin(a * 7.0 - r * 26.0 - t * 2.1);
  float w3 = cos(a * 11.0 + r * 38.0 - t * 0.9);
  return 0.5 + 0.28 * w1 + 0.14 * w2 + 0.08 * w3;
}

float snowLayer(vec2 uv, float scale, float speed, float seed) {
  vec2 p = uv * scale;
  p.y += u_time * speed;
  p.x += sin(u_time * 0.24 + p.y * 0.35 + seed) * 0.3;
  vec2 id = floor(p);
  vec2 gv = fract(p) - 0.5;
  float n = hash(id + seed);
  if (n < 0.89) return 0.0;
  vec2 off = vec2(fract(n * 17.3) - 0.5, fract(n * 43.7) - 0.5) * 0.62;
  float d = length(gv - off);
  float r = 0.032 + 0.048 * fract(n * 91.1);
  return smoothstep(r, r * 0.12, d) * (0.4 + 0.6 * fract(n * 11.7));
}

void main() {
  float minSide = min(u_res.x, u_res.y);
  vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / minSide;

  // Black hole center right-of-center behind lyrics
  vec2 bhPos = vec2(0.25, -0.04);
  vec2 p = uv - bhPos;
  float r = length(p);
  float ang = atan(p.y, p.x);

  float rs = 0.205;
  float spin = mix(0.22, 0.72, u_playing);
  float t = u_time * spin;

  vec3 col = vec3(0.0);
  float alpha = 0.0;

  // Subtle outer gravitational lensing swirl wisps (cool blue-violet + warm rim)
  float outerBand = exp(-pow((r - rs * 1.62) / 0.11, 2.0));
  float outerWave = smoothstep(0.32, 0.92, plasmaBand(r, ang, t * 0.7));
  vec3 wispCol = mix(vec3(0.36, 0.62, 1.0), vec3(0.95, 0.72, 0.56), 0.36);
  float wispA = outerBand * outerWave * 0.34;
  col += wispCol * wispA;
  alpha += wispA;

  // Tilted relativistic accretion disk plane
  float tilt = 0.26;
  float ct = cos(tilt);
  float st = sin(tilt);
  vec2 dp = vec2(p.x * ct - p.y * st, (p.x * st + p.y * ct) * 4.7);
  float dr = length(dp);
  float dAng = atan(dp.y, dp.x);
  float streaks = plasmaBand(dr * 0.9, dAng, t * 1.35);
  float fineRings = 0.72 + 0.28 * sin(dr * 78.0 - t * 2.2);
  float diskEnv = exp(-pow((dr - 0.43) / 0.175, 2.0)) * smoothstep(rs * 0.9, rs * 1.18, r);
  float doppler = mix(0.54, 1.52, smoothstep(0.55, -0.55, dp.x));
  float frontMask = smoothstep(0.06, -0.05, dp.y);

  vec3 hotWhite = vec3(1.0, 0.95, 0.86);
  vec3 goldEdge = mix(vec3(0.94, 0.44, 0.16), u_accent, 0.24);
  vec3 diskCol = mix(goldEdge, hotWhite, smoothstep(0.3, 0.9, streaks * fineRings));
  float diskA = diskEnv * (0.26 + 0.74 * streaks) * fineRings * doppler * (0.72 + 0.46 * frontMask);
  col += diskCol * diskA;
  alpha += diskA;

  // Crisp upper & lower gravitationally-lensed Einstein arches bent around shadow
  float archR = length(vec2(p.x * 0.97, p.y * 1.07));
  float archWave = plasmaBand(archR * 1.2, ang, -t * 0.9);
  float archEnv = exp(-pow((archR - 0.252) / 0.042, 2.0)) * smoothstep(0.0, 0.22, abs(p.y));
  float archA = archEnv * (0.38 + 0.62 * archWave) * 0.86;
  col += diskCol * archA;
  alpha += archA;

  // Razor-sharp inner photon ring + delicate icy relativistic rim
  float photon = exp(-pow((r - rs * 1.045) / 0.0085, 2.0));
  float rimCyan = exp(-pow((r - rs * 1.095) / 0.022, 2.0));
  col += mix(hotWhite, vec3(0.86, 0.95, 1.0), 0.28) * photon * 0.92;
  col += mix(vec3(0.42, 0.74, 1.0), u_accent, 0.22) * rimCyan * 0.42;
  alpha += photon * 0.95 + rimCyan * 0.42;

  // Soft gravitational halo
  float halo = exp(-r * 3.1) * 0.18;
  col += mix(goldEdge, vec3(0.45, 0.65, 1.0), 0.25) * halo;
  alpha += halo;

  // Pure pitch-black event horizon shadow (opaque dark core punches over stars/planets behind it)
  float shadowMask = 1.0 - smoothstep(rs * 0.975, rs * 1.028, r);
  col = mix(col, vec3(0.004, 0.005, 0.009), shadowMask);
  alpha = max(alpha, shadowMask);

  // Subtle crisp depth snow curving toward the event horizon
  if (u_snow > 0.5) {
    float lens = rs * rs / max(r * r, 0.024);
    float s1 = snowLayer(uv + p * lens * 0.11, 10.0, 0.38, 1.3);
    float s2 = snowLayer(uv + p * lens * 0.06, 17.0, 0.24, 7.9);
    float s3 = snowLayer(uv, 26.0, 0.14, 13.7);
    float sVal = (s1 * 0.7 + s2 * 0.44 + s3 * 0.26) * (1.0 - shadowMask);
    col += vec3(0.92, 0.96, 1.0) * sVal;
    alpha = max(alpha, sVal * 0.95);
  }

  gl_FragColor = vec4(clamp(col, 0.0, 1.2), clamp(alpha, 0.0, 1.0));
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const s = gl.createShader(type);
  if (!s) return null;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    gl.deleteShader(s);
    return null;
  }
  return s;
}

function parseRgbTriplet(rgb: string): [number, number, number] {
  const parts = rgb.trim().split(/\s+/).map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return [1.0, 0.68, 0.42];
  }
  return [(parts[0] ?? 255) / 255, (parts[1] ?? 173) / 255, (parts[2] ?? 107) / 255];
}

// Seeded PRNG so 4K starfield & nebula look deterministic and razor sharp across resizes
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Pre-render ultra-crisp 4K static cosmic backdrop (nebula, stars, diffraction spikes, glowing Sun)
function paintStaticBackdrop(canvas: HTMLCanvasElement, w: number, h: number): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const rng = mulberry32(421987);
  const unit = Math.min(w, h);
  const bhX = w * 0.5 + 0.25 * unit;
  const bhY = h * 0.5 + 0.04 * unit;
  const sunX = w * 0.5 + 0.56 * unit;
  const sunY = h * 0.5 - 0.3 * unit;

  // Deep obsidian-indigo gradient
  const base = ctx.createRadialGradient(bhX, bhY, unit * 0.05, w * 0.48, h * 0.5, Math.max(w, h) * 0.85);
  base.addColorStop(0, '#090b14');
  base.addColorStop(0.45, '#04060d');
  base.addColorStop(1, '#010205');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  // Subtle multi-layer Milky Way dust nebulae (cool indigo, slate violet, faint amber near BH)
  const nebulae: Array<[number, number, number, string]> = [
    [w * 0.28, h * 0.36, unit * 0.62, 'rgba(34, 58, 118, 0.16)'],
    [w * 0.68, h * 0.62, unit * 0.56, 'rgba(56, 36, 98, 0.14)'],
    [w * 0.78, h * 0.22, unit * 0.42, 'rgba(130, 80, 38, 0.13)'],
    [w * 0.16, h * 0.78, unit * 0.5, 'rgba(24, 62, 92, 0.14)'],
    [bhX, bhY, unit * 0.48, 'rgba(150, 74, 30, 0.12)'],
  ];
  for (const [nx, ny, nr, color] of nebulae) {
    const g = ctx.createRadialGradient(nx, ny, 0, nx, ny, nr);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  // Subtle diagonal cosmic dust band
  ctx.save();
  ctx.translate(w * 0.5, h * 0.5);
  ctx.rotate(-0.38);
  const mw = ctx.createLinearGradient(0, -unit * 0.32, 0, unit * 0.32);
  mw.addColorStop(0, 'rgba(0,0,0,0)');
  mw.addColorStop(0.5, 'rgba(92, 118, 185, 0.08)');
  mw.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = mw;
  ctx.fillRect(-w, -unit * 0.32, w * 2, unit * 0.64);
  ctx.restore();

  // 900+ crisp pinpoint 4K starfield across spectral temperatures
  const palette = ['#ffffff', '#dce9ff', '#bfd8ff', '#fff4dc', '#ffe2b6'];
  for (let i = 0; i < 920; i += 1) {
    const sx = rng() * w;
    const sy = rng() * h;
    const tier = rng();
    const sr = tier > 0.96 ? (1.35 + rng() * 0.9) * (unit / 900) : tier > 0.75 ? (0.8 + rng() * 0.55) * (unit / 900) : (0.45 + rng() * 0.35) * (unit / 900);
    const alpha = tier > 0.96 ? 0.95 : 0.25 + rng() * 0.62;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = palette[Math.floor(rng() * palette.length)] ?? '#ffffff';
    ctx.beginPath();
    ctx.arc(sx, sy, Math.max(0.65, sr), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // 10 crisp hero stars with delicate optical cross-diffraction spikes
  for (let i = 0; i < 10; i += 1) {
    const hx = rng() * w;
    const hy = rng() * h;
    if (Math.hypot(hx - bhX, hy - bhY) < unit * 0.24) continue;
    const len = unit * (0.016 + rng() * 0.018);
    const hg = ctx.createRadialGradient(hx, hy, 0, hx, hy, len * 0.65);
    hg.addColorStop(0, 'rgba(255,255,255,0.95)');
    hg.addColorStop(0.25, 'rgba(195,222,255,0.45)');
    hg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.arc(hx, hy, len * 0.65, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(220,236,255,0.5)';
    ctx.lineWidth = Math.max(0.8, unit * 0.0012);
    ctx.beginPath();
    ctx.moveTo(hx - len, hy);
    ctx.lineTo(hx + len, hy);
    ctx.moveTo(hx, hy - len * 0.85);
    ctx.lineTo(hx, hy + len * 0.85);
    ctx.stroke();
  }

  // Crisp realistic distant Sun in upper-right open sky
  const sunR = unit * 0.056;
  const halo = ctx.createRadialGradient(sunX, sunY, sunR * 0.4, sunX, sunY, sunR * 5.2);
  halo.addColorStop(0, 'rgba(255, 226, 168, 0.48)');
  halo.addColorStop(0.25, 'rgba(255, 164, 72, 0.2)');
  halo.addColorStop(0.65, 'rgba(210, 96, 36, 0.06)');
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunR * 5.2, 0, Math.PI * 2);
  ctx.fill();

  // Horizontal anamorphic lens flare across Sun
  ctx.save();
  const flareW = sunR * 7.2;
  const flareG = ctx.createLinearGradient(sunX - flareW, sunY, sunX + flareW, sunY);
  flareG.addColorStop(0, 'rgba(255,220,160,0)');
  flareG.addColorStop(0.5, 'rgba(255,232,188,0.28)');
  flareG.addColorStop(1, 'rgba(255,220,160,0)');
  ctx.fillStyle = flareG;
  ctx.fillRect(sunX - flareW, sunY - Math.max(1.5, sunR * 0.08), flareW * 2, Math.max(3, sunR * 0.16));
  ctx.restore();

  // Solar disc with realistic limb darkening
  const disc = ctx.createRadialGradient(
    sunX - sunR * 0.16,
    sunY - sunR * 0.16,
    sunR * 0.1,
    sunX,
    sunY,
    sunR,
  );
  disc.addColorStop(0, '#fffdf4');
  disc.addColorStop(0.62, '#ffe5a8');
  disc.addColorStop(0.88, '#ff9c3e');
  disc.addColorStop(1, 'rgba(255, 118, 28, 0.15)');
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
  ctx.fill();

  // Subtle vignette keeping text legibility crisp
  const vig = ctx.createRadialGradient(w * 0.55, h * 0.5, unit * 0.28, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);
}

// Pre-render crisp offscreen bitmap sprites for planets (Gas Giant, Icy Moon, Volcanic World)
function createPlanetSprite(kind: 0 | 1 | 2, size: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  const r = size * 0.38;
  const cx = size * 0.5;
  const cy = size * 0.5;
  const rng = mulberry32(900 + kind * 77);

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();

  // Base planet sphere colors
  if (kind === 0) {
    // Banded Gas Giant
    const g = ctx.createLinearGradient(0, cy - r, 0, cy + r);
    g.addColorStop(0, '#5a6f86');
    g.addColorStop(0.28, '#d4b58f');
    g.addColorStop(0.48, '#a88260');
    g.addColorStop(0.68, '#d9c4a6');
    g.addColorStop(1, '#3b4354');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    // Crisp atmospheric storm bands
    for (let i = 0; i < 14; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,244,225,0.14)' : 'rgba(55,40,32,0.18)';
      const by = cy - r + rng() * r * 2;
      ctx.fillRect(cx - r, by, r * 2, size * (0.015 + rng() * 0.032));
    }
  } else if (kind === 1) {
    // Icy Cerulean Moon
    const g = ctx.createRadialGradient(cx + r * 0.25, cy - r * 0.25, r * 0.1, cx, cy, r);
    g.addColorStop(0, '#dff5ff');
    g.addColorStop(0.55, '#6aa6d8');
    g.addColorStop(1, '#1d3659');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 18; i += 1) {
      ctx.fillStyle = rng() > 0.45 ? 'rgba(225,248,255,0.18)' : 'rgba(18,38,70,0.22)';
      ctx.beginPath();
      ctx.ellipse(cx + (rng() - 0.5) * r * 1.4, cy + (rng() - 0.5) * r * 1.4, r * (0.1 + rng() * 0.22), r * (0.06 + rng() * 0.14), rng() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Rocky Volcanic World with glowing fissures
    const g = ctx.createRadialGradient(cx + r * 0.2, cy - r * 0.2, r * 0.08, cx, cy, r);
    g.addColorStop(0, '#6a5b58');
    g.addColorStop(0.65, '#312b2f');
    g.addColorStop(1, '#131116');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(255, 118, 48, 0.72)';
    ctx.lineWidth = Math.max(1.2, size * 0.012);
    for (let i = 0; i < 7; i += 1) {
      ctx.beginPath();
      let fx = cx + (rng() - 0.5) * r * 1.1;
      let fy = cy + (rng() - 0.5) * r * 1.1;
      ctx.moveTo(fx, fy);
      for (let s = 0; s < 3; s += 1) {
        fx += (rng() - 0.5) * r * 0.48;
        fy += (rng() - 0.5) * r * 0.48;
        ctx.lineTo(fx, fy);
      }
      ctx.stroke();
    }
  }

  // Spherical terminator shadow (sunlit from upper-right)
  const shade = ctx.createRadialGradient(cx + r * 0.42, cy - r * 0.35, r * 0.12, cx - r * 0.12, cy + r * 0.12, r * 1.18);
  shade.addColorStop(0, 'rgba(255,250,235,0.16)');
  shade.addColorStop(0.45, 'rgba(0,0,0,0)');
  shade.addColorStop(1, 'rgba(2,3,8,0.88)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, size, size);
  ctx.restore();

  // Crisp glowing atmospheric rim
  const rimCol = kind === 1 ? 'rgba(130, 212, 255, 0.55)' : kind === 2 ? 'rgba(255, 138, 72, 0.45)' : 'rgba(255, 226, 178, 0.45)';
  ctx.strokeStyle = rimCol;
  ctx.lineWidth = Math.max(1.5, size * 0.016);
  ctx.beginPath();
  ctx.arc(cx, cy, r, -Math.PI * 0.85, Math.PI * 0.15);
  ctx.stroke();

  return c;
}

type DoomedPlanet = {
  kind: 0 | 1 | 2;
  angle: number;
  startR: number;
  radius: number;
  speed: number;
  progress: number;
  spin: number;
};

type Meteor = {
  angle: number;
  rNorm: number;
  speed: number;
  size: number;
  warm: boolean;
  tailLen: number;
};

export const LyricsBlackHole = memo(function LyricsBlackHole({
  playing,
  showSnow,
  accentRgb,
}: {
  playing: boolean;
  showSnow: boolean;
  accentRgb: string;
}) {
  const gates = usePerfGates();
  const bgRef = useRef<HTMLCanvasElement | null>(null);
  const glRef = useRef<HTMLCanvasElement | null>(null);
  const fxRef = useRef<HTMLCanvasElement | null>(null);
  const playingRef = useRef(playing);
  const snowRef = useRef(showSnow);
  const accentRef = useRef<[number, number, number]>(parseRgbTriplet(accentRgb));
  playingRef.current = playing;
  snowRef.current = showSnow;
  accentRef.current = parseRgbTriplet(accentRgb);

  useEffect(() => {
    const bgCanvas = bgRef.current;
    const glCanvas = glRef.current;
    const fxCanvas = fxRef.current;
    if (!bgCanvas || !glCanvas || !fxCanvas) return;

    const gl = glCanvas.getContext('webgl', {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      powerPreference: 'default',
      preserveDrawingBuffer: false,
    });
    const fxCtx = fxCanvas.getContext('2d');
    if (!gl || !fxCtx) return;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return;
    const prog = gl.createProgram();
    if (!prog) return;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );
    const aPos = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(prog, 'u_res');
    const uTime = gl.getUniformLocation(prog, 'u_time');
    const uSnow = gl.getUniformLocation(prog, 'u_snow');
    const uAccent = gl.getUniformLocation(prog, 'u_accent');
    const uPlaying = gl.getUniformLocation(prog, 'u_playing');

    // Pre-render 3 crisp planet sprites ONCE (0% per-frame raster cost)
    const planetSprites = [
      createPlanetSprite(0, 148),
      createPlanetSprite(1, 128),
      createPlanetSprite(2, 136),
    ] as const;

    const rng = mulberry32(20261220);
    const planets: DoomedPlanet[] = [
      { kind: 1, angle: -2.18, startR: 0.72, radius: 0.068, speed: 0.022, progress: 0.34, spin: 0.0 },
      { kind: 0, angle: 0.62, startR: 0.82, radius: 0.082, speed: 0.017, progress: 0.08, spin: 0.4 },
    ];
    const meteors: Meteor[] = Array.from({ length: 16 }, (_, i) => ({
      angle: rng() * Math.PI * 2,
      rNorm: 0.24 + rng() * 0.76,
      speed: 0.14 + rng() * 0.26,
      size: 1.4 + rng() * 2.2,
      warm: i % 3 !== 0,
      tailLen: 0.18 + rng() * 0.3,
    }));

    let cssW = 1280;
    let cssH = 800;
    const resize = () => {
      const rect = bgCanvas.getBoundingClientRect();
      cssW = Math.max(320, rect.width || window.innerWidth);
      cssH = Math.max(200, rect.height || window.innerHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      // Layer 1: TRUE 4K-crisp static backdrop (up to 2560px wide, rendered ONCE!)
      const bgScale = Math.min(dpr, 2560 / cssW);
      const bw = Math.round(cssW * bgScale);
      const bh = Math.round(cssH * bgScale);
      if (bgCanvas.width !== bw || bgCanvas.height !== bh) {
        bgCanvas.width = bw;
        bgCanvas.height = bh;
        paintStaticBackdrop(bgCanvas, bw, bh);
      }

      // Layer 2: Crisp analytic WebGL black hole (up to 1600px wide, fast trig shader)
      const glScale = gates.light ? 0.55 : Math.min(dpr * 0.9, 1600 / cssW);
      const gw = Math.max(320, Math.round(cssW * glScale));
      const gh = Math.max(200, Math.round(cssH * glScale));
      if (glCanvas.width !== gw || glCanvas.height !== gh) {
        glCanvas.width = gw;
        glCanvas.height = gh;
        gl.viewport(0, 0, gw, gh);
      }

      // Layer 3: Crisp 2D debris canvas (planets + meteors via drawImage)
      const fxScale = gates.light ? 0.65 : Math.min(dpr, 1600 / cssW);
      const fw = Math.round(cssW * fxScale);
      const fh = Math.round(cssH * fxScale);
      if (fxCanvas.width !== fw || fxCanvas.height !== fh) {
        fxCanvas.width = fw;
        fxCanvas.height = fh;
      }
      fxCtx.setTransform(fxCanvas.width / cssW, 0, 0, fxCanvas.height / cssH, 0, 0);
    };
    resize();

    const drawDebris = (dt: number) => {
      const unit = Math.min(cssW, cssH);
      const bhX = cssW * 0.5 + 0.25 * unit;
      const bhY = cssH * 0.5 + 0.04 * unit;
      const rsPx = 0.205 * unit;
      const speedMult = playingRef.current ? 1.0 : 0.45;

      fxCtx.clearRect(0, 0, cssW, cssH);

      // 1. Doomed planets spiraling inward, tearing into a tidal cone right like the reference!
      for (const pl of planets) {
        pl.progress += pl.speed * dt * speedMult;
        if (pl.progress >= 1) {
          pl.progress = 0;
          pl.kind = ((pl.kind + 1) % 3) as 0 | 1 | 2;
          pl.angle = rng() * Math.PI * 2;
          pl.startR = 0.72 + rng() * 0.16;
        }
        const p = pl.progress;
        // Orbit speeds up as planet nears the event horizon (Keplerian pull)
        pl.angle += (0.09 + p * p * 0.72) * dt * speedMult;
        const rNorm = pl.startR * (1 - p * p * 0.88);
        const px = bhX + Math.cos(pl.angle) * rNorm * unit;
        const py = bhY + Math.sin(pl.angle) * rNorm * unit;
        const angToBh = Math.atan2(bhY - py, bhX - px);
        const sprite = planetSprites[pl.kind];
        const drawR = pl.radius * unit * (1 - Math.max(0, p - 0.55) * 1.45);
        const alpha = p < 0.12 ? p / 0.12 : p > 0.86 ? (1 - p) / 0.14 : 1;

        if (drawR < 2 || alpha <= 0.01) continue;

        // Tidal tearing cone stretching from planet straight into the black hole horizon!
        if (p > 0.18) {
          const pullStrength = Math.min(1, (p - 0.18) / 0.65);
          const distToBh = Math.hypot(bhX - px, bhY - py);
          if (distToBh > rsPx * 0.5) {
            const nx = (-(bhY - py) / distToBh) * drawR * 0.72;
            const ny = ((bhX - px) / distToBh) * drawR * 0.72;
            const tipX = bhX - ((bhX - px) / distToBh) * rsPx * 0.88;
            const tipY = bhY - ((bhY - py) / distToBh) * rsPx * 0.88;
            const grad = fxCtx.createLinearGradient(px, py, tipX, tipY);
            const tint = pl.kind === 1 ? '140,210,255' : pl.kind === 2 ? '255,148,88' : '255,214,168';
            grad.addColorStop(0, `rgba(${tint},0)`);
            grad.addColorStop(0.32, `rgba(${tint},${(0.28 * pullStrength * alpha).toFixed(3)})`);
            grad.addColorStop(0.95, `rgba(255,244,225,${(0.55 * pullStrength * alpha).toFixed(3)})`);
            grad.addColorStop(1, 'rgba(255,255,255,0)');
            fxCtx.beginPath();
            fxCtx.moveTo(px + nx, py + ny);
            fxCtx.lineTo(px - nx, py - ny);
            fxCtx.lineTo(tipX, tipY);
            fxCtx.closePath();
            fxCtx.fillStyle = grad;
            fxCtx.fill();
          }
        }

        // Pre-rendered crisp planet sprite with gentle spaghettification stretch near horizon
        const stretch = 1 + Math.max(0, p - 0.3) * 0.85;
        const squash = 1 - Math.max(0, p - 0.35) * 0.38;
        fxCtx.save();
        fxCtx.globalAlpha = alpha * 0.94;
        fxCtx.translate(px, py);
        fxCtx.rotate(angToBh);
        fxCtx.scale(stretch, squash);
        fxCtx.drawImage(sprite, -drawR * 1.32, -drawR * 1.32, drawR * 2.64, drawR * 2.64);
        fxCtx.restore();
      }

      // 2. Spiraling meteorites & glowing comets falling into the accretion disk
      for (const m of meteors) {
        m.rNorm -= m.speed * dt * 0.38 * speedMult;
        m.angle += (0.28 + (1 - m.rNorm) * 0.95) * dt * speedMult;
        if (m.rNorm <= 0.21) {
          m.rNorm = 0.72 + rng() * 0.32;
          m.angle = rng() * Math.PI * 2;
        }
        const rPx = m.rNorm * unit;
        const mx = bhX + Math.cos(m.angle) * rPx;
        const my = bhY + Math.sin(m.angle) * rPx;
        const prevAngle = m.angle - m.tailLen * (0.35 + (1 - m.rNorm) * 0.45);
        const prevR = (m.rNorm + 0.045) * unit;
        const tx = bhX + Math.cos(prevAngle) * prevR;
        const ty = bhY + Math.sin(prevAngle) * prevR;
        const mAlpha = m.rNorm > 0.88 ? (1.04 - m.rNorm) / 0.16 : m.rNorm < 0.26 ? (m.rNorm - 0.21) / 0.05 : 0.85;
        if (mAlpha <= 0.02) continue;

        const tg = fxCtx.createLinearGradient(mx, my, tx, ty);
        if (m.warm) {
          tg.addColorStop(0, `rgba(255,244,218,${mAlpha.toFixed(3)})`);
          tg.addColorStop(0.45, `rgba(255,168,88,${(mAlpha * 0.52).toFixed(3)})`);
          tg.addColorStop(1, 'rgba(255,120,40,0)');
        } else {
          tg.addColorStop(0, `rgba(235,248,255,${mAlpha.toFixed(3)})`);
          tg.addColorStop(0.45, `rgba(118,196,255,${(mAlpha * 0.52).toFixed(3)})`);
          tg.addColorStop(1, 'rgba(90,140,255,0)');
        }
        fxCtx.strokeStyle = tg;
        fxCtx.lineWidth = m.size;
        fxCtx.lineCap = 'round';
        fxCtx.beginPath();
        fxCtx.moveTo(mx, my);
        fxCtx.lineTo(tx, ty);
        fxCtx.stroke();

        // Crisp bright meteor head
        fxCtx.fillStyle = `rgba(255,252,244,${Math.min(1, mAlpha * 1.1).toFixed(3)})`;
        fxCtx.beginPath();
        fxCtx.arc(mx, my, m.size * 0.72, 0, Math.PI * 2);
        fxCtx.fill();
      }
    };

    const start = performance.now();
    let prevTs = start;
    const render = (now: number) => {
      const dt = Math.min(0.06, Math.max(0.008, (now - prevTs) * 0.001));
      prevTs = now;
      const t = (now - start) * 0.001;
      const [ar, ag, ab] = accentRef.current;

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(uRes, glCanvas.width, glCanvas.height);
      gl.uniform1f(uTime, t);
      gl.uniform1f(uSnow, snowRef.current ? 1.0 : 0.0);
      gl.uniform3f(uAccent, ar, ag, ab);
      gl.uniform1f(uPlaying, playingRef.current ? 1.0 : 0.0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      drawDebris(dt);
    };

    render(start);
    window.addEventListener('resize', resize, { passive: true });

    let stopRaf: (() => void) | null = null;
    if (!gates.light && !gates.reduced) {
      let lastDraw = 0;
      const minGapMs = 33; // Silky 30fps cap keeps GPU cool even at sharp 1600px resolution
      stopRaf = startVisibleRaf((ts) => {
        if (!isPageVisible() || ts - lastDraw < minGapMs) return;
        lastDraw = ts;
        render(ts);
      });
    }

    return () => {
      if (stopRaf) stopRaf();
      window.removeEventListener('resize', resize);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [gates.light, gates.reduced]);

  return (
    <div className="ly-bh" aria-hidden="true">
      <canvas ref={bgRef} className="ly-bh__layer ly-bh__bg" />
      <canvas ref={glRef} className="ly-bh__layer ly-bh__gl" />
      <canvas ref={fxRef} className="ly-bh__layer ly-bh__fx" />
    </div>
  );
});
