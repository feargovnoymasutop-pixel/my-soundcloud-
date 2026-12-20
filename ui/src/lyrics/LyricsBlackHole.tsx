import { memo, useEffect, useRef } from 'react';
import { isPageVisible, startVisibleRaf } from '../core';
import { usePerfGates } from '../ui';
import earthCloudsUrl from './assets/planets/earth_clouds.jpg';
import earthUrl from './assets/planets/earth.jpg';
import jupiterUrl from './assets/planets/jupiter.jpg';
import marsUrl from './assets/planets/mars.jpg';
import './LyricsBlackHole.css';

const VERT = `
attribute vec2 a_pos;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

// Crisp analytic 4K Black Hole + TRUE 3D ray-sphere Earth (with rotating clouds, oceans, Rayleigh rim),
// Jupiter, and Mars using real 2048x1024 NASA/SolarSystemScope textures (mipmapped, ZERO blur!).
const FRAG = `
precision highp float;
uniform vec2 u_res;
uniform float u_time;
uniform float u_snow;
uniform vec3 u_accent;
uniform float u_playing;
uniform sampler2D u_earth;
uniform sampler2D u_clouds;
uniform sampler2D u_jupiter;
uniform sampler2D u_mars;
uniform vec4 u_p0; // Earth: xy = center uv, z = radius, w = alpha
uniform vec4 u_p1; // Jupiter: xy = center uv, z = radius, w = alpha
uniform vec4 u_p2; // Mars: xy = center uv, z = radius, w = alpha

const float PI = 3.14159265359;
const float TAU = 6.28318530718;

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
  float r = 0.028 + 0.042 * fract(n * 91.1);
  return smoothstep(r, r * 0.12, d) * (0.4 + 0.6 * fract(n * 11.7));
}

// Analytic 3D ray-sphere intersection with real equirectangular texture, axial tilt, Lambert lighting & Fresnel rim
vec4 renderPlanet3D(
  vec2 uv,
  vec4 pData,
  sampler2D tex,
  float spin,
  float tiltRad,
  vec3 atmoColor,
  int isEarth
) {
  if (pData.w <= 0.005 || pData.z <= 0.002) return vec4(0.0);
  vec2 q = (uv - pData.xy) / pData.z;
  float d2 = dot(q, q);
  float d = sqrt(d2);
  vec3 sunDir = normalize(vec3(0.68, 0.42, 0.60));

  // Soft outer Rayleigh atmospheric glow beyond sphere silhouette
  float halo = exp(-max(d - 1.0, 0.0) * 9.5) * step(0.95, d) * 0.48;
  float sunHaloSide = 0.45 + 0.55 * max(0.0, dot(normalize(q + 0.0001), sunDir.xy));
  vec3 col = atmoColor * halo * sunHaloSide;
  float alpha = halo * sunHaloSide * pData.w;

  if (d2 < 1.0) {
    float nz = sqrt(max(0.0, 1.0 - d2));
    vec3 N = vec3(q.x, q.y, nz);

    // Apply realistic planetary axial tilt
    float ct = cos(tiltRad);
    float st = sin(tiltRad);
    vec3 Nt = vec3(N.x * ct - N.y * st, N.x * st + N.y * ct, N.z);

    // Equirectangular spherical projection (north pole up)
    float u = fract(atan(Nt.x, Nt.z) / TAU + 0.5 + spin);
    float v = clamp(0.5 - asin(clamp(Nt.y, -1.0, 1.0)) / PI, 0.0, 1.0);
    vec3 surf = texture2D(tex, vec2(u, v)).rgb;

    float diff = max(0.0, dot(N, sunDir));
    float light = 0.06 + 1.08 * smoothstep(-0.08, 0.95, diff);

    if (isEarth == 1) {
      float cu = fract(u + spin * 0.28);
      float cloud = texture2D(u_clouds, vec2(cu, v)).r;
      // Subtle specular glint over Earth's blue oceans (where red < blue and no thick clouds)
      float isOcean = smoothstep(0.02, 0.14, surf.b - surf.r) * (1.0 - cloud);
      vec3 H = normalize(sunDir + vec3(0.0, 0.0, 1.0));
      float spec = pow(max(0.0, dot(N, H)), 36.0) * isOcean * 0.65;
      vec3 earthCol = mix(surf, vec3(0.95, 0.97, 1.0), cloud * 0.72);
      float fres = pow(1.0 - nz, 2.8) * (0.38 + 0.62 * max(0.0, diff + 0.18));
      col = earthCol * light + vec3(1.0, 0.96, 0.88) * spec + atmoColor * fres * 1.15;
    } else {
      float fres = pow(1.0 - nz, 3.2) * (0.28 + 0.72 * max(0.0, diff + 0.1));
      col = surf * light + atmoColor * fres * 0.68;
    }

    // Crisp sub-pixel anti-aliased sphere edge
    float edge = smoothstep(1.0, 0.972, d);
    alpha = max(alpha, edge * pData.w);
    col = mix(atmoColor * halo * sunHaloSide, col, edge);
  }
  return vec4(col, alpha);
}

