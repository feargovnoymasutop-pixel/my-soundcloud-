import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { rpc, startVisibleRaf, useSlice } from '../core';
import type { LyricLine, LyricsEntry, PlayerClock } from '../core/gen/rpc';
import * as store from '../core/store';
import { useT } from '../i18n';
import {
  extrapolatePosition,
  formatTime,
  imageProxyUrl,
  LyricsIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  PrevIcon,
  SafeImg,
  useVideoOpaque,
} from '../ui';
import { useIslandEnabled } from './islandPrefs';
import './DynamicIsland.css';

const FALLBACK_CACHE_KEY = 'scd:lyrics-fallback-cache:v1';
const EMPTY_LINES: ReadonlyArray<LyricLine> = [];

function readCachedFallbackLines(urn: string | null): ReadonlyArray<LyricLine> {
  if (!urn) return EMPTY_LINES;
  try {
    const raw = window.localStorage.getItem(FALLBACK_CACHE_KEY);
    if (!raw) return EMPTY_LINES;
    const parsed = JSON.parse(raw) as Record<string, { synced?: boolean; lines?: LyricLine[] }>;
    const entry = parsed?.[urn];
    if (entry?.synced && Array.isArray(entry.lines)) {
      return entry.lines;
    }
  } catch {
    // ignore
  }
  return EMPTY_LINES;
}

function findLineIndexAt(lines: ReadonlyArray<LyricLine>, pos: number): number {
  let idx = -1;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line && line.time <= pos) {
      idx = i;
    } else {
      break;
    }
  }
  return idx;
}

