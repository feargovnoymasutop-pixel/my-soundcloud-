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

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

// Seamless periodic fbm on circular polar coords -> zero atan seam, organic swirling plasma!
float fbm(vec2 p) {
  float v = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 3; i++) {
    v += amp * noise(p);
    p *= 2.06;
    amp *= 0.5;
  }
  return v;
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

  // Organic seamless swirling Gargantua accretion disk & lensing arches (zero atan seam!)
  float tilt = 0.28;
  float ct = cos(tilt);
  float st = sin(tilt);
  vec2 dp = vec2(p.x * ct - p.y * st, (p.x * st + p.y * ct) * 4.4);
  float dr = length(dp);
  float diskAngle = atan(dp.y, dp.x) - t * 0.45 + dr * 3.8;
  // Circularly-mapped swirl coordinates eliminate the atan ±PI discontinuity completely!
  vec2 swirlUv = vec2(cos(diskAngle), sin(diskAngle)) * (2.2 + dr * 4.0) + vec2(dr * 5.0 - t * 0.18, 0.0);

  vec3 warmCore = vec3(1.0, 0.91, 0.76);
  vec3 plasmaEdge = mix(vec3(0.86, 0.42, 0.2), u_accent, 0.22);

  if (r < rs * 4.2) {
    // Outer soft lensing halo wisps
    vec2 wispUv = vec2(cos(ang - t * 0.25 + r * 5.0), sin(ang - t * 0.25 + r * 5.0)) * (1.8 + r * 3.0);
    float outerSwirl = fbm(wispUv);
    float outerBand = exp(-pow((r - rs * 1.56) / 0.12, 2.0)) * smoothstep(0.32, 0.85, outerSwirl);
    col += mix(vec3(0.55, 0.74, 1.0), vec3(0.95, 0.76, 0.58), 0.48) * outerBand * 0.24;
    alpha = max(alpha, outerBand * 0.28);

    // Rich organic turbulent accretion disk plasma
    float streak = fbm(swirlUv);
    float diskBand = exp(-pow((dr - 0.42) / 0.185, 2.0)) * smoothstep(rs * 0.9, rs * 1.24, r);
    float doppler = mix(0.56, 1.44, smoothstep(0.52, -0.52, dp.x));
    float frontMask = smoothstep(0.24, -0.24, dp.y);
    vec3 diskColor = mix(plasmaEdge, warmCore, smoothstep(0.28, 0.86, streak));
    float diskA = diskBand * (0.28 + 0.72 * streak) * doppler * (0.68 + 0.4 * frontMask);
    col += diskColor * diskA;
    alpha = max(alpha, clamp(diskA, 0.0, 1.0));

    // Upper & lower gravitationally-lensed arches bent seamlessly over shadow
    float archR = length(vec2(p.x * 0.96, p.y * 1.08));
    vec2 archUv = vec2(cos(ang - t * 0.32), sin(ang - t * 0.32)) * (2.6 + archR * 4.5);
    float archStreak = fbm(archUv);
    float archBand = exp(-pow((archR - 0.255) / 0.048, 2.0)) * smoothstep(0.0, 0.26, abs(p.y));
    float archA = archBand * (0.34 + 0.66 * archStreak) * 0.78;
    col += diskColor * archA;
    alpha = max(alpha, clamp(archA, 0.0, 1.0));
  }

  // Soft realistic photon ring right at the shadow edge (no harsh glowing white neon hoop)
  float photon = exp(-pow((r - rs * 1.055) / 0.012, 2.0));
  float rimSoft = exp(-pow((r - rs * 1.11) / 0.032, 2.0));
  col += mix(warmCore, u_accent, 0.18) * photon * 0.68;
  col += vec3(0.56, 0.78, 1.0) * rimSoft * 0.18;
  alpha = max(alpha, clamp(photon * 0.82 + rimSoft * 0.22, 0.0, 1.0));

  // Soft gravitational glow halo
  float haloG = exp(-r * 3.1) * 0.16;
  col += plasmaEdge * haloG;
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

    // Pre-render multi-ray volumetric comet sprites matching cinematic space photography
    const createCometSprite = (kind: 'blue' | 'fire'): HTMLCanvasElement => {
      const cw = 360;
      const ch = 140;
      const c = document.createElement('canvas');
      c.width = cw;
      c.height = ch;
      const ctx = c.getContext('2d');
      if (!ctx) return c;
      const hx = 40;
      const hy = ch * 0.5;
      const localRng = mulberry32(kind === 'blue' ? 7711 : 3349);

      ctx.globalCompositeOperation = 'lighter';

      // Outer diffuse tail cloud (fades strictly to 0 inside canvas bounds -> zero oval edge!)
      const env = ctx.createRadialGradient(hx + 20, hy, 4, hx + 86, hy, 108);
      if (kind === 'blue') {
        env.addColorStop(0, 'rgba(130, 225, 255, 0.5)');
        env.addColorStop(0.4, 'rgba(38, 128, 255, 0.18)');
        env.addColorStop(1, 'rgba(0, 40, 140, 0)');
      } else {
        env.addColorStop(0, 'rgba(255, 196, 110, 0.48)');
        env.addColorStop(0.4, 'rgba(255, 108, 48, 0.16)');
        env.addColorStop(0.75, 'rgba(92, 98, 215, 0.08)');
        env.addColorStop(1, 'rgba(20, 20, 80, 0)');
      }
      ctx.save();
      ctx.translate(hx + 68, hy);
      ctx.scale(1.55, 0.46);
      ctx.translate(-(hx + 68), -hy);
      ctx.fillStyle = env;
      ctx.fillRect(0, 0, cw, ch);
      ctx.restore();

      // Multi-ray fanning plasma streaks behind the coma
      const rays = kind === 'blue'
        ? [
            { ang: 0.0, len: 310, w: 18, a: 0.65, col: '185,244,255' },
            { ang: -0.055, len: 295, w: 13, a: 0.45, col: '78,188,255' },
            { ang: 0.06, len: 280, w: 14, a: 0.42, col: '56,162,255' },
            { ang: -0.115, len: 235, w: 18, a: 0.25, col: '32,122,255' },
            { ang: 0.12, len: 220, w: 17, a: 0.22, col: '36,118,255' },
            { ang: -0.025, len: 265, w: 7, a: 0.58, col: '235,252,255' },
            { ang: 0.03, len: 245, w: 6, a: 0.48, col: '215,248,255' },
          ]
        : [
            { ang: 0.0, len: 300, w: 16, a: 0.68, col: '255,228,168' },
            { ang: -0.048, len: 285, w: 14, a: 0.42, col: '255,142,68' },
            { ang: 0.052, len: 270, w: 15, a: 0.4, col: '255,116,58' },
            { ang: -0.1, len: 225, w: 20, a: 0.22, col: '132,118,255' },
            { ang: 0.105, len: 215, w: 19, a: 0.2, col: '108,128,255' },
            { ang: -0.02, len: 260, w: 7, a: 0.62, col: '255,246,222' },
            { ang: 0.026, len: 240, w: 6, a: 0.5, col: '255,212,148' },
          ];

      for (const ray of rays) {
        const ex = hx + Math.cos(ray.ang) * ray.len;
        const ey = hy + Math.sin(ray.ang) * ray.len;
        const nx = -Math.sin(ray.ang);
        const ny = Math.cos(ray.ang);
        const g = ctx.createLinearGradient(hx, hy, ex, ey);
        g.addColorStop(0, `rgba(${ray.col},${ray.a})`);
        g.addColorStop(0.28, `rgba(${ray.col},${(ray.a * 0.62).toFixed(3)})`);
        g.addColorStop(0.75, `rgba(${ray.col},${(ray.a * 0.16).toFixed(3)})`);
        g.addColorStop(1, `rgba(${ray.col},0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(hx + nx * ray.w * 0.35, hy + ny * ray.w * 0.35);
        ctx.lineTo(ex + nx * ray.w * 1.15, ey + ny * ray.w * 1.15);
        ctx.lineTo(ex - nx * ray.w * 1.15, ey - ny * ray.w * 1.15);
        ctx.lineTo(hx - nx * ray.w * 0.35, hy - ny * ray.w * 0.35);
        ctx.closePath();
        ctx.fill();
      }

      // Flaking glowing embers & ionized dust specks trailing in the wake
      const sparkCount = kind === 'fire' ? 22 : 16;
      for (let i = 0; i < sparkCount; i += 1) {
        const d = 18 + localRng() * 255;
        const spread = (localRng() - 0.5) * (10 + d * 0.17);
        const sx = hx + d;
        const sy = hy + spread;
        const sr = 0.8 + localRng() * (kind === 'fire' ? 2.2 : 1.5);
        const sa = (1 - d / 290) * (0.45 + localRng() * 0.5);
        ctx.fillStyle =
          kind === 'fire'
            ? i % 3 === 0
              ? `rgba(255,244,210,${sa.toFixed(3)})`
              : `rgba(255,152,72,${sa.toFixed(3)})`
            : `rgba(195,240,255,${sa.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
      }

      // Blazing layered coma halo & incandescent nucleus
      const coma = ctx.createRadialGradient(hx, hy, 1, hx, hy, 38);
      if (kind === 'blue') {
        coma.addColorStop(0, 'rgba(255,255,255,1)');
        coma.addColorStop(0.18, 'rgba(210,248,255,0.92)');
        coma.addColorStop(0.45, 'rgba(65,178,255,0.45)');
        coma.addColorStop(1, 'rgba(0,95,255,0)');
      } else {
        coma.addColorStop(0, 'rgba(255,255,250,1)');
        coma.addColorStop(0.2, 'rgba(255,232,172,0.92)');
        coma.addColorStop(0.48, 'rgba(255,124,42,0.52)');
        coma.addColorStop(1, 'rgba(255,60,10,0)');
      }
      ctx.fillStyle = coma;
      ctx.beginPath();
      ctx.arc(hx, hy, 38, 0, Math.PI * 2);
      ctx.fill();

      return c;
    };

    const cometBlue = createCometSprite('blue');
    const cometFire = createCometSprite('fire');

    const planets: [OrbitPlanet, OrbitPlanet, OrbitPlanet, OrbitPlanet] = [
      { angle: 2.38, startR: 0.56, radius: 0.095, speed: 0.014, progress: 0.2, tint: '112,196,255' }, // Earth
      { angle: -0.78, startR: 0.68, radius: 0.088, speed: 0.012, progress: 0.08, tint: '255,212,164' }, // Jupiter
      { angle: -2.42, startR: 0.72, radius: 0.056, speed: 0.019, progress: 0.44, tint: '255,148,96' }, // Mars
      { angle: 0.72, startR: 0.58, radius: 0.025, speed: 0.03, progress: 0.24, tint: '132,218,255' }, // 3D Comet/Moon
    ];
    const comets: Comet[] = Array.from({ length: 7 }, (_, i) => ({
      angle: rng() * Math.PI * 2,
      rNorm: 0.28 + rng() * 0.72,
      speed: 0.12 + rng() * 0.2,
      size: 0.34 + rng() * 0.34,
      warm: i % 2 === 0,
      tailArc: 0.3,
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
      fxCtx.globalCompositeOperation = 'lighter';

      for (let i = 0; i < planets.length; i += 1) {
        const pl = planets[i];
        if (!pl) continue;
        pl.progress += pl.speed * dt * speedMult;
        if (pl.progress >= 1) {
          pl.progress = 0;
          pl.angle = rng() * Math.PI * 2;
          pl.startR = i === 3 ? 0.58 + rng() * 0.14 : 0.64 + rng() * 0.14;
        }
        const p = pl.progress;
        pl.angle += (i === 3 ? 0.16 + p * p * 0.62 : 0.045 + p * p * 0.48) * dt * speedMult;
        const rNorm = pl.startR * (1 - p * p * 0.84);
        const uvx = bhUvX + Math.cos(pl.angle) * rNorm;
        const uvy = bhUvY + Math.sin(pl.angle) * rNorm;
        const rad = pl.radius * (1 - Math.max(0, p - 0.55) * 0.9);
        const alpha = p < 0.08 ? p / 0.08 : p > 0.84 ? (1 - p) / 0.16 : 1;
        uArr.push([uvx, uvy, rad, alpha]);

        const px = cssW * 0.5 + uvx * unit;
        const py = cssH * 0.5 - uvy * unit;

        if (i === 3) {
          // Hero 3D cratered Moon/comet with additive volumetric multi-ray blue ion tail!
          const canvasAng = Math.atan2(py - bhY, px - bhX);
          // Tail points backward opposite to its counter-clockwise inward spiral velocity
          const tailDir = canvasAng + Math.PI * 0.54;
          const sw = 270 * (rad / 0.025);
          const sh = sw * (140 / 360);
          fxCtx.save();
          fxCtx.globalAlpha = alpha * 0.92;
          fxCtx.translate(px, py);
          fxCtx.rotate(tailDir);
          fxCtx.drawImage(cometBlue, -40 * (sw / 360), -sh * 0.5, sw, sh);
          fxCtx.restore();
        } else if (p > 0.15) {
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

      // Photorealistic additive multi-ray comets & fiery meteors spiraling into the black hole
      for (const m of comets) {
        m.rNorm -= m.speed * dt * 0.3 * speedMult;
        m.angle += (0.28 + (1 - m.rNorm) * 0.92) * dt * speedMult;
        if (m.rNorm <= 0.22) {
          m.rNorm = 0.72 + rng() * 0.32;
          m.angle = rng() * Math.PI * 2;
        }
        const mAlpha =
          m.rNorm > 0.88 ? (1.04 - m.rNorm) / 0.16 : m.rNorm < 0.27 ? (m.rNorm - 0.22) / 0.05 : 0.9;
        if (mAlpha <= 0.02) continue;

        const rPx = m.rNorm * unit;
        const mx = bhX + Math.cos(m.angle) * rPx;
        const my = bhY + Math.sin(m.angle) * rPx;
        // Tail trails accurately behind clockwise inward spiral tangent vector
        const tailDir = m.angle - Math.PI * 0.56;
        const sprite = m.warm ? cometFire : cometBlue;
        const sw = 240 * m.size;
        const sh = sw * (140 / 360);

        fxCtx.save();
        fxCtx.globalAlpha = mAlpha;
        fxCtx.translate(mx, my);
        fxCtx.rotate(tailDir);
        fxCtx.drawImage(sprite, -40 * (sw / 360), -sh * 0.5, sw, sh);
        fxCtx.restore();
      }
      fxCtx.globalCompositeOperation = 'source-over';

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