void main() {
  float minSide = min(u_res.x, u_res.y);
  vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / minSide;

  vec2 bhPos = vec2(0.25, -0.04);
  vec2 p = uv - bhPos;
  float r = length(p);
  float ang = atan(p.y, p.x);

  float rs = 0.205;
  float spin = mix(0.22, 0.72, u_playing);
  float t = u_time * spin;

  vec3 col = vec3(0.0);
  float alpha = 0.0;

  // Render crisp 3D planets behind the foreground accretion ring & event horizon shadow
  vec4 pl2 = renderPlanet3D(uv, u_p2, u_mars, u_time * 0.048, 0.42, vec3(0.95, 0.52, 0.32), 0);
  col = mix(col, pl2.rgb, pl2.a);
  alpha = max(alpha, pl2.a);

  vec4 pl1 = renderPlanet3D(uv, u_p1, u_jupiter, u_time * 0.075, 0.06, vec3(0.96, 0.78, 0.56), 0);
  col = mix(col, pl1.rgb, pl1.a);
  alpha = max(alpha, pl1.a);

  vec4 pl0 = renderPlanet3D(uv, u_p0, u_earth, u_time * 0.055, 0.39, vec3(0.32, 0.68, 1.0), 1);
  col = mix(col, pl0.rgb, pl0.a);
  alpha = max(alpha, pl0.a);

  // Subtle outer gravitational lensing swirl wisps
  float outerBand = exp(-pow((r - rs * 1.62) / 0.11, 2.0));
  float outerWave = smoothstep(0.32, 0.92, plasmaBand(r, ang, t * 0.7));
  vec3 wispCol = mix(vec3(0.36, 0.62, 1.0), vec3(0.95, 0.72, 0.56), 0.36);
  float wispA = outerBand * outerWave * 0.3;
  col += wispCol * wispA;
  alpha = max(alpha, wispA);

  // Tilted relativistic accretion disk plane
  float tilt = 0.26;
  float ct = cos(tilt);
  float st = sin(tilt);
  vec2 dp = vec2(p.x * ct - p.y * st, (p.x * st + p.y * ct) * 4.7);
  float dr = length(dp);
  float dAng = atan(dp.y, dp.x);
  float streaks = plasmaBand(dr * 0.9, dAng, t * 1.35);
  float fineRings = 0.72 + 0.28 * sin(dr * 80.0 - t * 2.2);
  float diskEnv = exp(-pow((dr - 0.43) / 0.175, 2.0)) * smoothstep(rs * 0.9, rs * 1.18, r);
  float doppler = mix(0.54, 1.5, smoothstep(0.55, -0.55, dp.x));
  float frontMask = smoothstep(0.06, -0.05, dp.y);

  vec3 hotWhite = vec3(1.0, 0.95, 0.86);
  vec3 goldEdge = mix(vec3(0.94, 0.44, 0.16), u_accent, 0.24);
  vec3 diskCol = mix(goldEdge, hotWhite, smoothstep(0.3, 0.9, streaks * fineRings));
  float diskA = diskEnv * (0.26 + 0.74 * streaks) * fineRings * doppler * (0.7 + 0.44 * frontMask);
  col += diskCol * diskA;
  alpha = max(alpha, clamp(diskA, 0.0, 1.0));

  // Upper & lower gravitationally-lensed Einstein arches
  float archR = length(vec2(p.x * 0.97, p.y * 1.07));
  float archWave = plasmaBand(archR * 1.2, ang, -t * 0.9);
  float archEnv = exp(-pow((archR - 0.252) / 0.04, 2.0)) * smoothstep(0.0, 0.22, abs(p.y));
  float archA = archEnv * (0.38 + 0.62 * archWave) * 0.8;
  col += diskCol * archA;
  alpha = max(alpha, clamp(archA, 0.0, 1.0));

  // Crisp inner photon ring + delicate icy relativistic rim
  float photon = exp(-pow((r - rs * 1.045) / 0.0075, 2.0));
  float rimCyan = exp(-pow((r - rs * 1.09) / 0.02, 2.0));
  col += mix(hotWhite, vec3(0.86, 0.95, 1.0), 0.3) * photon * 0.84;
  col += mix(vec3(0.42, 0.74, 1.0), u_accent, 0.22) * rimCyan * 0.42;
  alpha = max(alpha, clamp(photon * 0.92 + rimCyan * 0.4, 0.0, 1.0));

  // Soft gravitational glow halo
  float haloG = exp(-r * 3.1) * 0.16;
  col += mix(goldEdge, vec3(0.45, 0.65, 1.0), 0.25) * haloG;
  alpha = max(alpha, haloG);

  // Pure pitch-black event horizon shadow (cleanly occludes falling planets!)
  float shadowMask = 1.0 - smoothstep(rs * 0.975, rs * 1.028, r);
  col = mix(col, vec3(0.004, 0.005, 0.009), shadowMask);
  alpha = max(alpha, shadowMask);

  // Depth-layered snow curving subtly into the gravitational lens
  if (u_snow > 0.5) {
    float lens = rs * rs / max(r * r, 0.024);
    float s1 = snowLayer(uv + p * lens * 0.11, 10.0, 0.38, 1.3);
    float s2 = snowLayer(uv + p * lens * 0.06, 17.0, 0.24, 7.9);
    float s3 = snowLayer(uv, 26.0, 0.14, 13.7);
    float sVal = (s1 * 0.68 + s2 * 0.42 + s3 * 0.24) * (1.0 - shadowMask);
    col += vec3(0.92, 0.96, 1.0) * sVal;
    alpha = max(alpha, sVal * 0.94);
  }

  gl_FragColor = vec4(clamp(col, 0.0, 1.15), clamp(alpha, 0.0, 1.0));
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

function createPlanetTexture(
  gl: WebGLRenderingContext,
  url: string,
  placeholder: [number, number, number],
  onLoad?: () => void,
): WebGLTexture | null {
  const tex = gl.createTexture();
  if (!tex) return null;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    1,
    1,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    new Uint8Array([placeholder[0], placeholder[1], placeholder[2], 255]),
  );
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    // All 4 textures are exact power-of-two (2048x1024) -> crisp hardware trilinear mipmaps!
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    onLoad?.();
  };
  img.src = url;
  return tex;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Pre-render ultra-crisp 4K static cosmic backdrop (nebula, pinpoint stars, diffraction spikes, glowing Sun)
