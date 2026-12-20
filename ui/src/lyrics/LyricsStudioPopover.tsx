import { memo } from 'react';
import { useT } from '../i18n';
import { CloseIcon, RotateCcwIcon } from '../ui';
import {
  ACCENT_PRESETS,
  DEFAULT_STUDIO_PREFS,
  type LyricsStudioPrefs,
  updateStudioPrefs,
  writeStudioPrefs,
} from './studioPrefs';
import './LyricsStudioPopover.css';

export const LyricsStudioPopover = memo(function LyricsStudioPopover({
  prefs,
  onClose,
}: {
  prefs: LyricsStudioPrefs;
  onClose: () => void;
}) {
  const t = useT();

  return (
    <div
      className="ly-studio-pop"
      role="dialog"
      aria-label={t('lyStudioTitle')}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="ly-studio__head">
        <span className="ly-studio__title">{t('lyStudioTitle')}</span>
        <div className="ly-studio__head-acts">
          <button
            type="button"
            className="ly-studio__icon-btn"
            title={t('lyResetStudio')}
            aria-label={t('lyResetStudio')}
            onClick={() => writeStudioPrefs(DEFAULT_STUDIO_PREFS)}
          >
            <RotateCcwIcon size={13} />
          </button>
          <button
            type="button"
            className="ly-studio__icon-btn"
            title={t('close')}
            aria-label={t('close')}
            onClick={onClose}
          >
            <CloseIcon size={13} />
          </button>
        </div>
      </div>

      <div className="ly-studio__group">
        <span className="ly-studio__label">{t('lyColorLabel')}</span>
        <div className="ly-studio__swatches">
          {ACCENT_PRESETS.map((preset) => {
            const active = prefs.accentPreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                className={active ? 'ly-swatch is-active' : 'ly-swatch'}
                title={preset.labelRu}
                aria-label={preset.labelRu}
                aria-pressed={active}
                style={{ background: preset.hex }}
                onClick={() => updateStudioPrefs({ accentPreset: preset.id })}
              />
            );
          })}
          <label
            className={
              prefs.accentPreset === 'custom' ? 'ly-swatch is-custom is-active' : 'ly-swatch is-custom'
            }
            style={{ background: prefs.customColor }}
            title={t('sndFxCustom')}
          >
            <input
              type="color"
              value={prefs.customColor}
              onChange={(e) =>
                updateStudioPrefs({ accentPreset: 'custom', customColor: e.target.value })
              }
            />
          </label>
        </div>
      </div>

      <div className="ly-studio__group">
        <div className="ly-studio__row">
          <span className="ly-studio__label">{t('lyTempLabel')}</span>
          <span className="ly-studio__val">{prefs.temperature.toFixed(1)}°</span>
          <button
            type="button"
            role="switch"
            aria-checked={prefs.showTemperature}
            className={prefs.showTemperature ? 'ly-sw is-on' : 'ly-sw'}
            onClick={() => updateStudioPrefs({ showTemperature: !prefs.showTemperature })}
          >
            <span />
          </button>
        </div>
        {prefs.showTemperature && (
          <>
            <input
              type="range"
              className="ly-studio__range"
              min={35}
              max={42}
              step={0.1}
              value={prefs.temperature}
              onChange={(e) => updateStudioPrefs({ temperature: Number(e.target.value) })}
            />
            <input
              type="text"
              className="ly-studio__input"
              value={prefs.temperatureLabel}
              placeholder={t('lyTempSubLabel')}
              maxLength={28}
              onChange={(e) => updateStudioPrefs({ temperatureLabel: e.target.value })}
            />
          </>
        )}
      </div>

      <div className="ly-studio__group">
        <span className="ly-studio__label">{t('lyCustomWords')}</span>
        <input
          type="text"
          className="ly-studio__input"
          value={prefs.customWords}
          placeholder="болен, fire, ..."
          onChange={(e) => updateStudioPrefs({ customWords: e.target.value })}
        />
      </div>

      <div className="ly-studio__toggles">
        <div className="ly-studio__row">
          <span className="ly-studio__label">{t('lyShowBlackHole')}</span>
          <button
            type="button"
            role="switch"
            aria-checked={prefs.showBlackHole}
            className={prefs.showBlackHole ? 'ly-sw is-on' : 'ly-sw'}
            onClick={() => updateStudioPrefs({ showBlackHole: !prefs.showBlackHole })}
          >
            <span />
          </button>
        </div>
        <div className="ly-studio__row">
          <span className="ly-studio__label">{t('lyShowPlanets')}</span>
          <button
            type="button"
            role="switch"
            aria-checked={prefs.showPlanets}
            className={prefs.showPlanets ? 'ly-sw is-on' : 'ly-sw'}
            onClick={() => updateStudioPrefs({ showPlanets: !prefs.showPlanets })}
          >
            <span />
          </button>
        </div>
        <div className="ly-studio__row">
          <span className="ly-studio__label">{t('lyShowSnow')}</span>
          <button
            type="button"
            role="switch"
            aria-checked={prefs.showSnow}
            className={prefs.showSnow ? 'ly-sw is-on' : 'ly-sw'}
            onClick={() => updateStudioPrefs({ showSnow: !prefs.showSnow })}
          >
            <span />
          </button>
        </div>
        <div className="ly-studio__row">
          <span className="ly-studio__label">{t('lyShowRhythm')}</span>
          <button
            type="button"
            role="switch"
            aria-checked={prefs.showRhythm}
            className={prefs.showRhythm ? 'ly-sw is-on' : 'ly-sw'}
            onClick={() => updateStudioPrefs({ showRhythm: !prefs.showRhythm })}
          >
            <span />
          </button>
        </div>
        <div className="ly-studio__row">
          <span className="ly-studio__label">{t('lyShowComments')}</span>
          <button
            type="button"
            role="switch"
            aria-checked={prefs.showComments}
            className={prefs.showComments ? 'ly-sw is-on' : 'ly-sw'}
            onClick={() => updateStudioPrefs({ showComments: !prefs.showComments })}
          >
            <span />
          </button>
        </div>
        <div className="ly-studio__row">
          <span className="ly-studio__label">{t('lyEmphasis')}</span>
          <button
            type="button"
            role="switch"
            aria-checked={prefs.emphasisPopup}
            className={prefs.emphasisPopup ? 'ly-sw is-on' : 'ly-sw'}
            onClick={() => updateStudioPrefs({ emphasisPopup: !prefs.emphasisPopup })}
          >
            <span />
          </button>
        </div>
        <div className="ly-studio__row">
          <span className="ly-studio__label">{t('lyShowMotes')}</span>
          <button
            type="button"
            role="switch"
            aria-checked={prefs.showMotes}
            className={prefs.showMotes ? 'ly-sw is-on' : 'ly-sw'}
            onClick={() => updateStudioPrefs({ showMotes: !prefs.showMotes })}
          >
            <span />
          </button>
        </div>
      </div>

      {prefs.showRhythm && (
        <div className="ly-studio__group">
          <span className="ly-studio__label">{t('lyRhythmSpeed')}</span>
          <div className="ly-studio__seg">
            {([1, 2, 3] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                className={prefs.rhythmSpeed === lvl ? 'ly-seg-btn is-on' : 'ly-seg-btn'}
                onClick={() => updateStudioPrefs({ rhythmSpeed: lvl })}
              >
                {lvl === 1 ? '0.7x' : lvl === 2 ? '1x' : '1.6x'}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
});
