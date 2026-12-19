import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { rpc, startVisibleRaf, useSlice } from '../core';
import type { PlayerClock, TrackCutSegment } from '../core/gen/rpc';
import * as store from '../core/store';
import { useT } from '../i18n';
import {
  CheckIcon,
  Chip,
  CloseIcon,
  extrapolatePosition,
  formatTime,
  IconButton,
} from '../ui';
import './sound-cuts.css';

const MAX_SEGMENTS = 8;
const MIN_LEN = 0.5;
const EMPTY_SEGS: TrackCutSegment[] = [];

function ScissorsIcon({ size = 13 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="6" cy="6" r="3" />
      <circle cx="6" cy="18" r="3" />
      <line x1="20" y1="4" x2="8.12" y2="15.88" />
      <line x1="14.47" y1="14.48" x2="20" y2="20" />
      <line x1="8.12" y1="8.12" x2="12" y2="12" />
    </svg>
  );
}

function parseTimeInput(raw: string): number | null {
  const cleaned = raw.trim().replace(',', '.');
  if (!cleaned) return null;
  if (cleaned.includes(':')) {
    const parts = cleaned.split(':');
    if (parts.length !== 2 && parts.length !== 3) return null;
    const nums = parts.map((p) => Number(p));
    if (nums.some((n) => !Number.isFinite(n) || n < 0)) return null;
    if (nums.length === 2) {
      return (nums[0] ?? 0) * 60 + (nums[1] ?? 0);
    }
    return (nums[0] ?? 0) * 3600 + (nums[1] ?? 0) * 60 + (nums[2] ?? 0);
  }
  const value = Number(cleaned);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

function formatInput(sec: number): string {
  const whole = Math.max(0, Math.round(sec));
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function sameSegments(a: ReadonlyArray<TrackCutSegment>, b: ReadonlyArray<TrackCutSegment>): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i];
    const y = b[i];
    if (!x || !y) return false;
    if (Math.abs(x.start - y.start) > 0.25 || Math.abs(x.end - y.end) > 0.25) return false;
  }
  return true;
}

function readPos(duration: number): number {
  const clock = store.get('player.clock') as PlayerClock | undefined;
  return extrapolatePosition(clock, duration);
}

