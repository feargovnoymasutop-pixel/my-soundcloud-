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

// Compact, physically-inspired Interstellar/Gargantua-style black hole + snow shader.
// Single fullscreen pass at capped DPR -> buttery smooth even on integrated/mid GPUs.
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

float fbm(vec2 p) {
  float v = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 3; i++) {
    v += amp * noise(p);
    p *= 2.04;
    amp *= 0.5;
  }
  return v;
}

float snowLayer(vec2 uv, float scale, float speed, float seed) {
  vec2 p = uv * scale;
  p.y += u_time * speed;
  p.x += sin(u_time * 0.25 + p.y * 0.4 + seed) * 0.32;
  vec2 id = floor(p);
  vec2 gv = fract(p) - 0.5;
  float n = hash(id + seed);
  if (n < 0.88) return 0.0;
  vec2 off = vec2(fract(n * 17.3) - 0.5, fract(n * 43.7) - 0.5) * 0.6;
  float d = length(gv - off);
  float r = 0.04 + 0.06 * fract(n * 91.1);
  return smoothstep(r, r * 0.15, d) * (0.45 + 0.55 * fract(n * 11.7));
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / min(u_res.x, u_res.y);

  // Subtle shift so the black hole sits dramatically behind the lyrics right-center
  vec2 bhPos = vec2(0.25, -0.04);
  vec2 p = uv - bhPos;
  float r = length(p);
  float ang = atan(p.y, p.x);

  // Deep space background with faint starfield
  vec3 col = vec3(0.014, 0.015, 0.022);
  float starCell = hash(floor((uv + 2.0) * 150.0));
  if (starCell > 0.9965) {
    float twinkle = 0.65 + 0.35 * sin(u_time * 1.4 + starCell * 900.0);
    col += vec3(0.85, 0.88, 0.95) * smoothstep(0.9965, 1.0, starCell) * twinkle * 0.55;
  }

  // Distant realistic glowing Sun in upper-right open sky (clear of player cards & tabs)
  vec2 sunPos = vec2(0.56, 0.30);
  vec2 sp = uv - sunPos;
  float sr = length(sp);
  float sunRadius = 0.056;
  float sunDisc = smoothstep(sunRadius * 1.08, sunRadius * 0.86, sr);
  // Isotropic solar granulation (no polar atan seam)
  float gran = fbm(sp * 38.0 + vec2(u_time * 0.12, -u_time * 0.09));
  float limb = sqrt(clamp(1.0 - (sr * sr) / (sunRadius * sunRadius), 0.0, 1.0));
  vec3 sunDiscCol = mix(vec3(1.0, 0.56, 0.18), vec3(1.0, 0.97, 0.88), clamp(limb * 0.9 + gran * 0.32, 0.0, 1.0));
  // Soft inner chromosphere & wide atmospheric glow
  float sunChrom = exp(-max(sr - sunRadius * 0.85, 0.0) * 26.0) * 0.55;
  float sunCorona = exp(-sr * 5.8) * 0.44;
  float sunHalo = exp(-sr * 2.4) * 0.16;
  // Delicate subtle anamorphic flare streaks
  float flareH = exp(-abs(sp.y) * 52.0) * exp(-abs(sp.x) * 4.5) * 0.18;
  float flareV = exp(-abs(sp.x) * 60.0) * exp(-abs(sp.y) * 8.0) * 0.07;
  col += sunDiscCol * sunDisc * (1.05 + 0.22 * gran);
  col += vec3(1.0, 0.78, 0.44) * sunChrom * (1.0 - sunDisc * 0.85);
  col += vec3(1.0, 0.68, 0.34) * sunCorona;
  col += vec3(0.95, 0.56, 0.26) * sunHalo;
  col += vec3(1.0, 0.9, 0.72) * (flareH + flareV);

  // Gravitational lensing distortion around the event horizon
  float rs = 0.21;
  float lens = rs * rs / max(r * r, 0.022);
  float spinSpeed = mix(0.12, 0.42, u_playing);

  // Tilted accretion disk plane
  float tilt = 0.28;
  vec2 dp = vec2(p.x * cos(tilt) - p.y * sin(tilt), (p.x * sin(tilt) + p.y * cos(tilt)) * 4.4);
  float dr = length(dp);
  float swirl = atan(dp.y, dp.x) - u_time * spinSpeed + dr * 3.8;
  float streak = fbm(vec2(dr * 9.0 - u_time * 0.18, swirl * 2.1));
  float diskBand = exp(-pow((dr - 0.42) / 0.18, 2.0)) * smoothstep(rs * 0.92, rs * 1.25, r);

  // Relativistic Doppler beaming (brighter on the approaching left edge)
  float doppler = mix(0.58, 1.42, smoothstep(0.5, -0.5, dp.x));

  // Lensed upper & lower light arches bent over the shadow
  float archR = length(vec2(p.x * 0.96, p.y * 1.08));
  float archStreak = fbm(vec2(archR * 12.0, ang * 2.6 - u_time * spinSpeed * 0.8));
  float archBand = exp(-pow((archR - 0.255) / 0.045, 2.0)) * smoothstep(0.0, 0.28, abs(p.y));

  // Photon ring right at the shadow edge
  float photon = exp(-pow((r - rs * 1.06) / 0.012, 2.0));

  // Warm realistic plasma blended subtly with user's chosen accent color
  vec3 warmCore = vec3(1.0, 0.9, 0.76);
  vec3 plasmaEdge = mix(vec3(0.86, 0.42, 0.2), u_accent, 0.28);
  vec3 diskColor = mix(plasmaEdge, warmCore, smoothstep(0.28, 0.88, streak));

  float frontMask = smoothstep(0.05, -0.06, dp.y);
  col += diskColor * diskBand * (0.28 + 0.72 * streak) * doppler * (0.68 + 0.45 * frontMask);
  col += diskColor * archBand * (0.35 + 0.65 * archStreak) * 0.72;
  col += mix(warmCore, u_accent, 0.22) * photon * 0.62;

  // Delicate outer swirling lensing wisps echoing the tidal distortion funnel
  float outerSwirl = fbm(vec2(r * 10.0 - u_time * 0.1, ang * 3.0 + r * 7.5 - u_time * spinSpeed));
  float outerRing = exp(-pow((r - rs * 1.55) / 0.095, 2.0)) * smoothstep(0.42, 0.84, outerSwirl);
  col += mix(vec3(0.52, 0.74, 1.0), vec3(0.96, 0.78, 0.62), 0.4) * outerRing * 0.26;

  // Soft gravitational glow halo
  col += plasmaEdge * exp(-r * 3.2) * 0.13;

  // Event horizon shadow (pure black center, crisp anti-aliased edge)
  float shadow = smoothstep(rs * 0.96, rs * 1.05, r);
  col *= shadow;

  // Gentle depth-layered snow falling toward the horizon
  if (u_snow > 0.5) {
    float s1 = snowLayer(uv + p * lens * 0.12, 9.0, 0.42, 1.3);
    float s2 = snowLayer(uv + p * lens * 0.08, 15.0, 0.26, 7.9);
    float s3 = snowLayer(uv, 22.0, 0.16, 13.7);
    col += vec3(0.92, 0.95, 1.0) * (s1 * 0.65 + s2 * 0.42 + s3 * 0.24) * shadow;
  }

  // Subtle vignette for crisp lyric legibility
  float vig = smoothstep(1.35, 0.32, length(uv * vec2(0.85, 1.0)));
  col *= mix(0.62, 1.0, vig);

  gl_FragColor = vec4(col, 1.0);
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
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const playingRef = useRef(playing);
  const snowRef = useRef(showSnow);
  const accentRef = useRef<[number, number, number]>(parseRgbTriplet(accentRgb));
  playingRef.current = playing;
  snowRef.current = showSnow;
  accentRef.current = parseRgbTriplet(accentRgb);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
      preserveDrawingBuffer: false,
    });
    if (!gl) return;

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

    const resize = () => {
      // Capped internal resolution (0.55x DPR, max 896x540) keeps WebView2 silky smooth
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const scale = gates.light ? 0.4 : 0.55;
      const w = Math.max(240, Math.min(896, Math.round(rect.width * dpr * scale)));
      const h = Math.max(160, Math.min(540, Math.round(rect.height * dpr * scale)));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
    };
    resize();

    const start = performance.now();
    const render = (now: number) => {
      const t = (now - start) * 0.001;
      const [ar, ag, ab] = accentRef.current;
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, t);
      gl.uniform1f(uSnow, snowRef.current ? 1.0 : 0.0);
      gl.uniform3f(uAccent, ar, ag, ab);
      gl.uniform1f(uPlaying, playingRef.current ? 1.0 : 0.0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };

    render(start);
    window.addEventListener('resize', resize, { passive: true });

    let stopRaf: (() => void) | null = null;
    if (!gates.light && !gates.reduced) {
      let lastDraw = 0;
      const minGapMs = 33; // ~30fps cap for silky playback without fan spin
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
      <canvas ref={canvasRef} className="ly-bh__canvas" />
    </div>
  );
});
