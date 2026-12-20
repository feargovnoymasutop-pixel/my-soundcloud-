import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { rpc, useSlice } from '../core';
import type { LyricLine, LyricsPanelTab, LyricsPanelView } from '../core/gen/rpc';
import { usePerfGates, useVideoOpaque, VideoSlot } from '../ui';
import { LyricsBackdrop } from './LyricsBackdrop';
import { LyricsBlackHole } from './LyricsBlackHole';
import { LyricsEmphasis } from './LyricsEmphasis';
import { LyricsHeader } from './LyricsHeader';
import { LyricsPane } from './LyricsPane';
import { LyricsStudioPopover } from './LyricsStudioPopover';
import { LyricsVisualizer } from './LyricsVisualizer';
import { SplitDivider } from './SplitDivider';
import { resolveAccentColors, updateStudioPrefs, useStudioPrefs } from './studioPrefs';
import { TimedCommentsRail } from './TimedCommentsRail';
import { TrackColumn } from './TrackColumn';
import './LyricsPanel.css';

const EMPTY_LINES: ReadonlyArray<LyricLine> = [];

function samePanel(a: LyricsPanelView | undefined, b: LyricsPanelView | undefined): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.open === b.open &&
    a.tab === b.tab &&
    a.rightPanelOpen === b.rightPanelOpen &&
    a.splitRatio === b.splitRatio &&
    a.urn === b.urn &&
    a.lyricsKey === b.lyricsKey &&
    a.isLocal === b.isLocal
  );
}

