import { memo, useCallback, useEffect, useState } from 'react';
import { rpc, useSlice } from '../core';
import type { LyricLine, LyricsEditorTab } from '../core/gen/rpc';
import { useT } from '../i18n';
import {
  CheckIcon,
  ClipboardPasteIcon,
  LoaderIcon,
  MicVocalIcon,
  RotateCcwIcon,
  SearchIcon,
} from '../ui';
import { LyricsAttach } from './LyricsAttach';
import { LyricsBar } from './LyricsBar';
import { LyricsOffsetControl } from './LyricsOffsetControl';
import {
  clearFallbackCache,
  type FallbackLyricsResult,
  resolveFallbackLyrics,
} from './providers';
import { PlainLyricsView, SyncedLyricsView } from './SyncedLyricsView';
import './LyricsPane.css';

const EMPTY_LINES: ReadonlyArray<LyricLine> = [];

const LyricsLiveHead = memo(function LyricsLiveHead({
  label,
  badge,
  onSave,
  saving,
  saved,
}: {
  label: string;
  badge?: string;
  onSave?: () => void;
  saving?: boolean;
  saved?: boolean;
}) {
  const t = useT();
  return (
    <div className="ly-live-head">
      <span className="ly-live-head__icon" aria-hidden="true">
        <span className="ly-live-head__dot" />
      </span>
      <span className="ly-live-head__title">{label}</span>
      <span className="ly-live-head__badge">LIVE</span>
      {badge && <span className="ly-live-head__src">{badge}</span>}
      {onSave && (
        <button
          type="button"
          className={saved ? 'ly-live-head__save is-saved' : 'ly-live-head__save'}
          disabled={saving || saved}
          onClick={onSave}
        >
          {saving ? (
            <LoaderIcon size={11} className="ly-spin" />
          ) : saved ? (
            <CheckIcon size={11} />
          ) : null}
          <span>{saved ? t('sndCutsSaved') : t('sndCutsSave')}</span>
        </button>
      )}
    </div>
  );
});

const LyricsMessage = memo(function LyricsMessage({
  title,
  hint,
  onAttach,
  onRetry,
}: {
  title: string;
  hint?: string;
  onAttach?: (tab: LyricsEditorTab) => void;
  onRetry?: () => void;
}) {
  const t = useT();
  return (
    <div className="ly-msg">
      <span className="ly-msg__icon" aria-hidden="true">
        <MicVocalIcon size={40} />
      </span>
      <p className="ly-msg__title">{title}</p>
      {hint && <p className="ly-msg__hint">{hint}</p>}
      <div className="ly-msg__actions">
        {onRetry && (
          <button type="button" onClick={onRetry} className="ly-msg__btn is-primary">
            <RotateCcwIcon size={14} />
            <span>{t('retry')}</span>
          </button>
        )}
        {onAttach && (
          <button
            type="button"
            onClick={() => onAttach('find')}
            className={onRetry ? 'ly-msg__btn' : 'ly-msg__btn is-primary'}
          >
            <SearchIcon size={14} />
            <span>{t('trLyricsFind')}</span>
          </button>
        )}
        {onAttach && (
          <button type="button" onClick={() => onAttach('paste')} className="ly-msg__btn">
            <ClipboardPasteIcon size={14} />
            <span>{t('trLyricsPaste')}</span>
          </button>
        )}
      </div>
    </div>
  );
});

