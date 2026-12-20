import { memo, useEffect, useRef } from 'react';
import { isPageVisible, startVisibleRaf } from '../core';
import { usePerfGates } from '../ui';
import earthCloudsUrl from './assets/planets/earth_clouds.jpg';
import earthUrl from './assets/planets/earth.jpg';
import jupiterUrl from './assets/planets/jupiter.jpg';
import marsUrl from './assets/planets/mars.jpg';
import moonUrl from './assets/planets/moon.jpg';
import sunUrl from './assets/planets/sun.jpg';
import './LyricsBlackHole.css';

const VERT = `
attribute vec2 a_pos;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

// True 3D WebGL ray-sphere cosmic scene using 6 real 2048x1024 NASA/SolarSystemScope textures:
// boiling 3D Sun + corona/flares, 3D Earth with rotating clouds & oceans, 3D Jupiter, 3D Mars,
// and 3D cratered Moon/asteroid comet tumbling toward the Gargantua black hole.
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
uniform sampler2D u_sun;
uniform sampler2D u_moon;
uniform vec4 u_p0; // Earth
uniform vec4 u_p1; // Jupiter
uniform vec4 u_p2; // Mars
uniform vec4 u_p3; // 3D cratered moon/comet nucleus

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

// Real 3D boiling Sun with dual-layer rotating 2K photosphere, limb darkening, flaring corona & soft anamorphic bloom
vec4 renderSun3D(vec2 uv, vec2 center, float radius, float time) {
  vec2 sp = uv - center;
  vec2 q = sp / radius;
  float d2 = dot(q, q);
  float d = sqrt(d2);
  float ang = atan(sp.y, sp.x);

  // Dynamic coronal streamers (continuous seamless periodic waves, zero atan seam)
  float coronaWave = 0.72 + 0.22 * sin(ang * 5.0 + time * 0.32) + 0.14 * cos(ang * 9.0 - time * 0.21);
  float innerCorona = exp(-max(d - 0.95, 0.0) * 6.4) * coronaWave * 0.85;
  float outerCorona = exp(-max(d - 0.85, 0.0) * 1.95) * 0.36;
  // Soft Gaussian cinematic anamorphic lens flare (zero hard rectangular stripe!)
  float flareH = exp(-pow(sp.y / (radius * 0.24), 2.0)) * exp(-pow(sp.x / (radius * 5.4), 2.0)) * 0.34;
  float flareV = exp(-pow(sp.x / (radius * 0.22), 2.0)) * exp(-pow(sp.y / (radius * 2.8), 2.0)) * 0.09;

  vec3 col = vec3(1.0, 0.56, 0.18) * innerCorona
           + vec3(0.95, 0.42, 0.12) * outerCorona
           + vec3(1.0, 0.82, 0.56) * (flareH + flareV);
  float alpha = clamp(innerCorona * 0.95 + outerCorona + flareH + flareV, 0.0, 1.0);

  if (d2 < 1.0) {
    float nz = sqrt(max(0.0, 1.0 - d2));
    vec3 N = vec3(q.x, q.y, nz);
    // Dual counter-rotating samples of real 2K SDO solar surface texture -> living boiling plasma
    float u1 = fract(atan(N.x, N.z) / TAU + 0.5 + time * 0.022);
    float v1 = clamp(0.5 - asin(clamp(N.y, -1.0, 1.0)) / PI, 0.0, 1.0);
    float u2 = fract(atan(N.x, N.z) / TAU + 0.5 - time * 0.011 + 0.37);
    float v2 = clamp(0.5 - asin(clamp(N.y, -1.0, 1.0)) / PI + sin(time * 0.12 + u1 * TAU) * 0.004, 0.0, 1.0);
    vec3 s1 = texture2D(u_sun, vec2(u1, v1)).rgb;
    vec3 s2 = texture2D(u_sun, vec2(u2, v2)).rgb;
    vec3 surface = mix(s1, s2, 0.38);

    // Physical Eddington-style solar limb darkening (fiery red-orange edge, white-hot center)
    float limb = pow(max(0.0, nz), 0.45);
    vec3 sunTint = mix(vec3(1.0, 0.36, 0.08), vec3(1.0, 0.96, 0.82), limb);
    vec3 discCol = surface * sunTint * (1.28 + 0.36 * limb);
    // Blazing bright white-gold hot core granulation highlights
    discCol += vec3(1.0, 0.92, 0.72) * pow(max(0.0, surface.r), 3.0) * 0.42;

    // Anti-aliased chromosphere edge transition
    float edge = smoothstep(1.0, 0.94, d);
    col = mix(col, discCol, edge);
    alpha = max(alpha, edge);
  }
  return vec4(col, alpha);
}

// Analytic 3D ray-sphere intersection with real equirectangular texture, axial tilt, Lambert lighting & Fresnel rim
vec4 renderPlanet3D(
  vec2 uv,
  vec4 pData,
  sampler2D tex,
  float spin,
  float tiltRad,
  vec3 atmoColor,
  int kind // 0 = generic planet, 1 = Earth (clouds + ocean spec), 2 = comet/moon (bright fiery coma edge)
) {
  if (pData.w <= 0.005 || pData.z <= 0.002) return vec4(0.0);
  vec2 q = (uv - pData.xy) / pData.z;
  float d2 = dot(q, q);
  float d = sqrt(d2);
  vec3 sunDir = normalize(vec3(0.68, 0.42, 0.60));

  float haloStr = kind == 2 ? 0.72 : 0.48;
  float haloFall = kind == 2 ? 5.2 : 9.5;
  float halo = exp(-max(d - 1.0, 0.0) * haloFall) * step(0.92, d) * haloStr;
  float sunHaloSide = kind == 2 ? 0.85 : (0.45 + 0.55 * max(0.0, dot(normalize(q + 0.0001), sunDir.xy)));
  vec3 col = atmoColor * halo * sunHaloSide;
  float alpha = halo * sunHaloSide * pData.w;

  if (d2 < 1.0) {
    float nz = sqrt(max(0.0, 1.0 - d2));
    vec3 N = vec3(q.x, q.y, nz);
    float ct = cos(tiltRad);
    float st = sin(tiltRad);
    vec3 Nt = vec3(N.x * ct - N.y * st, N.x * st + N.y * ct, N.z);

    float u = fract(atan(Nt.x, Nt.z) / TAU + 0.5 + spin);
    float v = clamp(0.5 - asin(clamp(Nt.y, -1.0, 1.0)) / PI, 0.0, 1.0);
    vec3 surf = texture2D(tex, vec2(u, v)).rgb;

    float diff = max(0.0, dot(N, sunDir));
    float light = 0.06 + 1.08 * smoothstep(-0.08, 0.95, diff);

    if (kind == 1) {
      float cu = fract(u + spin * 0.28);
      float cloud = texture2D(u_clouds, vec2(cu, v)).r;
      float isOcean = smoothstep(0.02, 0.14, surf.b - surf.r) * (1.0 - cloud);
      vec3 H = normalize(sunDir + vec3(0.0, 0.0, 1.0));
      float spec = pow(max(0.0, dot(N, H)), 36.0) * isOcean * 0.65;
      vec3 earthCol = mix(surf, vec3(0.95, 0.97, 1.0), cloud * 0.72);
      float fres = pow(1.0 - nz, 2.8) * (0.38 + 0.62 * max(0.0, diff + 0.18));
      col = earthCol * light + vec3(1.0, 0.96, 0.88) * spec + atmoColor * fres * 1.15;
    } else if (kind == 2) {
      // Cratered icy-rocky comet/moon with bright heated rim facing the black hole & sun
      float fres = pow(1.0 - nz, 2.2);
      col = surf * (0.14 + 1.2 * smoothstep(-0.15, 0.95, diff)) + atmoColor * fres * 1.05;
    } else {
      float fres = pow(1.0 - nz, 3.2) * (0.28 + 0.72 * max(0.0, diff + 0.1));
      col = surf * light + atmoColor * fres * 0.68;
    }

    float edge = smoothstep(1.0, 0.965, d);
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

  // Real 3D boiling Sun in upper-right open sky (rendered FIRST so debris & snow can pass in front)
  vec4 sun = renderSun3D(uv, vec2(0.56, 0.30), 0.068, u_time);
  col = mix(col, sun.rgb, sun.a);
  alpha = max(alpha, sun.a);

  // Real 3D planets & cratered comet nucleus behind foreground accretion disk & event horizon shadow
  vec4 pl2 = renderPlanet3D(uv, u_p2, u_mars, u_time * 0.048, 0.42, vec3(0.95, 0.52, 0.32), 0);
  col = mix(col, pl2.rgb, pl2.a);
  alpha = max(alpha, pl2.a);

  vec4 pl1 = renderPlanet3D(uv, u_p1, u_jupiter, u_time * 0.075, 0.06, vec3(0.96, 0.78, 0.56), 0);
  col = mix(col, pl1.rgb, pl1.a);
  alpha = max(alpha, pl1.a);

  vec4 pl0 = renderPlanet3D(uv, u_p0, u_earth, u_time * 0.055, 0.39, vec3(0.32, 0.68, 1.0), 1);
  col = mix(col, pl0.rgb, pl0.a);
  alpha = max(alpha, pl0.a);

  // 3D tumbling cratered Moon / comet nucleus with glowing cyan coma
  vec4 pl3 = renderPlanet3D(uv, u_p3, u_moon, u_time * 0.16, -0.55, vec3(0.58, 0.88, 1.0), 2);
  col = mix(col, pl3.rgb, pl3.a);
  alpha = max(alpha, pl3.a);

  // Outer gravitational lensing swirl wisps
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

  // Razor-sharp inner photon ring + delicate icy relativistic rim
  float photon = exp(-pow((r - rs * 1.045) / 0.0075, 2.0));
  float rimCyan = exp(-pow((r - rs * 1.09) / 0.02, 2.0));
  col += mix(hotWhite, vec3(0.86, 0.95, 1.0), 0.3) * photon * 0.84;
  col += mix(vec3(0.42, 0.74, 1.0), u_accent, 0.22) * rimCyan * 0.42;
  alpha = max(alpha, clamp(photon * 0.92 + rimCyan * 0.4, 0.0, 1.0));

  // Soft gravitational glow halo
  float haloG = exp(-r * 3.1) * 0.16;
  col += mix(goldEdge, vec3(0.45, 0.65, 1.0), 0.25) * haloG;
  alpha = max(alpha, haloG);

  // Pure pitch-black event horizon shadow (cleanly occludes falling planets & comets!)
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

  gl_FragColor = vec4(clamp(col, 0.0, 1.18), clamp(alpha, 0.0, 1.0));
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

// Pure 4K deep-space starfield & nebula backdrop (NO flat fake 2D Sun disc!)
function paintStaticBackdrop(canvas: HTMLCanvasElement, w: number, h: number): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const rng = mulberry32(421987);
  const unit = Math.min(w, h);
  const bhX = w * 0.5 + 0.25 * unit;
  const bhY = h * 0.5 + 0.04 * unit;

  const base = ctx.createRadialGradient(bhX, bhY, unit * 0.05, w * 0.48, h * 0.5, Math.max(w, h) * 0.85);
  base.addColorStop(0, '#090b14');
  base.addColorStop(0.45, '#04060d');
  base.addColorStop(1, '#010205');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  const nebulae: Array<[number, number, number, string]> = [
    [w * 0.28, h * 0.36, unit * 0.62, 'rgba(34, 58, 118, 0.16)'],
    [w * 0.68, h * 0.62, unit * 0.56, 'rgba(56, 36, 98, 0.14)'],
    [w * 0.78, h * 0.22, unit * 0.42, 'rgba(128, 72, 34, 0.11)'],
    [w * 0.16, h * 0.78, unit * 0.5, 'rgba(24, 62, 92, 0.14)'],
    [bhX, bhY, unit * 0.48, 'rgba(148, 72, 28, 0.12)'],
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
  for (let i = 0; i < 1100; i += 1) {
    const sx = rng() * w;
    const sy = rng() * h;
    const tier = rng();
    const sr =
      tier > 0.97
        ? (1.3 + rng() * 0.85) * (unit / 900)
        : tier > 0.78
          ? (0.78 + rng() * 0.5) * (unit / 900)
          : (0.42 + rng() * 0.32) * (unit / 900);
    ctx.globalAlpha = tier > 0.97 ? 0.95 : 0.22 + rng() * 0.64;
    ctx.fillStyle = palette[Math.floor(rng() * palette.length)] ?? '#ffffff';
    ctx.beginPath();
    ctx.arc(sx, sy, Math.max(0.6, sr), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Soft photographic hero stars with gentle Gaussian halos (no hard vector lines!)
  for (let i = 0; i < 14; i += 1) {
    const hx = rng() * w;
    const hy = rng() * h;
    if (Math.hypot(hx - bhX, hy - bhY) < unit * 0.24) continue;
    const rad = unit * (0.008 + rng() * 0.01);
    const hg = ctx.createRadialGradient(hx, hy, 0, hx, hy, rad);
    hg.addColorStop(0, 'rgba(255,255,255,0.98)');
    hg.addColorStop(0.22, i % 3 === 0 ? 'rgba(255,222,175,0.42)' : 'rgba(185,220,255,0.44)');
    hg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.arc(hx, hy, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  const vig = ctx.createRadialGradient(w * 0.55, h * 0.5, unit * 0.28, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);
}

type Comet = {
  angle: number;
  rNorm: number;
  speed: number;
  size: number;
  warm: boolean;
  tailArc: number;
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
    const uP3 = gl.getUniformLocation(prog, 'u_p3');

    let dirty = true;
    const markDirty = () => {
      dirty = true;
    };
    const texEarth = createPlanetTexture(gl, earthUrl, [28, 76, 148], markDirty);
    const texClouds = createPlanetTexture(gl, earthCloudsUrl, [0, 0, 0], markDirty);
    const texJupiter = createPlanetTexture(gl, jupiterUrl, [168, 134, 102], markDirty);
    const texMars = createPlanetTexture(gl, marsUrl, [148, 76, 54], markDirty);
    const texSun = createPlanetTexture(gl, sunUrl, [255, 168, 56], markDirty);
    const texMoon = createPlanetTexture(gl, moonUrl, [160, 175, 195], markDirty);

    gl.uniform1i(gl.getUniformLocation(prog, 'u_earth'), 0);
    gl.uniform1i(gl.getUniformLocation(prog, 'u_clouds'), 1);
    gl.uniform1i(gl.getUniformLocation(prog, 'u_jupiter'), 2);
    gl.uniform1i(gl.getUniformLocation(prog, 'u_mars'), 3);
    gl.uniform1i(gl.getUniformLocation(prog, 'u_sun'), 4);
    gl.uniform1i(gl.getUniformLocation(prog, 'u_moon'), 5);

    const rng = mulberry32(20261220);
    const planets: [OrbitPlanet, OrbitPlanet, OrbitPlanet, OrbitPlanet] = [
      { angle: 2.38, startR: 0.56, radius: 0.095, speed: 0.014, progress: 0.2, tint: '112,196,255' }, // Earth
      { angle: -0.78, startR: 0.68, radius: 0.088, speed: 0.012, progress: 0.08, tint: '255,212,164' }, // Jupiter
      { angle: -2.42, startR: 0.72, radius: 0.056, speed: 0.019, progress: 0.44, tint: '255,148,96' }, // Mars
      { angle: 0.92, startR: 0.56, radius: 0.026, speed: 0.032, progress: 0.24, tint: '132,218,255' }, // 3D Comet/Moon
    ];
    const comets: Comet[] = Array.from({ length: 14 }, (_, i) => ({
      angle: rng() * Math.PI * 2,
      rNorm: 0.25 + rng() * 0.74,
      speed: 0.14 + rng() * 0.24,
      size: 1.8 + rng() * 2.4,
      warm: i % 2 === 0,
      tailArc: 0.28 + rng() * 0.34,
    }));

    let cssW = 1280;
    let cssH = 800;
    const resize = () => {
      const rect = bgCanvas.getBoundingClientRect();
      cssW = Math.max(320, rect.width || window.innerWidth);
      cssH = Math.max(200, rect.height || window.innerHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      // Layer 1: TRUE 4K-crisp static cosmic backdrop (up to 2560px)
      const bgScale = Math.min(dpr, 2560 / cssW);
      const bw = Math.round(cssW * bgScale);
      const bh = Math.round(cssH * bgScale);
      if (bgCanvas.width !== bw || bgCanvas.height !== bh) {
        bgCanvas.width = bw;
        bgCanvas.height = bh;
        paintStaticBackdrop(bgCanvas, bw, bh);
      }

      // Layer 2: Crisp native WebGL (up to 2048px wide -> razor sharp 3D Sun, Earth, Jupiter, Mars, Moon & BH)
      const glScale = gates.light ? 0.65 : Math.min(dpr, 2048 / cssW);
      const gw = Math.max(320, Math.round(cssW * glScale));
      const gh = Math.max(200, Math.round(cssH * glScale));
      if (glCanvas.width !== gw || glCanvas.height !== gh) {
        glCanvas.width = gw;
        glCanvas.height = gh;
        gl.viewport(0, 0, gw, gh);
      }

      // Layer 3: Crisp curved comet ionization tails & spark trails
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

    // Helper: draw seamless continuous tapered volumetric plasma tail (zero overlapping circles/beads!)
    const drawCurvedTail = (
      bhX: number,
      bhY: number,
      unit: number,
      headAng: number,
      headR: number,
      arcSpan: number,
      drSpan: number,
      width: number,
      alpha: number,
      warm: boolean,
      isHero = false,
      dir = 1,
    ) => {
      const steps = isHero ? 20 : 10;
      const leftPts: Array<[number, number]> = [];
      const rightPts: Array<[number, number]> = [];
      let endX = bhX;
      let endY = bhY;
      const startX = bhX + Math.cos(headAng) * headR * unit;
      const startY = bhY + Math.sin(headAng) * headR * unit;

      for (let s = 0; s <= steps; s += 1) {
        const f = s / steps;
        const a = headAng - f * arcSpan * dir;
        const r = (headR + f * drSpan) * unit;
        const cx = bhX + Math.cos(a) * r;
        const cy = bhY + Math.sin(a) * r;
        // Outward normal perpendicular to spiral radius vector
        const nx = Math.cos(a);
        const ny = Math.sin(a);
        const halfW = width * 0.5 * (1 - f * 0.92);
        leftPts.push([cx + nx * halfW, cy + ny * halfW]);
        rightPts.push([cx - nx * halfW, cy - ny * halfW]);
        if (s === steps) {
          endX = cx;
          endY = cy;
        }
      }

      const grad = fxCtx.createLinearGradient(startX, startY, endX, endY);
      const a0 = Math.min(1, alpha * (isHero ? 0.62 : 0.88));
      if (warm) {
        grad.addColorStop(0, `rgba(255,246,224,${a0.toFixed(3)})`);
        grad.addColorStop(0.32, `rgba(255,174,88,${(a0 * 0.58).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(255,112,32,0)');
      } else {
        grad.addColorStop(0, `rgba(232,248,255,${a0.toFixed(3)})`);
        grad.addColorStop(0.32, `rgba(110,198,255,${(a0 * 0.52).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(72,140,255,0)');
      }

      fxCtx.beginPath();
      const first = leftPts[0];
      if (!first) return;
      fxCtx.moveTo(first[0], first[1]);
      for (let i = 1; i < leftPts.length; i += 1) {
        const pt = leftPts[i];
        if (pt) fxCtx.lineTo(pt[0], pt[1]);
      }
      for (let i = rightPts.length - 1; i >= 0; i -= 1) {
        const pt = rightPts[i];
        if (pt) fxCtx.lineTo(pt[0], pt[1]);
      }
      fxCtx.closePath();
      fxCtx.fillStyle = grad;
      fxCtx.fill();
    };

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

      for (let i = 0; i < planets.length; i += 1) {
        const pl = planets[i];
        if (!pl) continue;
        pl.progress += pl.speed * dt * speedMult;
        if (pl.progress >= 1) {
          pl.progress = 0;
          pl.angle = rng() * Math.PI * 2;
          pl.startR = i === 3 ? 0.68 + rng() * 0.14 : 0.64 + rng() * 0.14;
        }
        const p = pl.progress;
        pl.angle += (i === 3 ? 0.18 + p * p * 0.7 : 0.045 + p * p * 0.48) * dt * speedMult;
        const rNorm = pl.startR * (1 - p * p * 0.84);
        const uvx = bhUvX + Math.cos(pl.angle) * rNorm;
        const uvy = bhUvY + Math.sin(pl.angle) * rNorm;
        const rad = pl.radius * (1 - Math.max(0, p - 0.55) * 0.9);
        const alpha = p < 0.08 ? p / 0.08 : p > 0.84 ? (1 - p) / 0.16 : 1;
        uArr.push([uvx, uvy, rad, alpha]);

        const px = cssW * 0.5 + uvx * unit;
        const py = cssH * 0.5 - uvy * unit;

        if (i === 3) {
          // Hero 3D tumbling comet/moon gets a gorgeous wide curved cyan ionization tail trailing behind its orbit!
          const canvasAng = Math.atan2(py - bhY, px - bhX);
          drawCurvedTail(bhX, bhY, unit, canvasAng, rNorm, 0.56, 0.11, rad * unit * 1.45, alpha, false, true, -1);
        } else if (p > 0.15) {
          // Subtle translucent tidal tearing stream connecting planet to event horizon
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

      // Curved glowing volumetric comets with luminous coma halos & ember sparks
      for (const m of comets) {
        m.rNorm -= m.speed * dt * 0.34 * speedMult;
        m.angle += (0.28 + (1 - m.rNorm) * 0.95) * dt * speedMult;
        if (m.rNorm <= 0.21) {
          m.rNorm = 0.72 + rng() * 0.32;
          m.angle = rng() * Math.PI * 2;
        }
        const mAlpha =
          m.rNorm > 0.88 ? (1.04 - m.rNorm) / 0.16 : m.rNorm < 0.26 ? (m.rNorm - 0.21) / 0.05 : 0.88;
        if (mAlpha <= 0.02) continue;

        drawCurvedTail(bhX, bhY, unit, m.angle, m.rNorm, m.tailArc, 0.068, m.size * 1.45, mAlpha, m.warm, false);

        const rPx = m.rNorm * unit;
        const mx = bhX + Math.cos(m.angle) * rPx;
        const my = bhY + Math.sin(m.angle) * rPx;

        // Soft glowing coma halo around comet nucleus
        const comaR = m.size * 3.8;
        const cg = fxCtx.createRadialGradient(mx, my, 0, mx, my, comaR);
        cg.addColorStop(0, `rgba(255,252,244,${Math.min(1, mAlpha * 0.95).toFixed(3)})`);
        cg.addColorStop(
          0.35,
          m.warm
            ? `rgba(255,172,92,${(mAlpha * 0.45).toFixed(3)})`
            : `rgba(128,210,255,${(mAlpha * 0.45).toFixed(3)})`,
        );
        cg.addColorStop(1, 'rgba(0,0,0,0)');
        fxCtx.fillStyle = cg;
        fxCtx.beginPath();
        fxCtx.arc(mx, my, comaR, 0, Math.PI * 2);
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
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, texSun);
      gl.activeTexture(gl.TEXTURE5);
      gl.bindTexture(gl.TEXTURE_2D, texMoon);

      gl.uniform2f(uRes, glCanvas.width, glCanvas.height);
      gl.uniform1f(uTime, t);
      gl.uniform1f(uSnow, snowRef.current ? 1.0 : 0.0);
      gl.uniform3f(uAccent, ar, ag, ab);
      gl.uniform1f(uPlaying, playingRef.current ? 1.0 : 0.0);
      const p0 = uArr[0] ?? [0, 0, 0, 0];
      const p1 = uArr[1] ?? [0, 0, 0, 0];
      const p2 = uArr[2] ?? [0, 0, 0, 0];
      const p3 = uArr[3] ?? [0, 0, 0, 0];
      gl.uniform4f(uP0, p0[0], p0[1], p0[2], p0[3]);
      gl.uniform4f(uP1, p1[0], p1[1], p1[2], p1[3]);
      gl.uniform4f(uP2, p2[0], p2[1], p2[2], p2[3]);
      gl.uniform4f(uP3, p3[0], p3[1], p3[2], p3[3]);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      dirty = false;
    };

    render(start);
    window.addEventListener('resize', resize, { passive: true });

    let stopRaf: (() => void) | null = null;
    if (!gates.light && !gates.reduced) {
      let lastDraw = 0;
      const minGapMs = 33;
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
      gl.deleteTexture(texSun);
      gl.deleteTexture(texMoon);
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