export const SoundCuts = memo(function SoundCuts() {
  const t = useT();
  const track = useSlice('ui.player_track', (v) =>
    v?.urn ? { urn: v.urn, durationSec: v.durationMs > 0 ? v.durationMs / 1000 : 0 } : null,
  );
  const abLoop = useSlice('player.now', (n) => n?.abLoop ?? null);
  const cuts = useSlice('ui.track_cuts', (v) => v);

  const urn = track?.urn ?? null;
  const duration = Math.max(track?.durationSec ?? 0, cuts?.durationSec ?? 0);
  const isCurrent = Boolean(urn && cuts?.urn === urn);
  const saved = isCurrent && Boolean(cuts?.saved);
  const enabled = isCurrent && Boolean(cuts?.enabled);
  const savedSegments = isCurrent ? (cuts?.segments ?? EMPTY_SEGS) : EMPTY_SEGS;

  const [draft, setDraft] = useState<TrackCutSegment[]>([]);
  const [inputs, setInputs] = useState<Array<{ start: string; end: string }>>([]);
  const [busy, setBusy] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const timelineRef = useRef<HTMLDivElement | null>(null);
  const playheadRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ index: number; edge: 'start' | 'end' } | null>(null);
  const lastTrackRef = useRef<string | null>(null);

  const syncInputs = useCallback((segs: TrackCutSegment[]) => {
    setInputs(segs.map((s) => ({ start: formatInput(s.start), end: formatInput(s.end) })));
  }, []);

  useEffect(() => {
    if (!urn) {
      lastTrackRef.current = null;
      setDraft([]);
      setInputs([]);
      return;
    }
    const switched = lastTrackRef.current !== urn;
    lastTrackRef.current = urn;
    if (saved && savedSegments.length > 0) {
      setDraft(savedSegments);
      syncInputs(savedSegments);
      if (switched) setExpanded(true);
    } else if (switched) {
      setDraft([]);
      setInputs([]);
      setExpanded(false);
    }
  }, [urn, saved, savedSegments, syncInputs]);

  useEffect(() => {
    if (!expanded || !urn || duration <= 0) return;
    let lastTs = 0;
    return startVisibleRaf((ts) => {
      if (ts - lastTs < 100) return;
      lastTs = ts;
      const el = playheadRef.current;
      if (!el) return;
      const pos = readPos(duration);
      const pct = Math.max(0, Math.min(100, (pos / duration) * 100));
      el.style.left = `${pct.toFixed(2)}%`;
    });
  }, [expanded, urn, duration]);

  const applyDraft = useCallback(
    (next: TrackCutSegment[]) => {
      setDraft(next);
      syncInputs(next);
      setJustSaved(false);
    },
    [syncInputs],
  );

  const ensureOneSegment = useCallback((): TrackCutSegment[] => {
    if (draft.length > 0) return draft;
    const pos = readPos(duration);
    const maxEnd = duration > 0 ? duration : Math.max(pos + 30, 60);
    const start = Math.max(0, Math.min(Math.floor(pos), Math.max(0, maxEnd - 5)));
    const end = Math.min(maxEnd, start + Math.min(30, Math.max(5, maxEnd - start)));
    const initial = [{ start, end }];
    applyDraft(initial);
    return initial;
  }, [draft, duration, applyDraft]);

  const openEditor = useCallback(() => {
    setExpanded(true);
    if (draft.length === 0) {
      ensureOneSegment();
    }
  }, [draft.length, ensureOneSegment]);

  const updateEdge = useCallback(
    (idx: number, edge: 'start' | 'end', value: number) => {
      const clamped = duration > 0 ? Math.max(0, Math.min(duration, value)) : Math.max(0, value);
      setDraft((prev) => {
        const next = prev.map((seg, i) => {
          if (i !== idx) return seg;
          if (edge === 'start') {
            return { start: Math.min(clamped, seg.end - MIN_LEN), end: seg.end };
          }
          return { start: seg.start, end: Math.max(clamped, seg.start + MIN_LEN) };
        });
        syncInputs(next);
        return next;
      });
      setJustSaved(false);
    },
    [duration, syncInputs],
  );

  const onTimelinePointerDown = useCallback(
    (e: React.PointerEvent, idx: number, edge: 'start' | 'end') => {
      e.stopPropagation();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      dragRef.current = { index: idx, edge };
    },
    [],
  );

  const onTimelinePointerMove = useCallback(
    (e: React.PointerEvent) => {
      const drag = dragRef.current;
      const bar = timelineRef.current;
      if (!drag || !bar || duration <= 0) return;
      const rect = bar.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      updateEdge(drag.index, drag.edge, Math.round(ratio * duration));
    },
    [duration, updateEdge],
  );

  const onTimelinePointerUp = useCallback(() => {
    dragRef.current = null;
  }, []);

  const addSegment = useCallback(() => {
    if (draft.length >= MAX_SEGMENTS) return;
    const lastEnd = draft[draft.length - 1]?.end ?? 0;
    const maxEnd = duration > 0 ? duration : lastEnd + 30;
    const start = Math.min(Math.max(0, lastEnd + 2), Math.max(0, maxEnd - 2));
    const end = Math.min(maxEnd, start + Math.min(20, Math.max(2, maxEnd - start)));
    if (end - start < MIN_LEN) return;
    applyDraft([...draft, { start, end }]);
  }, [draft, duration, applyDraft]);

  const removeSegment = useCallback(
    (idx: number) => {
      const next = draft.filter((_, i) => i !== idx);
      applyDraft(next);
    },
    [draft, applyDraft],
  );

  const commitInput = useCallback(
    (idx: number, edge: 'start' | 'end') => {
      const raw = inputs[idx]?.[edge] ?? '';
      const parsed = parseTimeInput(raw);
      if (parsed === null) {
        syncInputs(draft);
        return;
      }
      updateEdge(idx, edge, parsed);
    },
    [inputs, draft, syncInputs, updateEdge],
  );

  const handleSave = useCallback(async () => {
    if (!urn || draft.length === 0 || busy) return;
    setBusy(true);
    try {
      await rpc('ui.track_cuts_save', { urn, segments: draft });
      setJustSaved(true);
      window.setTimeout(() => setJustSaved(false), 1800);
    } catch {
      // handled silently by host status
    } finally {
      setBusy(false);
    }
  }, [urn, draft, busy]);

  const handleClear = useCallback(async () => {
    if (!urn || busy) return;
    setBusy(true);
    try {
      await rpc('ui.track_cuts_clear', { urn });
      setDraft([]);
      setInputs([]);
      setExpanded(false);
      setJustSaved(false);
    } catch {
      // ignore
    } finally {
      setBusy(false);
    }
  }, [urn, busy]);

  const handleToggleEnabled = useCallback(() => {
    if (!urn || !saved) return;
    void rpc('ui.track_cuts_set_enabled', { urn, enabled: !enabled }).catch(() => {});
  }, [urn, saved, enabled]);

  const handleUseAb = useCallback(async () => {
    if (!urn || !abLoop || busy) return;
    setBusy(true);
    try {
      const res = await rpc('ui.track_cuts_use_ab', { urn });
      if (res.segments.length > 0) {
        setDraft(res.segments);
        syncInputs(res.segments);
        setExpanded(true);
        setJustSaved(true);
        window.setTimeout(() => setJustSaved(false), 1800);
      }
    } catch {
      // ignore
    } finally {
      setBusy(false);
    }
  }, [urn, abLoop, busy, syncInputs]);

  const totalSec = useMemo(
    () => draft.reduce((sum, s) => sum + Math.max(0, s.end - s.start), 0),
    [draft],
  );
  const dirty = !sameSegments(draft, savedSegments);

  if (!urn) return null;

  return (
    <div data-ui="sound-cuts" className="snd-cuts">
      <div className="snd-cuts__head">
        <button
          type="button"
          className="snd-cuts__toggle"
          aria-expanded={expanded}
          onClick={() => (expanded ? setExpanded(false) : openEditor())}
        >
          <span className="sound-knob__icon" aria-hidden="true">
            <ScissorsIcon size={13} />
          </span>
          <span className="sound-label">{t('sndCutsTitle')}</span>
          {saved && (
            <span className={enabled ? 'snd-cuts__badge is-on' : 'snd-cuts__badge'}>
              {formatTime(cuts?.totalSec ?? totalSec)}
            </span>
          )}
          {!saved && !expanded && (
            <span className="snd-cuts__hint">{t('sndCutsHint')}</span>
          )}
        </button>

        <div className="snd-cuts__head-acts">
          {abLoop && (
            <Chip
              className="snd-chip snd-cuts__mini-chip"
              label={t('sndCutsFromAb')}
              onClick={() => void handleUseAb()}
            />
          )}
          {saved && (
            <button
              type="button"
              role="switch"
              aria-checked={enabled}
              aria-label={t('sndCutsTitle')}
              className={enabled ? 'snd-cuts__switch is-on' : 'snd-cuts__switch'}
              onClick={handleToggleEnabled}
            >
              <span className="snd-cuts__switch-thumb" />
            </button>
          )}
          {(saved || expanded) && (
            <IconButton
              variant="ghost"
              size="sm"
              round
              title={t('sndCutsClear')}
              aria-label={t('sndCutsClear')}
              icon={<CloseIcon size={12} />}
              onClick={() => void handleClear()}
            />
          )}
        </div>
      </div>

      {expanded && (
        <div className="snd-cuts__body">
          {duration > 0 && (
            <div
              ref={timelineRef}
              className="snd-cuts__timeline"
              onPointerMove={onTimelinePointerMove}
              onPointerUp={onTimelinePointerUp}
              onPointerCancel={onTimelinePointerUp}
            >
              <div className="snd-cuts__rail" />
              {draft.map((seg, idx) => {
                const left = Math.max(0, Math.min(100, (seg.start / duration) * 100));
                const width = Math.max(1.5, Math.min(100 - left, ((seg.end - seg.start) / duration) * 100));
                return (
                  <div
                    key={idx}
                    className="snd-cuts__seg-bar"
                    style={{ left: `${left}%`, width: `${width}%` }}
                  >
                    <button
                      type="button"
                      className="snd-cuts__handle is-start"
                      aria-label={t('sndCutsStart')}
                      onPointerDown={(e) => onTimelinePointerDown(e, idx, 'start')}
                    />
                    <button
                      type="button"
                      className="snd-cuts__handle is-end"
                      aria-label={t('sndCutsEnd')}
                      onPointerDown={(e) => onTimelinePointerDown(e, idx, 'end')}
                    />
                  </div>
                );
              })}
              <div ref={playheadRef} className="snd-cuts__playhead" />
            </div>
          )}

          <div className="snd-cuts__rows">
            {draft.map((seg, idx) => {
              const rowInput = inputs[idx] ?? {
                start: formatInput(seg.start),
                end: formatInput(seg.end),
              };
              const segLen = Math.max(0, seg.end - seg.start);
              return (
                <div key={idx} className="snd-cuts__row">
                  <span className="snd-cuts__idx">{idx + 1}</span>
                  <div className="snd-cuts__field">
                    <input
                      type="text"
                      className="snd-cuts__input"
                      value={rowInput.start}
                      aria-label={t('sndCutsStart')}
                      onChange={(e) =>
                        setInputs((prev) =>
                          prev.map((it, i) => (i === idx ? { ...it, start: e.target.value } : it)),
                        )
                      }
                      onBlur={() => commitInput(idx, 'start')}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitInput(idx, 'start');
                      }}
                    />
                    <button
                      type="button"
                      className="snd-cuts__now"
                      title={t('sndCutsNow')}
                      onClick={() => updateEdge(idx, 'start', Math.floor(readPos(duration)))}
                    >
                      {t('sndCutsNow')}
                    </button>
                  </div>
                  <span className="snd-cuts__dash">—</span>
                  <div className="snd-cuts__field">
                    <input
                      type="text"
                      className="snd-cuts__input"
                      value={rowInput.end}
                      aria-label={t('sndCutsEnd')}
                      onChange={(e) =>
                        setInputs((prev) =>
                          prev.map((it, i) => (i === idx ? { ...it, end: e.target.value } : it)),
                        )
                      }
                      onBlur={() => commitInput(idx, 'end')}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitInput(idx, 'end');
                      }}
                    />
                    <button
                      type="button"
                      className="snd-cuts__now"
                      title={t('sndCutsNow')}
                      onClick={() => updateEdge(idx, 'end', Math.ceil(readPos(duration)))}
                    >
                      {t('sndCutsNow')}
                    </button>
                  </div>
                  <span className="snd-cuts__dur">{formatTime(segLen)}</span>
                  {draft.length > 1 && (
                    <button
                      type="button"
                      className="snd-cuts__del"
                      aria-label={t('sndCutsClear')}
                      onClick={() => removeSegment(idx)}
                    >
                      <CloseIcon size={11} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <div className="snd-cuts__foot">
            <Chip
              className="snd-chip snd-cuts__mini-chip"
              disabled={draft.length >= MAX_SEGMENTS}
              label={`+ ${t('sndCutsAdd')}`}
              onClick={addSegment}
            />
            <span className="snd-cuts__summary">
              {t('sndCutsTotal', { time: formatTime(totalSec) })}
            </span>
            <button
              type="button"
              disabled={busy || draft.length === 0 || (!dirty && saved)}
              className={
                justSaved
                  ? 'snd-cuts__save is-saved'
                  : dirty || !saved
                    ? 'snd-cuts__save is-dirty'
                    : 'snd-cuts__save'
              }
              onClick={() => void handleSave()}
            >
              {justSaved && <CheckIcon size={12} />}
              <span>{justSaved ? t('sndCutsSaved') : t('sndCutsSave')}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
});
