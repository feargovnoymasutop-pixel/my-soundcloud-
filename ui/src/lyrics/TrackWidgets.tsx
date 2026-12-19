import { memo } from 'react';
import { rpc, useSlice } from '../core';
import { useT } from '../i18n';
import { Avatar, formatTime, imageProxyUrl, MessageCircleIcon } from '../ui';
import { useStudioPrefs } from './studioPrefs';
import './TrackWidgets.css';

const EMPTY_ITEMS: ReadonlyArray<string> = [];

const CommentMiniRow = memo(function CommentMiniRow({
  commentUrn,
  active,
  onSeek,
}: {
  commentUrn: string;
  active: boolean;
  onSeek: (sec: number) => void;
}) {
  const comment = useSlice(`comment:${commentUrn}`, (c) => c);
  if (!comment) return null;
  const ts = (comment.timestamp ?? 0) / 1000;
  return (
    <button
      type="button"
      className={active ? 'ly-wc-item is-active' : 'ly-wc-item'}
      onClick={() => onSeek(ts)}
    >
      <Avatar
        src={imageProxyUrl(comment.user.avatar_url, 'small')}
        alt={comment.user.username}
        size={22}
      />
      <div className="ly-wc-item__body">
        <div className="ly-wc-item__top">
          <span className="ly-wc-item__name">{comment.user.username}</span>
          <span className="ly-wc-item__ts">{formatTime(ts)}</span>
        </div>
        <p className="ly-wc-item__text">{comment.body}</p>
      </div>
    </button>
  );
});

export const TrackWidgets = memo(function TrackWidgets({
  urn,
  widthClass,
  isLocal,
  emphasisFlash,
  onOpenComments,
}: {
  urn: string;
  widthClass: string;
  isLocal: boolean;
  emphasisFlash: boolean;
  onOpenComments: () => void;
}) {
  const t = useT();
  const studio = useStudioPrefs();
  const playing = useSlice('player.now', (n) => n?.playing ?? false);
  const rate = useSlice('player.now', (n) => n?.rate ?? 1);
  const cuts = useSlice('ui.track_cuts', (c) =>
    c?.urn === urn && c.saved && c.enabled ? c : null,
  );
  const commentsState = useSlice('lyrics.comments', (c) =>
    c?.track === urn ? { items: c.items, active: c.active ?? 0 } : null,
  );
  const items = commentsState?.items ?? EMPTY_ITEMS;
  const activeIdx = Math.max(0, Math.min(items.length - 1, commentsState?.active ?? 0));
  const sliceStart = Math.max(0, Math.min(activeIdx, Math.max(0, items.length - 2)));
  const visible = items.slice(sliceStart, sliceStart + 2);

  const showLeft = studio.showTemperature || studio.showRhythm;
  const showRight = studio.showComments;
  if (!showLeft && !showRight) return null;

  const ecgDuration = studio.rhythmSpeed === 1 ? '3.4s' : studio.rhythmSpeed === 3 ? '1.4s' : '2.3s';
  const gridCls =
    showLeft && showRight ? `ly-widgets ${widthClass}` : `ly-widgets is-single ${widthClass}`;

  const onSeek = (sec: number) => {
    void rpc('player.seek', { pos: Math.max(0, sec) }).catch(() => {});
  };

  return (
    <div className={gridCls}>
      {showLeft && (
        <div className={emphasisFlash ? 'ly-wcard is-hot' : 'ly-wcard'}>
          <div className="ly-wcard__head">
            <span className="ly-wcard__dot" aria-hidden="true" />
            <span className="ly-wcard__title">
              {studio.showTemperature ? t('lyTempLabel') : 'LIVE'}
            </span>
            <span className="ly-wcard__meta">{rate.toFixed(2).replace(/\.00$/, '')}x</span>
          </div>
          {studio.showTemperature && (
            <div className="ly-wcard__metric">
              <span className="ly-wcard__big">{studio.temperature.toFixed(1)}°</span>
              <span className="ly-wcard__sub">
                {cuts ? `${t('sndCutsTitle')} · ${formatTime(cuts.totalSec)}` : studio.temperatureLabel || 'LIVE'}
              </span>
            </div>
          )}
          {studio.showRhythm && (
            <div
              className={playing ? 'ly-ecg is-playing' : 'ly-ecg'}
              style={{ ['--ly-ecg-dur' as string]: ecgDuration }}
              aria-hidden="true"
            >
              <svg viewBox="0 0 180 34" preserveAspectRatio="none" className="ly-ecg__svg">
                <path
                  className="ly-ecg__line"
                  d="M0 19 L28 19 L34 14 L40 24 L47 5 L55 30 L63 14 L69 19 L106 19 L112 13 L118 25 L125 6 L133 29 L140 15 L146 19 L180 19"
                />
              </svg>
            </div>
          )}
        </div>
      )}

      {showRight && (
        <div className="ly-wcard ly-wcard--comments">
          <button type="button" className="ly-wcard__head is-btn" onClick={onOpenComments}>
            <MessageCircleIcon size={11} />
            <span className="ly-wcard__title">{t('lyTabComments')}</span>
            <span className="ly-wcard__meta">{isLocal ? '0' : items.length}</span>
          </button>

          {isLocal || visible.length === 0 ? (
            <div className="ly-wc-empty">
              <p>{t('trLyricsTimedEmpty')}</p>
            </div>
          ) : (
            <div className="ly-wc-list">
              {visible.map((cUrn, i) => (
                <CommentMiniRow
                  key={cUrn}
                  commentUrn={cUrn}
                  active={sliceStart + i === activeIdx}
                  onSeek={onSeek}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
});