const LyricsPanelBody = memo(function LyricsPanelBody({ panel }: { panel: LyricsPanelView }) {
  const gates = usePerfGates();
  const studio = useStudioPrefs();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const splitLayoutRef = useRef<HTMLDivElement | null>(null);
  const coverRaw = useSlice('ui.player_track', (t) => t?.coverRaw ?? null);
  const trackTitle = useSlice('ui.player_track', (t) => (t?.urn === panel.urn ? t.title : ''));
  const hasVideo = useSlice('ui.player_track', (t) => t?.hasVideo ?? false);
  const playing = useSlice('player.now', (n) => n?.playing ?? false);
  const opaqueVideo = useVideoOpaque();
  const visualizerEnabled = useSlice('settings.core', (s) => s?.lyricsVisualizer ?? false);
  const videoBehind = useSlice('settings.core', (s) => s?.videoPlace === 'background');

  const [videoMode, setVideoMode] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const [emphasisFlash, setEmphasisFlash] = useState(false);
  const [activeLines, setActiveLines] = useState<ReadonlyArray<LyricLine>>(EMPTY_LINES);

  const accent = useMemo(() => resolveAccentColors(studio), [studio]);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    if (gates.light || gates.reduced) {
      el.dataset.settled = '';
    }
  }, [gates.light, gates.reduced]);

  const onSelectTab = useCallback((tab: LyricsPanelTab) => {
    setVideoMode(false);
    void rpc('ui.lyrics_set_tab', { tab }).catch(() => {});
  }, []);

  const onSelectVideoMode = useCallback(() => {
    setVideoMode(true);
    void rpc('ui.lyrics_set_tab', { tab: 'lyrics' }).catch(() => {});
  }, []);

  const onTogglePanel = useCallback(() => {
    void rpc('ui.lyrics_toggle_right').catch(() => {});
  }, []);

  const onClose = useCallback(() => {
    setStudioOpen(false);
    void rpc('ui.set_lyrics_open', { open: false }).catch(() => {});
  }, []);

  const onSplitChange = useCallback((ratio: number) => {
    void rpc('ui.lyrics_set_split', { ratio }).catch(() => {});
  }, []);

  const onSeek = useCallback((seconds: number) => {
    void rpc('player.seek', { pos: Math.max(0, seconds) }).catch(() => {});
  }, []);

  const onToggleEmphasis = useCallback(() => {
    updateStudioPrefs({ emphasisPopup: !studio.emphasisPopup });
  }, [studio.emphasisPopup]);

  const onLinesReady = useCallback((lines: ReadonlyArray<LyricLine>) => {
    setActiveLines(lines);
  }, []);

  const onOpenComments = useCallback(() => {
    setVideoMode(false);
    void rpc('ui.lyrics_set_tab', { tab: 'comments' }).catch(() => {});
  }, []);

  const urn = panel.urn;
  if (!urn) return null;

  const splitPercent = panel.splitRatio * 100;
  const showingLyrics = panel.tab === 'lyrics' || videoMode;
  const showWidgets = videoMode || studio.showTemperature || studio.showComments;
  const showBlackHole = !hasVideo && !opaqueVideo && studio.showBlackHole;

  return (
    <div
      ref={rootRef}
      data-ui="lyrics"
      data-scheme="dark"
      data-video-mode={videoMode ? 'true' : undefined}
      data-blackhole={showBlackHole ? 'true' : undefined}
      className="ly-panel"
      style={{
        ['--ly-accent-color' as string]: accent.hex,
        ['--ly-accent-rgb' as string]: accent.rgb,
        ['--ly-accent-glow-rgb' as string]: accent.glowRgb,
        ['--ly-accent-stroke' as string]: accent.isDark ? '1.5px rgb(255 255 255 / 0.78)' : '0px transparent',
      }}
      onPointerDown={() => {
        if (studioOpen) setStudioOpen(false);
      }}
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.dataset.settled = '';
      }}
    >
      {showBlackHole ? (
        <LyricsBlackHole
          playing={playing}
          showPlanets={studio.showPlanets}
          showSnow={studio.showSnow}
          accentRgb={accent.glowRgb}
        />
      ) : (
        <LyricsBackdrop
          coverRaw={coverRaw}
          emphasisFlash={emphasisFlash}
          showGlow={studio.showBackdropGlow}
          showMotes={studio.showMotes}
        />
      )}
      <VideoSlot host="player-background" active={videoBehind} />
      {visualizerEnabled && <LyricsVisualizer />}

      <LyricsEmphasis
        urn={urn}
        title={trackTitle}
        lines={activeLines}
        enabled={studio.emphasisPopup && panel.rightPanelOpen && showingLyrics}
        onFlash={setEmphasisFlash}
      />

      <LyricsHeader
        urn={urn}
        isLocal={panel.isLocal}
        hasVideo={hasVideo}
        tab={panel.tab}
        videoMode={videoMode}
        rightPanelOpen={panel.rightPanelOpen}
        studioOpen={studioOpen}
        onToggleStudio={() => setStudioOpen((o) => !o)}
        emphasisOn={studio.emphasisPopup}
        onToggleEmphasis={onToggleEmphasis}
        onSelectTab={onSelectTab}
        onSelectVideoMode={onSelectVideoMode}
        onTogglePanel={onTogglePanel}
        onClose={onClose}
      />

      {studioOpen && (
        <LyricsStudioPopover prefs={studio} onClose={() => setStudioOpen(false)} />
      )}

      {panel.rightPanelOpen ? (
        <div
          ref={splitLayoutRef}
          className="ly-panel__split"
          style={{ gridTemplateColumns: `${splitPercent}% ${100 - splitPercent}%` }}
        >
          <div className="ly-panel__cell">
            <TrackColumn
              emphasisFlash={emphasisFlash}
              onOpenComments={showWidgets ? onOpenComments : undefined}
            />
          </div>

          <SplitDivider
            splitRatio={panel.splitRatio}
            onChange={onSplitChange}
            layoutRef={splitLayoutRef}
          />

          <div className="ly-panel__pane">
            {!videoMode && panel.tab === 'comments' ? (
              <TimedCommentsRail urn={urn} onSeek={onSeek} variant="panel" />
            ) : (
              <LyricsPane
                urn={urn}
                lyricsKey={panel.lyricsKey}
                isLocal={panel.isLocal}
                onLinesReady={onLinesReady}
              />
            )}
          </div>
        </div>
      ) : (
        <div className="ly-panel__focus">
          <TrackColumn focus emphasisFlash={emphasisFlash} />
        </div>
      )}
    </div>
  );
});

export const LyricsPanel = memo(function LyricsPanel() {
  const panel = useSlice('ui.lyrics_panel', (v) => v, samePanel);
  if (!panel?.open || !panel.urn) return null;
  return <LyricsPanelBody panel={panel} />;
});
