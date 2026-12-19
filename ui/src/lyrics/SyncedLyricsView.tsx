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
  const suckLayerRef = useRef<HTMLDivElement | null>(null);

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
        // Spawn a GPU flying clone of the line that just ended, spiraling into the 3D black hole center
        if (
          variant === 'panel' &&
          !gates.light &&
          !gates.reduced &&
          prev >= 0 &&
          prev !== idx &&
          container.closest('[data-blackhole="true"]') &&
          suckLayerRef.current
        ) {
          const prevEl = lineEls[prev];
          const prevLine = linesRef.current[prev];
          if (prevEl && prevLine && !prevLine.pause && prevLine.text.trim()) {
            const vw = window.innerWidth;
            const vh = window.innerHeight;
            const unit = Math.min(vw, vh);
            // Matches shader bhPos = vec2(0.25, -0.04) with Y-up in GLSL
            const bhX = vw * 0.5 + 0.25 * unit;
            const bhY = vh * 0.5 + 0.04 * unit;

            const lineRect = prevEl.getBoundingClientRect();
            const rawChars = Array.from(prevEl.querySelectorAll<HTMLElement>('.lyric-char'));
            const sources =
              rawChars.length > 0 && rawChars.length <= 56
                ? rawChars
                : Array.from(prevEl.querySelectorAll<HTMLElement>('.lyric-word'));

            // Batch-read all DOM rects before writing anything (zero forced reflow)
            type Piece = {
              text: string;
              left: number;
              top: number;
              cx: number;
              cy: number;
              dist: number;
              isKey: boolean;
              fontSize: string;
            };
            const computed = window.getComputedStyle(prevEl);
            const fontSize = computed.fontSize;
            const pieces: Piece[] = [];

            if (sources.length > 0) {
              for (const node of sources) {
                const text = node.textContent ?? '';
                if (!text.trim()) continue;
                const r = node.getBoundingClientRect();
                if (r.width === 0 || r.height === 0) continue;
                const cx = r.left + r.width * 0.5;
                const cy = r.top + r.height * 0.5;
                pieces.push({
                  text,
                  left: r.left,
                  top: r.top,
                  cx,
                  cy,
                  dist: Math.hypot(bhX - cx, bhY - cy),
                  isKey: node.classList.contains('is-key') || Boolean(node.closest('.is-key')),
                  fontSize,
                });
              }
            } else {
              // Fallback when perChar highlight is off: split whole line text evenly
              const words = prevLine.text.trim().split(/\s+/).slice(0, 12);
              const w = Math.max(120, Math.min(lineRect.width, vw - lineRect.left - 24));
              const step = w / Math.max(1, words.length);
              words.forEach((word, wi) => {
                const left = lineRect.left + wi * step;
                const top = lineRect.top + Math.max(0, (lineRect.height - 32) * 0.5);
                const cx = left + step * 0.5;
                const cy = top + 16;
                pieces.push({
                  text: word,
                  left,
                  top,
                  cx,
                  cy,
                  dist: Math.hypot(bhX - cx, bhY - cy),
                  isKey: false,
                  fontSize,
                });
              });
            }

            if (pieces.length > 0) {
              let minDist = Infinity;
              let maxDist = 0;
              for (const p of pieces) {
                if (p.dist < minDist) minDist = p.dist;
                if (p.dist > maxDist) maxDist = p.dist;
              }
              const span = Math.max(1, maxDist - minDist);

              const group = document.createElement('div');
              group.className = 'ly-suck-group';

              // Translucent tapered tidal cone connecting the line to the event horizon center
              const anchorX = lineRect.left + Math.min(lineRect.width, 460) * 0.45;
              const anchorY = lineRect.top + Math.min(lineRect.height, 96) * 0.5;
              const coneDx = bhX - anchorX;
              const coneDy = bhY - anchorY;
              const coneLen = Math.hypot(coneDx, coneDy);
              if (coneLen > 48) {
                const cone = document.createElement('div');
                cone.className = 'ly-suck-stream';
                const coneH = Math.max(54, Math.min(128, lineRect.height * 1.4));
                cone.style.left = `${anchorX.toFixed(1)}px`;
                cone.style.top = `${(anchorY - coneH * 0.5).toFixed(1)}px`;
                cone.style.width = `${coneLen.toFixed(1)}px`;
                cone.style.height = `${coneH.toFixed(1)}px`;
                cone.style.setProperty(
                  '--cone-ang',
                  `${((Math.atan2(coneDy, coneDx) * 180) / Math.PI).toFixed(2)}deg`,
                );
                group.appendChild(cone);
              }

              const frag = document.createDocumentFragment();
              let maxEndMs = 1350;
              for (const p of pieces) {
                const dx = bhX - p.cx;
                const dy = bhY - p.cy;
                const normDist = (p.dist - minDist) / span; // 0 = closest to BH, 1 = farthest
                // Near chars rip off first and whip in fast; far chars peel off behind into a funnel
                const delay = Math.round(normDist * 460);
                const dur = Math.round(880 + normDist * 440);
                if (delay + dur > maxEndMs) maxEndMs = delay + dur;

                // Normalize stretch angle to [-90, 90] so letters stretch radially without flipping upside down
                let angDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
                if (angDeg > 90) angDeg -= 180;
                else if (angDeg < -90) angDeg += 180;

                // Subtle perpendicular arc right before crossing the horizon
                const perpLen = Math.max(1, p.dist);
                const swirlAmp = Math.min(26, 8 + normDist * 22);
                const sx = (-dy / perpLen) * swirlAmp;
                const sy = (dx / perpLen) * swirlAmp;

                const ch = document.createElement('span');
                ch.className = p.isKey ? 'ly-suck-char is-key' : 'ly-suck-char';
                ch.textContent = p.text;
                ch.style.left = `${p.left.toFixed(1)}px`;
                ch.style.top = `${p.top.toFixed(1)}px`;
                ch.style.fontSize = p.fontSize;
                ch.style.setProperty('--dx', `${dx.toFixed(1)}px`);
                ch.style.setProperty('--dy', `${dy.toFixed(1)}px`);
                ch.style.setProperty('--sx', `${sx.toFixed(1)}px`);
                ch.style.setProperty('--sy', `${sy.toFixed(1)}px`);
                ch.style.setProperty('--ang', `${angDeg.toFixed(1)}deg`);
                ch.style.setProperty('--delay', `${delay}ms`);
                ch.style.setProperty('--dur', `${dur}ms`);
                frag.appendChild(ch);
              }
              group.appendChild(frag);

              const layer = suckLayerRef.current;
              while (layer.childElementCount >= 2) layer.firstElementChild?.remove();
              layer.appendChild(group);
              window.setTimeout(() => group.remove(), maxEndMs + 140);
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
      {variant === 'panel' && <div ref={suckLayerRef} className="ly-suck-layer" aria-hidden="true" />}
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
