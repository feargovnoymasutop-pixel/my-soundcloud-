import { memo } from 'react';
import type { LyricsPanelTab } from '../core/gen/rpc';
import { useT } from '../i18n';
import { CloseIcon, PanelLeftCloseIcon, PanelLeftOpenIcon } from '../ui';
import { VideoToggle } from './VideoToggle';
import './LyricsHeader.css';

export const LyricsHeader = memo(function LyricsHeader({
  urn,
  isLocal,
  hasVideo,
  tab,
  videoMode = false,
  rightPanelOpen,
  studioOpen = false,
  onToggleStudio,
  emphasisOn,
  onToggleEmphasis,
  onSelectTab,
  onSelectVideoMode,
  onTogglePanel,
  onClose,
}: {
  urn: string;
  isLocal: boolean;
  hasVideo: boolean;
  tab: LyricsPanelTab;
  videoMode?: boolean;
  rightPanelOpen: boolean;
  studioOpen?: boolean;
  onToggleStudio?: () => void;
  emphasisOn?: boolean;
  onToggleEmphasis?: () => void;
  onSelectTab: (tab: LyricsPanelTab) => void;
  onSelectVideoMode?: () => void;
  onTogglePanel: () => void;
  onClose: () => void;
}) {
  const t = useT();

  return (
    <header className="ly-head">
      <div className="ly-head__tabs" role="tablist" aria-label={t('lyrics')}>
        <button
          type="button"
          role="tab"
          aria-selected={rightPanelOpen && !videoMode && tab === 'lyrics'}
          className={
            rightPanelOpen && !videoMode && tab === 'lyrics' ? 'ly-head__tab is-active' : 'ly-head__tab'
          }
          onClick={() => onSelectTab('lyrics')}
        >
          {t('lyTabLyrics')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={rightPanelOpen && !videoMode && tab === 'comments'}
          className={
            rightPanelOpen && !videoMode && tab === 'comments'
              ? 'ly-head__tab is-active'
              : 'ly-head__tab'
          }
          onClick={() => onSelectTab('comments')}
        >
          {t('lyTabComments')}
        </button>
        {onSelectVideoMode && (
          <button
            type="button"
            role="tab"
            aria-selected={rightPanelOpen && videoMode}
            className={rightPanelOpen && videoMode ? 'ly-head__tab is-active' : 'ly-head__tab'}
            onClick={onSelectVideoMode}
          >
            {t('lyTabVideo')}
          </button>
        )}
      </div>

      <div className="ly-head__cluster">
        {onToggleStudio && (
          <button
            type="button"
            className={studioOpen ? 'ly-glass-btn is-emph-on' : 'ly-glass-btn'}
            aria-pressed={studioOpen}
            aria-label={t('lyStudioTitle')}
            title={t('lyStudioTitle')}
            onClick={onToggleStudio}
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </button>
        )}
        {onToggleEmphasis && (
          <button
            type="button"
            className={emphasisOn ? 'ly-glass-btn is-emph-on' : 'ly-glass-btn'}
            aria-pressed={emphasisOn}
            aria-label={t('lyEmphasis')}
            title={t('lyEmphasis')}
            onClick={onToggleEmphasis}
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z" />
            </svg>
          </button>
        )}
        <VideoToggle urn={urn} isLocal={isLocal} hasVideo={hasVideo} className="ly-glass-btn" />
        <button
          type="button"
          className="ly-glass-btn"
          aria-label={rightPanelOpen ? t('lyHidePanel') : t('lyShowPanel')}
          title={rightPanelOpen ? t('lyHidePanel') : t('lyShowPanel')}
          onClick={onTogglePanel}
        >
          {rightPanelOpen ? <PanelLeftCloseIcon size={17} /> : <PanelLeftOpenIcon size={17} />}
        </button>
        <button
          type="button"
          className="ly-glass-btn"
          aria-label={t('close')}
          title={t('close')}
          onClick={onClose}
        >
          <CloseIcon size={14} />
        </button>
      </div>
    </header>
  );
});