function luminance(rgb: readonly [number, number, number]): number {
  return (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
}

function PinIcon({ size = 12 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 17v5" />
      <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16h14v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 1 1 0 0 0 0-2H8a1 1 0 0 0 0 2 1 1 0 0 1 1 1z" />
    </svg>
  );
}

function PopOutIcon({ size = 12 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M15 3h6v6" />
      <path d="M10 14 21 3" />
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </svg>
  );
}

export const DynamicIsland = memo(function DynamicIsland() {
  const t = useT();
  const enabled = useIslandEnabled();
  const lyricsOpen = useSlice('ui.lyrics_panel', (p) => Boolean(p?.open));
  const track = useSlice('ui.player_track', (v) =>
    v?.urn
      ? {
          urn: v.urn,
          title: v.title,
          artist: v.artist,
          coverRaw: v.coverRaw,
          durationSec: v.durationMs > 0 ? v.durationMs / 1000 : 0,
          hasVideo: v.hasVideo,
        }
      : null,
  );
  const playing = useSlice('player.now', (n) => n?.playing ?? false);
  const activeLyric = useSlice('lyrics.active', (a) => a);
  const paletteRgb = useSlice(
    'palette.current',
    (p): readonly [number, number, number] => p?.cover?.average ?? [255, 78, 70],
  );
  const opaqueVideo = useVideoOpaque();

  const urn = track?.urn ?? null;
  const backendEntry = useSlice(
    (urn ? `lyrics:${urn}` : 'lyrics:') as `lyrics:${string}`,
    (e) => e as LyricsEntry | undefined,
  );
  const backendLines =
    backendEntry?.status === 'synced' && backendEntry.lines.length > 0
      ? backendEntry.lines
      : EMPTY_LINES;
  const fallbackLines = useMemo(() => {
    if (backendLines.length > 0) return EMPTY_LINES;
    return readCachedFallbackLines(urn);
  }, [urn, backendLines.length]);
  const lines = backendLines.length > 0 ? backendLines : fallbackLines;

  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [clockPos, setClockPos] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(
    () => Boolean(document.fullscreenElement) || window.innerHeight >= window.screen.height - 2,
  );
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null,
  );
  const seekBarRef = useRef<HTMLDivElement | null>(null);
  const progressFillRef = useRef<HTMLDivElement | null>(null);
  const miniProgressRef = useRef<HTMLDivElement | null>(null);
  const timeLabelRef = useRef<HTMLSpanElement | null>(null);
  const lastLineStateRef = useRef(-1);

  const expanded = hovered || pinned;
  const duration = track?.durationSec ?? 0;
  const artwork = imageProxyUrl(track?.coverRaw ?? null, 't200x200');
  const brightCover = luminance(paletteRgb) > 0.56;
  const overVideo = Boolean(opaqueVideo || track?.hasVideo);
  const highContrast = brightCover || overVideo;

  useEffect(() => {
    const syncFs = () => {
      setIsFullscreen(
        Boolean(document.fullscreenElement) || window.innerHeight >= window.screen.height - 2,
      );
    };
    document.addEventListener('fullscreenchange', syncFs);
    window.addEventListener('resize', syncFs);
    return () => {
      document.removeEventListener('fullscreenchange', syncFs);
      window.removeEventListener('resize', syncFs);
    };
  }, []);

  useEffect(() => {
    if (!enabled || !track) return;
    let lastTs = 0;
    return startVisibleRaf((ts) => {
      if (ts - lastTs < 100) return;
      lastTs = ts;
      const clock = store.get('player.clock') as PlayerClock | undefined;
      const pos = extrapolatePosition(clock, duration);
      const pct = duration > 0 ? Math.max(0, Math.min(100, (pos / duration) * 100)) : 0;
      if (progressFillRef.current) {
        progressFillRef.current.style.width = `${pct.toFixed(2)}%`;
      }
      if (miniProgressRef.current) {
        miniProgressRef.current.style.width = `${pct.toFixed(2)}%`;
      }
      if (timeLabelRef.current) {
        const nextText = formatTime(pos);
        if (timeLabelRef.current.textContent !== nextText) {
          timeLabelRef.current.textContent = nextText;
        }
      }
      if (lines.length > 0 && backendLines.length === 0) {
        const idx = findLineIndexAt(lines, pos);
        if (idx !== lastLineStateRef.current) {
          lastLineStateRef.current = idx;
          setClockPos(idx);
        }
      }
    });
  }, [enabled, track, duration, lines, backendLines.length]);

  const currentIdx = useMemo(() => {
    if (lines.length === 0) return -1;
    if (backendLines.length > 0 && activeLyric?.track === urn && activeLyric.line != null) {
      return activeLyric.line;
    }
    return clockPos;
  }, [lines.length, backendLines.length, activeLyric?.track, activeLyric?.line, urn, clockPos]);

  const linePair = useMemo(() => {
    const clean = lines.filter((l) => !l.pause && l.text.trim().length > 0);
    if (clean.length === 0) return null;
    const rawLine = currentIdx >= 0 ? lines[currentIdx] : null;
    if (rawLine && !rawLine.pause) {
      const cleanIdx = clean.findIndex((c) => c.time === rawLine.time && c.text === rawLine.text);
      if (cleanIdx >= 0) {
        return {
          current: clean[cleanIdx]?.text ?? '',
          next: clean[cleanIdx + 1]?.text ?? '',
        };
      }
    }
    const fallbackIdx = Math.max(0, Math.min(clean.length - 1, currentIdx));
    return {
      current: clean[fallbackIdx]?.text ?? '',
      next: clean[fallbackIdx + 1]?.text ?? '',
    };
  }, [lines, currentIdx]);

  const seekFromEvent = useCallback(
    (clientX: number) => {
      const bar = seekBarRef.current;
      if (!bar || duration <= 0) return;
      const rect = bar.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      void rpc('player.seek', { pos: ratio * duration }).catch(() => {});
    },
    [duration],
  );

  const onDragStart = useCallback(
    (e: React.PointerEvent) => {
      if ((e.target as HTMLElement).closest('button, .di-seek')) return;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      dragRef.current = { startX: e.clientX, startY: e.clientY, origX: offset.x, origY: offset.y };
    },
    [offset.x, offset.y],
  );

  const onDragMove = useCallback((e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    setOffset({
      x: Math.max(-420, Math.min(420, d.origX + (e.clientX - d.startX))),
      y: Math.max(-6, Math.min(180, d.origY + (e.clientY - d.startY))),
    });
  }, []);

  const onDragEnd = useCallback(() => {
    dragRef.current = null;
  }, []);

  const popOutTopmost = useCallback(() => {
    void rpc('miniplayer.set_mode', { mode: 'game' })
      .then(() => rpc('miniplayer.open'))
      .catch(() => {});
  }, []);

  if (!enabled || !track || lyricsOpen) return null;

  const [r, g, b] = paletteRgb;
  const cls = [
    'di-root',
    expanded && 'is-expanded',
    highContrast && 'is-contrast',
    isFullscreen && 'is-fullscreen',
    playing && 'is-playing',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={cls}
      data-ui="dynamic-island"
      style={{
        transform: `translate(calc(-50% + ${offset.x}px), ${offset.y}px)`,
        ['--di-accent' as string]: `${r} ${g} ${b}`,
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onPointerDown={onDragStart}
      onPointerMove={onDragMove}
      onPointerUp={onDragEnd}
      onPointerCancel={onDragEnd}
      onDoubleClick={() => setOffset({ x: 0, y: 0 })}
    >
      <div className="di-shell">
        <div className="di-top">
          <div className="di-art">
            {artwork ? (
              <SafeImg src={artwork} alt="" draggable={false} className="di-art__img" />
            ) : (
              <span className="di-art__fb" aria-hidden="true">
                ♪
              </span>
            )}
          </div>

          <div className="di-meta">
            <span className="di-title">{track.title}</span>
            {expanded && <span className="di-artist">{track.artist}</span>}
          </div>

          <div className={playing ? 'di-bars is-live' : 'di-bars'} aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
          </div>

          {expanded && (
            <div className="di-top-acts">
              <button
                type="button"
                className={pinned ? 'di-icon-btn is-active' : 'di-icon-btn'}
                title={t('diPin')}
                aria-label={t('diPin')}
                aria-pressed={pinned}
                onClick={() => setPinned((p) => !p)}
              >
                <PinIcon size={12} />
              </button>
              <button
                type="button"
                className="di-icon-btn"
                title={t('diPopOut')}
                aria-label={t('diPopOut')}
                onClick={popOutTopmost}
              >
                <PopOutIcon size={12} />
              </button>
              <button
                type="button"
                className="di-icon-btn"
                title={t('lyrics')}
                aria-label={t('lyrics')}
                onClick={() => void rpc('ui.toggle_lyrics').catch(() => {})}
              >
                <LyricsIcon size={12} />
              </button>
            </div>
          )}
        </div>

        {expanded ? (
          <div className="di-body">
            {linePair && (
              <div className="di-lyrics">
                <p className="di-lyric is-current">{linePair.current}</p>
                {linePair.next && <p className="di-lyric is-next">{linePair.next}</p>}
              </div>
            )}

            <div className="di-seek-row">
              <span ref={timeLabelRef} className="di-time">
                0:00
              </span>
              <div
                ref={seekBarRef}
                className="di-seek"
                role="slider"
                tabIndex={0}
                aria-label={t('seek')}
                aria-valuemin={0}
                aria-valuemax={Math.round(duration)}
                aria-valuenow={0}
                onClick={(e) => seekFromEvent(e.clientX)}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  seekFromEvent(e.clientX);
                }}
              >
                <div className="di-seek__rail">
                  <div ref={progressFillRef} className="di-seek__fill" />
                </div>
              </div>
              <span className="di-time">{formatTime(duration)}</span>
            </div>

            <div className="di-controls">
              <button
                type="button"
                className="di-ctrl-btn"
                aria-label={t('prev')}
                title={t('prev')}
                onClick={() => void rpc('player.prev').catch(() => {})}
              >
                <PrevIcon size={16} />
              </button>
              <button
                type="button"
                className="di-ctrl-btn is-play"
                aria-label={playing ? t('pause') : t('play')}
                title={playing ? t('pause') : t('play')}
                onClick={() => void rpc('player.toggle').catch(() => {})}
              >
                {playing ? <PauseIcon size={17} /> : <PlayIcon size={17} />}
              </button>
              <button
                type="button"
                className="di-ctrl-btn"
                aria-label={t('next')}
                title={t('next')}
                onClick={() => void rpc('player.next').catch(() => {})}
              >
                <NextIcon size={16} />
              </button>
            </div>
          </div>
        ) : (
          <div className="di-mini-progress" aria-hidden="true">
            <div ref={miniProgressRef} className="di-mini-progress__fill" />
          </div>
        )}
      </div>
    </div>
  );
});
