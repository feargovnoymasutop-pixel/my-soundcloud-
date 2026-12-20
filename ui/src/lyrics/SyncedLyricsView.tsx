import { memo, useCallback, useEffect, useMemo, useRef } from 'react';
import { isPageVisible, startVisibleRaf, useSlice, watchSlice } from '../core';
import type { LyricLine, LyricsActive, PlayerClock } from '../core/gen/rpc';
import * as store from '../core/store';
import { extrapolatePosition, subscribeVideoOpaque, usePerfGates, videoOpaqueIn } from '../ui';
import { buildEmphasisSet } from './emphasis';
import { clamp01, lineProgress } from './marks';
import { parseCustomWords, useStudioPrefs } from './studioPrefs';
import { SyncedLineRow } from './SyncedLyricsLine';
import './LyricsFade.css';
import './SyncedLyricsView.css';

export { PlainLyricsView } from './SyncedLyricsLine';

const SOFT_LEAD = 0.6;
const SOFT_TAIL = 1.4;
const FRAME_BUDGET_MS = 33;

function isOffScreen(): boolean {
  return !isPageVisible() || videoOpaqueIn() === 'player-view';
}

export const SyncedLyricsView = memo(function SyncedLyricsView({
  urn,
  lines,
  onSeek,
  variant = 'panel',
}: {
  urn: string;
  lines: ReadonlyArray<LyricLine>;
  onSeek: (seconds: number) => void;
  variant?: 'panel' | 'compact';
}) {
  const gates = usePerfGates();
  const studio = useStudioPrefs();
  const highlight = useSlice('settings.core', (s) => s?.lyricsHighlight ?? 'word');
  const trackTitle = useSlice('ui.player_track', (t) => (t?.urn === urn ? t.title : ''));
  const perChar = !gates.light && !gates.reduced && highlight === 'word';
  const customList = useMemo(() => parseCustomWords(studio.customWords), [studio.customWords]);
  const emphasisSet = useMemo(
    () =>
      variant === 'panel' && studio.emphasisHighlight
        ? buildEmphasisSet(lines, trackTitle, customList)
        : undefined,
    [variant, studio.emphasisHighlight, lines, trackTitle, customList],
  );

  const containerRef = useRef<HTMLDivElement | null>(null);
  const linesRef = useRef(lines);
  linesRef.current = lines;
  const activeRef = useRef(-1);
  const wordRef = useRef<number | null>(null);
  const progressRef = useRef(0);
  const manualScrollRef = useRef(false);
  const lastScrollTsRef = useRef(0);
  const lineElsRef = useRef<HTMLElement[]>([]);
  const charElsRef = useRef<HTMLElement[][]>([]);
  const pauseBarsRef = useRef<Array<HTMLElement | null>>([]);
  const suckCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const onPick = useCallback(
    (time: number) => {
      manualScrollRef.current = false;
      onSeek(time);
    },
    [onSeek],
  );

  useEffect(() => {
    void lines;
    const container = containerRef.current;
    if (!container) return;

    lineElsRef.current = Array.from(container.querySelectorAll<HTMLElement>('.lyric-line'));
    charElsRef.current = lineElsRef.current.map((el) =>
      Array.from(el.querySelectorAll<HTMLElement>('[data-char-index]')),
    );
    pauseBarsRef.current = lineElsRef.current.map((el) =>
      el.querySelector<HTMLElement>('.lyric-pause-bar'),
    );
    for (const bar of pauseBarsRef.current) bar?.style.removeProperty('width');
    activeRef.current = -1;
    wordRef.current = null;
    progressRef.current = 0;
    manualScrollRef.current = false;

    const markManual = () => {
      manualScrollRef.current = true;
    };
    container.addEventListener('wheel', markManual, { passive: true });
    container.addEventListener('touchstart', markManual, { passive: true });
    container.addEventListener('pointerdown', markManual);

    const writeProgress = (i: number, p: number) => {
      const el = lineElsRef.current[i];
      if (!el) return;
      const value = clamp01(p);
      if (perChar) {
        el.style.setProperty('--lyric-progress', `${(value * 100).toFixed(2)}%`);
        el.style.setProperty('--lyric-progress-value', value.toFixed(4));
        const chars = charElsRef.current[i];
        if (chars && chars.length > 0) {
          const total = chars.length;
          const head = value * total;
          for (let c = 0; c < total; c += 1) {
            const local = clamp01((head - c + SOFT_LEAD) / SOFT_TAIL);
            const eased = local * local * (3 - 2 * local);
            chars[c]?.style.setProperty('--char-progress', eased.toFixed(4));
          }
        }
      }
      const line = linesRef.current[i];
      const bar = pauseBarsRef.current[i];
      if (bar && line?.pause) {
        bar.style.width = `${(value * 100).toFixed(2)}%`;
      }
    };

    const setLineState = (i: number, state: string) => {
      const el = lineElsRef.current[i];
      if (!el || el.dataset.state === state) return;
      el.dataset.state = state;
      const line = linesRef.current[i];
      const bar = pauseBarsRef.current[i];
      if (state === 'past' || state === 'past-near') {
        writeProgress(i, 1);
        if (bar && line?.pause) bar.dataset.state = 'past';
      } else if (state === 'next' || state === 'next-near') {
        writeProgress(i, 0);
        if (bar && line?.pause) bar.dataset.state = '';
      } else if (state === 'active') {
        if (bar && line?.pause) bar.dataset.state = 'active';
      }
    };

    const sampleProgress = (snap: boolean) => {
      const idx = activeRef.current;
      if (idx < 0 || idx >= linesRef.current.length) return;
      const cur = linesRef.current[idx];
      if (!cur || (!perChar && !cur.pause)) return;
      const clock = store.get('player.clock') as PlayerClock | undefined;
      const pos = extrapolatePosition(clock, 0);
      const target = lineProgress(cur.marks, pos);
      const prev = progressRef.current;
      const diff = target - prev;
      let next: number;
      if (snap) {
        next = target;
      } else if (cur.words) {
        next =
          diff < 0 && diff > -0.05
            ? prev
            : diff < 0
              ? target
              : prev + diff * (diff > 0.18 ? 0.7 : 0.45);
      } else {
        next = diff < 0 ? target : prev + diff * (diff > 0.18 || target > 0.92 ? 0.7 : 0.32);
      }
      progressRef.current = next;
      writeProgress(idx, next);
    };

    type CachedGlyph = {
      canvas: HTMLCanvasElement;
      w: number;
      h: number;
    };
    type SuckParticle = {
      sprite: CachedGlyph;
      warmSprite: CachedGlyph;
      cx: number;
      cy: number;
      dx: number;
      dy: number;
      sx: number;
      sy: number;
      angRad: number;
      delayMs: number;
      durMs: number;
    };
    type SuckGroup = {
      startTs: number;
      maxEndMs: number;
      bhX: number;
      bhY: number;
      anchorX: number;
      anchorY: number;
      coneH: number;
      particles: SuckParticle[];
    };

    // Pre-rendered glyph bitmap cache eliminates DirectWrite per-frame vector re-rasterization lag!
    const glyphCache = new Map<string, CachedGlyph>();
    const measureCtx = document.createElement('canvas').getContext('2d');
    const getGlyphSprite = (text: string, font: string, color: string): CachedGlyph => {
      const key = `${font}|${color}|${text}`;
      const hit = glyphCache.get(key);
      if (hit) return hit;
      if (glyphCache.size > 220) glyphCache.clear();
      const c = document.createElement('canvas');
      const pad = 6;
      let textW = 28;
      let textH = 38;
      if (measureCtx) {
        measureCtx.font = font;
        const m = measureCtx.measureText(text);
        textW = Math.max(8, Math.ceil(m.width));
        const pxMatch = /([\d.]+)px/.exec(font);
        textH = Math.max(16, Math.ceil((pxMatch ? Number(pxMatch[1]) : 30) * 1.25));
      }
      c.width = textW + pad * 2;
      c.height = textH + pad * 2;
      const gctx = c.getContext('2d');
      if (gctx) {
        gctx.font = font;
        gctx.textAlign = 'center';
        gctx.textBaseline = 'middle';
        gctx.fillStyle = color;
        gctx.fillText(text, c.width * 0.5, c.height * 0.5);
      }
      const entry: CachedGlyph = { canvas: c, w: c.width, h: c.height };
      glyphCache.set(key, entry);
      return entry;
    };

    const suckGroups: SuckGroup[] = [];
    let stopSuckRaf: (() => void) | null = null;
    let cachedFont = '';
    let cachedAccent = '#ff6b60';
    let lastMeasureW = 0;

    const drawSuckFrame = (now: number) => {
      const canvas = suckCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5, 1600 / Math.max(1, vw));
      const tw = Math.max(1, Math.round(vw * dpr));
      const th = Math.max(1, Math.round(vh * dpr));
      if (canvas.width !== tw || canvas.height !== th) {
        canvas.width = tw;
        canvas.height = th;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, vw, vh);

      for (let g = suckGroups.length - 1; g >= 0; g -= 1) {
        const grp = suckGroups[g];
        if (!grp) continue;
        const elapsed = now - grp.startTs;
        if (elapsed >= grp.maxEndMs) {
          suckGroups.splice(g, 1);
          continue;
        }

        // Soft pinched teardrop tidal cone connecting the detached line to the BH center
        const ct = Math.min(1, elapsed / 1120);
        if (ct < 1) {
          const coneAlpha = ct < 0.2 ? ct / 0.2 : Math.pow(1 - (ct - 0.2) / 0.8, 1.35);
          const cdx = grp.bhX - grp.anchorX;
          const cdy = grp.bhY - grp.anchorY;
          const clen = Math.hypot(cdx, cdy);
          if (clen > 40) {
            const nx = (-cdy / clen) * (grp.coneH * (0.52 - 0.34 * ct));
            const ny = (cdx / clen) * (grp.coneH * (0.52 - 0.34 * ct));
            const grad = ctx.createLinearGradient(grp.anchorX, grp.anchorY, grp.bhX, grp.bhY);
            grad.addColorStop(0, 'rgba(255,255,255,0)');
            grad.addColorStop(0.28, `rgba(165,214,255,${(0.24 * coneAlpha).toFixed(3)})`);
            grad.addColorStop(0.75, `rgba(255,214,166,${(0.34 * coneAlpha).toFixed(3)})`);
            grad.addColorStop(0.96, `rgba(255,248,232,${(0.48 * coneAlpha).toFixed(3)})`);
            grad.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.beginPath();
            ctx.moveTo(grp.anchorX + nx, grp.anchorY + ny);
            ctx.lineTo(grp.anchorX - nx, grp.anchorY - ny);
            ctx.lineTo(grp.bhX, grp.bhY);
            ctx.closePath();
            ctx.fillStyle = grad;
            ctx.fill();
          }
        }

        // Pure hardware-accelerated bitmap blits (no fillText, no save/restore!)
        for (let i = 0; i < grp.particles.length; i += 1) {
          const p = grp.particles[i];
          if (!p) continue;
          const raw = (elapsed - p.delayMs) / p.durMs;
          if (raw <= 0 || raw >= 1) continue;

          const k = raw * raw * (1.28 - 0.28 * raw);
          const arc = Math.sin(raw * Math.PI) * (1 - raw * 0.5);
          const x = p.cx + p.dx * k + p.sx * arc;
          const y = p.cy + p.dy * k + p.sy * arc;

          let sx: number;
          let sy: number;
          let alpha: number;
          if (raw < 0.72) {
            const u = raw / 0.72;
            sx = 1 + u * 1.6;
            sy = 1 - u * 0.74;
            alpha = 0.96 - u * 0.22;
          } else {
            const u = (raw - 0.72) / 0.28;
            sx = 2.6 * (1 - u * 0.95);
            sy = 0.26 * (1 - u * 0.9);
            alpha = 0.74 * (1 - u);
          }

          const angle = p.angRad * Math.min(1, raw * 1.55);
          const cos = Math.cos(angle);
          const sin = Math.sin(angle);
          ctx.setTransform(
            cos * sx * dpr,
            sin * sx * dpr,
            -sin * sy * dpr,
            cos * sy * dpr,
            x * dpr,
            y * dpr,
          );
          ctx.globalAlpha = alpha;
          const sp = raw > 0.44 ? p.warmSprite : p.sprite;
          ctx.drawImage(sp.canvas, -sp.w * 0.5, -sp.h * 0.5, sp.w, sp.h);
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.globalAlpha = 1;
      }

      if (suckGroups.length === 0 && stopSuckRaf) {
        ctx.clearRect(0, 0, vw, vh);
        stopSuckRaf();
        stopSuckRaf = null;
      }
    };

    const ensureSuckRaf = () => {
      if (stopSuckRaf || isOffScreen()) return;
      stopSuckRaf = startVisibleRaf(drawSuckFrame);
    };

    const applyActive = (active: LyricsActive | undefined) => {
      const lineEls = lineElsRef.current;
      if (lineEls.length === 0) return;
      const idx = active?.track === urn && active.line != null ? active.line : -1;
      const nextWord = active?.track === urn ? (active.word ?? null) : null;
      const lineChanged = idx !== activeRef.current;
      const wordChanged = nextWord !== wordRef.current;
      wordRef.current = nextWord;

      if (lineChanged) {
        const prev = activeRef.current;
        // Single-canvas GPU tidal funnel (zero DOM node churn, zero text-shadow raster lag)
        if (
          variant === 'panel' &&
          !gates.light &&
          !gates.reduced &&
          prev >= 0 &&
          prev !== idx &&
          container.closest('[data-blackhole="true"]') &&
          suckCanvasRef.current
        ) {
          const prevEl = lineEls[prev];
          const prevLine = linesRef.current[prev];
          if (prevEl && prevLine && !prevLine.pause && prevLine.text.trim()) {
            const vw = window.innerWidth;
            const vh = window.innerHeight;
            const unit = Math.min(vw, vh);
            const bhX = vw * 0.5 + 0.25 * unit;
            const bhY = vh * 0.5 + 0.04 * unit;

            const lineRect = prevEl.getBoundingClientRect();
            const rawChars = Array.from(prevEl.querySelectorAll<HTMLElement>('.lyric-char'));
            const sources =
              rawChars.length > 0 && rawChars.length <= 48
                ? rawChars
                : Array.from(prevEl.querySelectorAll<HTMLElement>('.lyric-word'));

            if (!cachedFont || Math.abs(vw - lastMeasureW) > 12) {
              const cs = window.getComputedStyle(prevEl);
              cachedFont = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
              const panelEl = container.closest<HTMLElement>('.ly-panel');
              cachedAccent =
                (panelEl && window.getComputedStyle(panelEl).getPropertyValue('--ly-accent-color').trim()) ||
                '#ff6b60';
              lastMeasureW = vw;
            }
            const font = cachedFont;
            const accent = cachedAccent;

            type RawPiece = { text: string; cx: number; cy: number; dist: number; isKey: boolean };
            const rawPieces: RawPiece[] = [];

            if (sources.length > 0) {
              for (const node of sources) {
                const text = node.textContent ?? '';
                if (!text.trim()) continue;
                const r = node.getBoundingClientRect();
                if (r.width === 0 || r.height === 0) continue;
                const cx = r.left + r.width * 0.5;
                const cy = r.top + r.height * 0.5;
                rawPieces.push({
                  text,
                  cx,
                  cy,
                  dist: Math.hypot(bhX - cx, bhY - cy),
                  isKey: node.classList.contains('is-key') || Boolean(node.closest('.is-key')),
                });
              }
            } else {
              const words = prevLine.text.trim().split(/\s+/).slice(0, 12);
              const w = Math.max(120, Math.min(lineRect.width, vw - lineRect.left - 24));
              const step = w / Math.max(1, words.length);
              words.forEach((word, wi) => {
                const cx = lineRect.left + wi * step + step * 0.5;
                const cy = lineRect.top + Math.min(lineRect.height, 48) * 0.5;
                rawPieces.push({
                  text: word,
                  cx,
                  cy,
                  dist: Math.hypot(bhX - cx, bhY - cy),
                  isKey: false,
                });
              });
            }

            if (rawPieces.length > 0) {
              let minDist = Infinity;
              let maxDist = 0;
              for (const p of rawPieces) {
                if (p.dist < minDist) minDist = p.dist;
                if (p.dist > maxDist) maxDist = p.dist;
              }
              const span = Math.max(1, maxDist - minDist);
              let maxEndMs = 1200;
              const particles: SuckParticle[] = rawPieces.map((p) => {
                const dx = bhX - p.cx;
                const dy = bhY - p.cy;
                const normDist = (p.dist - minDist) / span;
                const delayMs = normDist * 380;
                const durMs = 820 + normDist * 380;
                if (delayMs + durMs > maxEndMs) maxEndMs = delayMs + durMs;
                let angRad = Math.atan2(dy, dx);
                if (angRad > Math.PI * 0.5) angRad -= Math.PI;
                else if (angRad < -Math.PI * 0.5) angRad += Math.PI;
                const perpLen = Math.max(1, p.dist);
                const swirlAmp = Math.min(22, 6 + normDist * 18);
                const baseCol = p.isKey ? accent : '#fffcf6';
                const warmCol = p.isKey ? accent : '#ffbe7d';
                return {
                  sprite: getGlyphSprite(p.text, font, baseCol),
                  warmSprite: getGlyphSprite(p.text, font, warmCol),
                  cx: p.cx,
                  cy: p.cy,
                  dx,
                  dy,
                  sx: (-dy / perpLen) * swirlAmp,
                  sy: (dx / perpLen) * swirlAmp,
                  angRad,
                  delayMs,
                  durMs,
                };
              });

              if (suckGroups.length >= 2) suckGroups.shift();
              suckGroups.push({
                startTs: performance.now(),
                maxEndMs,
                bhX,
                bhY,
                anchorX: lineRect.left + Math.min(lineRect.width, 460) * 0.45,
                anchorY: lineRect.top + Math.min(lineRect.height, 96) * 0.5,
                coneH: Math.max(54, Math.min(124, lineRect.height * 1.35)),
                particles,
              });
              ensureSuckRaf();
            }
          }
        }
        activeRef.current = idx;
        progressRef.current = 0;
        for (let i = 0; i < lineEls.length; i += 1) {
          let state: string;
          if (i === idx) state = 'active';
          else if (i === idx - 1) state = 'past-near';
          else if (i === idx + 1) state = 'next-near';
          else if (idx >= 0 && i < idx) state = 'past';
          else state = 'next';
          setLineState(i, state);
        }
        if (idx >= 0 && idx < lineEls.length && !manualScrollRef.current) {
          const el = lineEls[idx];
          if (el) {
            const anchor = variant === 'compact' ? 0.36 : 0.5;
            const top = el.offsetTop - container.clientHeight * anchor + el.clientHeight / 2;
            const now = performance.now();
            const behavior =
              now - lastScrollTsRef.current < 220 || prev === -1 || Math.abs(idx - prev) > 2
                ? 'auto'
                : 'smooth';
            container.scrollTo({ top: Math.max(0, top), behavior });
            lastScrollTsRef.current = now;
          }
        }
      }
      if (lineChanged || wordChanged) {
        sampleProgress(lineChanged);
      }
    };

    const stopActive = watchSlice('lyrics.active', applyActive);
    const stopNow = watchSlice('player.now', (now) => {
      container.classList.toggle('lyrics-paused', !(now?.playing ?? false));
    });

    let lastTickTs = 0;
    let stopRaf: (() => void) | null = null;
    const syncRaf = () => {
      if (isOffScreen()) {
        if (stopRaf) {
          stopRaf();
          stopRaf = null;
        }
        return;
      }
      if (stopRaf) return;
      lastTickTs = 0;
      stopRaf = startVisibleRaf(
        (ts) => {
          if (isOffScreen()) return;
          if (ts - lastTickTs < FRAME_BUDGET_MS) return;
          lastTickTs = ts;
          sampleProgress(false);
        },
        {
          onShow: () => {
            lastTickTs = 0;
            sampleProgress(true);
          },
        },
      );
    };
    syncRaf();
    const stopVideo = subscribeVideoOpaque(syncRaf);

    return () => {
      if (stopRaf) stopRaf();
      if (stopSuckRaf) stopSuckRaf();
      glyphCache.clear();
      stopVideo();
      stopActive();
      stopNow();
      container.removeEventListener('wheel', markManual);
      container.removeEventListener('touchstart', markManual);
      container.removeEventListener('pointerdown', markManual);
    };
  }, [urn, lines, perChar, variant, gates.light, gates.reduced]);

  const fadeCls = variant === 'compact' ? 'ly-fade ly-fade--compact' : 'ly-fade ly-fade--panel';
  const cls = variant === 'compact' ? 'ly-sync ly-sync--compact' : 'ly-sync ly-sync--panel';

  return (
    <div className={fadeCls}>
      {variant === 'panel' && <canvas ref={suckCanvasRef} className="ly-suck-canvas" aria-hidden="true" />}
      <div ref={containerRef} data-highlight={perChar ? 'word' : 'line'} className={cls}>
        <div className="ly-sync__list">
          {lines.map((line, i) => (
            <SyncedLineRow
              key={`${line.pause ? 'p' : 'l'}-${line.time}-${i}`}
              line={line}
              perChar={perChar}
              emphasisSet={emphasisSet}
              onPick={onPick}
            />
          ))}
        </div>
        {variant === 'panel' && <div className="ly-sync__pad" />}
      </div>
    </div>
  );
});