function paintStaticBackdrop(canvas: HTMLCanvasElement, w: number, h: number): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const rng = mulberry32(421987);
  const unit = Math.min(w, h);
  const bhX = w * 0.5 + 0.25 * unit;
  const bhY = h * 0.5 + 0.04 * unit;
  const sunX = w * 0.5 + 0.56 * unit;
  const sunY = h * 0.5 - 0.3 * unit;

  const base = ctx.createRadialGradient(bhX, bhY, unit * 0.05, w * 0.48, h * 0.5, Math.max(w, h) * 0.85);
  base.addColorStop(0, '#090b14');
  base.addColorStop(0.45, '#04060d');
  base.addColorStop(1, '#010205');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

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

  const palette = ['#ffffff', '#dce9ff', '#bfd8ff', '#fff4dc', '#ffe2b6'];
  for (let i = 0; i < 980; i += 1) {
    const sx = rng() * w;
    const sy = rng() * h;
    const tier = rng();
    const sr = tier > 0.96 ? (1.35 + rng() * 0.9) * (unit / 900) : tier > 0.75 ? (0.8 + rng() * 0.55) * (unit / 900) : (0.45 + rng() * 0.35) * (unit / 900);
    ctx.globalAlpha = tier > 0.96 ? 0.95 : 0.25 + rng() * 0.62;
    ctx.fillStyle = palette[Math.floor(rng() * palette.length)] ?? '#ffffff';
    ctx.beginPath();
    ctx.arc(sx, sy, Math.max(0.65, sr), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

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

  const flareW = sunR * 7.2;
  const flareG = ctx.createLinearGradient(sunX - flareW, sunY, sunX + flareW, sunY);
  flareG.addColorStop(0, 'rgba(255,220,160,0)');
  flareG.addColorStop(0.5, 'rgba(255,232,188,0.28)');
  flareG.addColorStop(1, 'rgba(255,220,160,0)');
  ctx.fillStyle = flareG;
  ctx.fillRect(sunX - flareW, sunY - Math.max(1.5, sunR * 0.08), flareW * 2, Math.max(3, sunR * 0.16));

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

  const vig = ctx.createRadialGradient(w * 0.55, h * 0.5, unit * 0.28, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);
}

type Meteor = {
  angle: number;
  rNorm: number;
  speed: number;
  size: number;
  warm: boolean;
  tailLen: number;
};

type OrbitPlanet = {
  angle: number;
  startR: number;
  radius: number;
  speed: number;
  progress: number;
  tint: string;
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
    const uP0 = gl.getUniformLocation(prog, 'u_p0');
    const uP1 = gl.getUniformLocation(prog, 'u_p1');
    const uP2 = gl.getUniformLocation(prog, 'u_p2');

    // Bind real 2048x1024 NASA/SolarSystemScope textures (trilinear mipmaps for true 4K sharpness)
    let dirty = true;
    const markDirty = () => {
      dirty = true;
    };
    const texEarth = createPlanetTexture(gl, earthUrl, [28, 76, 148], markDirty);
    const texClouds = createPlanetTexture(gl, earthCloudsUrl, [0, 0, 0], markDirty);
    const texJupiter = createPlanetTexture(gl, jupiterUrl, [168, 134, 102], markDirty);
    const texMars = createPlanetTexture(gl, marsUrl, [148, 76, 54], markDirty);

    gl.uniform1i(gl.getUniformLocation(prog, 'u_earth'), 0);
    gl.uniform1i(gl.getUniformLocation(prog, 'u_clouds'), 1);
    gl.uniform1i(gl.getUniformLocation(prog, 'u_jupiter'), 2);
    gl.uniform1i(gl.getUniformLocation(prog, 'u_mars'), 3);

    const rng = mulberry32(20261220);
    // Earth starts prominently visible in upper-left space spiraling gently toward the black hole!
    const planets: [OrbitPlanet, OrbitPlanet, OrbitPlanet] = [
      { angle: 2.38, startR: 0.56, radius: 0.095, speed: 0.014, progress: 0.2, tint: '112,196,255' }, // Earth
      { angle: -0.78, startR: 0.68, radius: 0.088, speed: 0.012, progress: 0.08, tint: '255,212,164' }, // Jupiter
      { angle: -2.42, startR: 0.72, radius: 0.056, speed: 0.019, progress: 0.44, tint: '255,148,96' }, // Mars
    ];
    const meteors: Meteor[] = Array.from({ length: 16 }, (_, i) => ({
      angle: rng() * Math.PI * 2,
      rNorm: 0.24 + rng() * 0.76,
      speed: 0.14 + rng() * 0.26,
      size: 1.4 + rng() * 2.1,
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

      // Layer 1: TRUE 4K-crisp static backdrop (up to 2560px wide, rendered ONCE)
      const bgScale = Math.min(dpr, 2560 / cssW);
      const bw = Math.round(cssW * bgScale);
      const bh = Math.round(cssH * bgScale);
      if (bgCanvas.width !== bw || bgCanvas.height !== bh) {
        bgCanvas.width = bw;
        bgCanvas.height = bh;
        paintStaticBackdrop(bgCanvas, bw, bh);
      }

      // Layer 2: Crisp native WebGL (up to 1920px wide -> razor sharp 3D planets & photon ring)
      const glScale = gates.light ? 0.65 : Math.min(dpr, 1920 / cssW);
      const gw = Math.max(320, Math.round(cssW * glScale));
      const gh = Math.max(200, Math.round(cssH * glScale));
      if (glCanvas.width !== gw || glCanvas.height !== gh) {
        glCanvas.width = gw;
        glCanvas.height = gh;
        gl.viewport(0, 0, gw, gh);
      }

      // Layer 3: Crisp 2D debris tails & meteorites
      const fxScale = gates.light ? 0.65 : Math.min(dpr, 1600 / cssW);
      const fw = Math.round(cssW * fxScale);
      const fh = Math.round(cssH * fxScale);
      if (fxCanvas.width !== fw || fxCanvas.height !== fh) {
        fxCanvas.width = fw;
        fxCanvas.height = fh;
      }
      fxCtx.setTransform(fxCanvas.width / cssW, 0, 0, fxCanvas.height / cssH, 0, 0);
      dirty = true;
    };
    resize();

    const start = performance.now();
    let prevTs = start;

    const render = (now: number) => {
      const dt = Math.min(0.06, Math.max(0.008, (now - prevTs) * 0.001));
      prevTs = now;
      const t = (now - start) * 0.001;
      const [ar, ag, ab] = accentRef.current;
      const speedMult = playingRef.current ? 1.0 : 0.45;
      const unit = Math.min(cssW, cssH);
      const bhUvX = 0.25;
      const bhUvY = -0.04;
      const bhX = cssW * 0.5 + 0.25 * unit;
      const bhY = cssH * 0.5 + 0.04 * unit;
      const rsPx = 0.205 * unit;

      const uArr: Array<[number, number, number, number]> = [];
      fxCtx.clearRect(0, 0, cssW, cssH);

      for (const pl of planets) {
        pl.progress += pl.speed * dt * speedMult;
        if (pl.progress >= 1) {
          pl.progress = 0;
          pl.angle = rng() * Math.PI * 2;
          pl.startR = 0.64 + rng() * 0.14;
        }
        const p = pl.progress;
        pl.angle += (0.045 + p * p * 0.48) * dt * speedMult;
        const rNorm = pl.startR * (1 - p * p * 0.84);
        const uvx = bhUvX + Math.cos(pl.angle) * rNorm;
        const uvy = bhUvY + Math.sin(pl.angle) * rNorm;
        const rad = pl.radius * (1 - Math.max(0, p - 0.55) * 0.9);
        const alpha = p < 0.08 ? p / 0.08 : p > 0.84 ? (1 - p) / 0.16 : 1;
        uArr.push([uvx, uvy, rad, alpha]);

        // Subtle translucent tidal tearing stream connecting planet to event horizon
        if (p > 0.15) {
          const px = cssW * 0.5 + uvx * unit;
          const py = cssH * 0.5 - uvy * unit; // GLSL Y-up -> Canvas Y-down
          const distToBh = Math.hypot(bhX - px, bhY - py);
          const pr = rad * unit;
          if (distToBh > rsPx * 0.95) {
            const nx = (-(bhY - py) / distToBh) * pr * 0.68;
            const ny = ((bhX - px) / distToBh) * pr * 0.68;
            const tipX = bhX - ((bhX - px) / distToBh) * rsPx * 0.96;
            const tipY = bhY - ((bhY - py) / distToBh) * rsPx * 0.96;
            const pull = Math.min(1, (p - 0.15) / 0.65) * alpha;
            const grad = fxCtx.createLinearGradient(px, py, tipX, tipY);
            grad.addColorStop(0, `rgba(${pl.tint},0)`);
            grad.addColorStop(0.35, `rgba(${pl.tint},${(0.24 * pull).toFixed(3)})`);
            grad.addColorStop(0.95, `rgba(255,244,225,${(0.45 * pull).toFixed(3)})`);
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
      }

      // Spiraling meteorites & comets falling into the accretion disk
      for (const m of meteors) {
        m.rNorm -= m.speed * dt * 0.36 * speedMult;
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

        fxCtx.fillStyle = `rgba(255,252,244,${Math.min(1, mAlpha * 1.1).toFixed(3)})`;
        fxCtx.beginPath();
        fxCtx.arc(mx, my, m.size * 0.72, 0, Math.PI * 2);
        fxCtx.fill();
      }

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texEarth);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, texClouds);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, texJupiter);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, texMars);

      gl.uniform2f(uRes, glCanvas.width, glCanvas.height);
      gl.uniform1f(uTime, t);
      gl.uniform1f(uSnow, snowRef.current ? 1.0 : 0.0);
      gl.uniform3f(uAccent, ar, ag, ab);
      gl.uniform1f(uPlaying, playingRef.current ? 1.0 : 0.0);
      const p0 = uArr[0] ?? [0, 0, 0, 0];
      const p1 = uArr[1] ?? [0, 0, 0, 0];
      const p2 = uArr[2] ?? [0, 0, 0, 0];
      gl.uniform4f(uP0, p0[0], p0[1], p0[2], p0[3]);
      gl.uniform4f(uP1, p1[0], p1[1], p1[2], p1[3]);
      gl.uniform4f(uP2, p2[0], p2[1], p2[2], p2[3]);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      dirty = false;
    };

    render(start);
    window.addEventListener('resize', resize, { passive: true });

    let stopRaf: (() => void) | null = null;
    if (!gates.light && !gates.reduced) {
      let lastDraw = 0;
      const minGapMs = 33; // Crisp 30fps cap for silky playback even at 1920px WebGL resolution
      stopRaf = startVisibleRaf((ts) => {
        if (!isPageVisible()) return;
        if (!dirty && ts - lastDraw < minGapMs) return;
        lastDraw = ts;
        render(ts);
      });
    }

    return () => {
      if (stopRaf) stopRaf();
      window.removeEventListener('resize', resize);
      gl.deleteTexture(texEarth);
      gl.deleteTexture(texClouds);
      gl.deleteTexture(texJupiter);
      gl.deleteTexture(texMars);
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
