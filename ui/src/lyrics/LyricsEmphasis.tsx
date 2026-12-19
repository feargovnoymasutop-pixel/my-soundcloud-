import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { watchSlice } from '../core';
import type { LyricLine, LyricsActive } from '../core/gen/rpc';
import { buildEmphasisSet, extractTitleWords, pickLineEmphasisWord } from './emphasis';
import { parseCustomWords, useStudioPrefs } from './studioPrefs';
import './LyricsEmphasis.css';

const POP_DURATION_MS = 1280;
const COOLDOWN_MS = 3200;

type PopState = {
  id: number;
  word: string;
  tilt: number;
};

export const LyricsEmphasis = memo(function LyricsEmphasis({
  urn,
  title,
  lines,
  enabled,
  onFlash,
}: {
  urn: string;
  title: string;
  lines: ReadonlyArray<LyricLine>;
  enabled: boolean;
  onFlash?: (active: boolean) => void;
}) {
  const studio = useStudioPrefs();
  const [pop, setPop] = useState<PopState | null>(null);
  const lastLineRef = useRef(-1);
  const lastPopAtRef = useRef(0);
  const popIdRef = useRef(0);
  const timerRef = useRef<number | null>(null);

  const customList = useMemo(() => parseCustomWords(studio.customWords), [studio.customWords]);
  const titleWords = useMemo(() => extractTitleWords(title), [title]);
  const emphasisSet = useMemo(
    () => buildEmphasisSet(lines, title, customList),
    [lines, title, customList],
  );

  useEffect(() => {
    lastLineRef.current = -1;
    setPop(null);
    onFlash?.(false);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, [urn, onFlash]);

  useEffect(() => {
    if (!enabled || lines.length === 0) {
      setPop(null);
      onFlash?.(false);
      return;
    }

    const handleActive = (active: LyricsActive | undefined) => {
      if (!active || active.track !== urn || active.line == null) return;
      const idx = active.line;
      if (idx === lastLineRef.current) return;
      lastLineRef.current = idx;

      const line = lines[idx];
      if (!line || line.pause) return;

      const word = pickLineEmphasisWord(line.text, titleWords, emphasisSet);
      if (!word) return;

      const now = performance.now();
      if (now - lastPopAtRef.current < COOLDOWN_MS) return;

      lastPopAtRef.current = now;
      popIdRef.current += 1;
      const tilt = popIdRef.current % 2 === 1 ? -6 : 4;
      setPop({ id: popIdRef.current, word, tilt });
      onFlash?.(true);

      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        setPop(null);
        onFlash?.(false);
        timerRef.current = null;
      }, POP_DURATION_MS);
    };

    return watchSlice('lyrics.active', handleActive);
  }, [urn, lines, enabled, titleWords, emphasisSet, onFlash]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  if (!enabled || !pop) return null;

  return (
    <div className="ly-emph" aria-hidden="true">
      <span
        key={pop.id}
        className="ly-emph__word"
        style={{ ['--ly-tilt' as string]: `${pop.tilt}deg` }}
      >
        {pop.word}
      </span>
    </div>
  );
});