export const LyricsPane = memo(function LyricsPane({
  urn,
  lyricsKey,
  isLocal,
  onLinesReady,
}: {
  urn: string;
  lyricsKey: string | null;
  isLocal: boolean;
  onLinesReady?: (lines: ReadonlyArray<LyricLine>) => void;
}) {
  const t = useT();
  const entry = useSlice((lyricsKey ?? 'lyrics:') as `lyrics:${string}`, (e) => e);
  const editorTab = useSlice('ui.lyrics_editor', (e) => (e?.urn === urn ? (e.tab ?? null) : null));
  const trackMeta = useSlice('ui.player_track', (v) =>
    v?.urn === urn
      ? { title: v.title, artist: v.artist, durationSec: v.durationMs > 0 ? v.durationMs / 1000 : 0 }
      : null,
  );

  const [fallback, setFallback] = useState<{
    urn: string;
    loading: boolean;
    result: FallbackLyricsResult | null;
  }>({ urn: '', loading: false, result: null });
  const [savingFallback, setSavingFallback] = useState(false);
  const [savedFallback, setSavedFallback] = useState(false);

  const backendHasSynced = entry?.status === 'synced' && entry.lines.length > 0;
  const backendHasPlain = entry?.status === 'plain' && Boolean(entry.plain);
  const needsFallback =
    Boolean(trackMeta?.title) &&
    !backendHasSynced &&
    !backendHasPlain &&
    (isLocal ||
      entry?.status === 'none' ||
      entry?.status === 'error' ||
      (entry?.status === 'pending' && !entry.polling));

  useEffect(() => {
    setSavedFallback(false);
    setSavingFallback(false);
  }, [urn]);

  useEffect(() => {
    if (!needsFallback || !trackMeta) {
      return;
    }
    const ctrl = new AbortController();
    setFallback({ urn, loading: true, result: null });
    void resolveFallbackLyrics(
      urn,
      trackMeta.title,
      trackMeta.artist,
      trackMeta.durationSec,
      ctrl.signal,
    ).then((res) => {
      if (!ctrl.signal.aborted) {
        setFallback({ urn, loading: false, result: res });
      }
    });
    return () => ctrl.abort();
  }, [urn, needsFallback, trackMeta?.title, trackMeta?.artist, trackMeta?.durationSec]);

  const fbResult = fallback.urn === urn ? fallback.result : null;
  const fbLoading = fallback.urn === urn && fallback.loading;

  useEffect(() => {
    if (!onLinesReady) return;
    if (backendHasSynced && entry?.lines) {
      onLinesReady(entry.lines);
    } else if (fbResult?.synced && fbResult.lines.length > 0) {
      onLinesReady(fbResult.lines);
    } else {
      onLinesReady(EMPTY_LINES);
    }
  }, [onLinesReady, backendHasSynced, entry?.lines, fbResult]);

  const onSeek = useCallback((seconds: number) => {
    void rpc('player.seek', { pos: Math.max(0, seconds) }).catch(() => {});
  }, []);
  const onRetry = useCallback(() => {
    clearFallbackCache(urn);
    setFallback({ urn: '', loading: false, result: null });
    void rpc('lyrics.retry', { urn }).catch(() => {});
  }, [urn]);
  const openEditor = useCallback(
    (tab: LyricsEditorTab | null) => {
      void rpc('ui.lyrics_editor_open', { urn, tab }).catch(() => {});
    },
    [urn],
  );
  const onEdit = useCallback(() => {
    openEditor(null);
  }, [openEditor]);

  const saveFallback = useCallback(async () => {
    if (!fbResult || isLocal || savingFallback) return;
    const text = fbResult.rawLrc ?? fbResult.plain;
    if (!text.trim()) return;
    setSavingFallback(true);
    try {
      await rpc('lyrics.paste', { urn, text });
      setSavedFallback(true);
    } catch {
      // ignore
    } finally {
      setSavingFallback(false);
    }
  }, [fbResult, isLocal, savingFallback, urn]);

  if (editorTab && !isLocal) {
    return <LyricsAttach urn={urn} tab={editorTab} variant="panel" />;
  }

  if (backendHasSynced && entry) {
    return (
      <>
        <LyricsLiveHead label={t('lyTabLyrics')} />
        <LyricsBar urn={urn} entry={entry} onEdit={onEdit}>
          <LyricsOffsetControl urn={urn} offset={entry.offset} />
        </LyricsBar>
        <SyncedLyricsView urn={urn} lines={entry.lines} onSeek={onSeek} variant="panel" />
      </>
    );
  }

  if (backendHasPlain && entry?.plain) {
    return (
      <>
        <LyricsLiveHead label={t('lyTabLyrics')} />
        <LyricsBar urn={urn} entry={entry} onEdit={onEdit} />
        <PlainLyricsView text={entry.plain} variant="panel" />
      </>
    );
  }

  if (fbResult?.synced && fbResult.lines.length > 0) {
    return (
      <>
        <LyricsLiveHead
          label={t('lyTabLyrics')}
          badge={fbResult.source}
          onSave={!isLocal ? () => void saveFallback() : undefined}
          saving={savingFallback}
          saved={savedFallback}
        />
        <SyncedLyricsView urn={urn} lines={fbResult.lines} onSeek={onSeek} variant="panel" />
      </>
    );
  }

  if (fbResult && fbResult.plain) {
    return (
      <>
        <LyricsLiveHead
          label={t('lyTabLyrics')}
          badge={fbResult.source}
          onSave={!isLocal ? () => void saveFallback() : undefined}
          saving={savingFallback}
          saved={savedFallback}
        />
        <PlainLyricsView text={fbResult.plain} variant="panel" />
      </>
    );
  }

  if (
    !entry ||
    entry.status === 'loading' ||
    (entry.status === 'pending' && entry.polling) ||
    fbLoading
  ) {
    return (
      <div className="ly-msg">
        <LoaderIcon size={24} className="ly-spin" />
        <p className="ly-msg__sub">{t('trLyricsLoading')}</p>
      </div>
    );
  }

  if (isLocal) {
    return <LyricsMessage title={t('trLyricsEmpty')} />;
  }

  if (entry.status === 'error') {
    return (
      <LyricsMessage
        title={t('trLyricsError')}
        hint={t('lyLoadErrorHint')}
        onAttach={openEditor}
        onRetry={onRetry}
      />
    );
  }

  if (entry.status === 'pending') {
    return (
      <LyricsMessage
        title={t('trLyricsPending')}
        hint={t('lyPendingHint')}
        onAttach={openEditor}
        onRetry={onRetry}
      />
    );
  }

  return (
    <LyricsMessage
      title={t('trLyricsEmpty')}
      hint={t('lyNotFoundHint')}
      onAttach={openEditor}
      onRetry={onRetry}
    />
  );
});
