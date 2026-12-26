import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { startVisibleRaf, useSlice } from '../core';
import { DownloadIcon, PauseIcon, PlayIcon, SparklesIcon, UploadIcon } from '../ui';
import { type LiveState, RemixAudioEngine } from './audioEngine';
import {
  CHANNELS,
  type ChannelId,
  clonePattern,
  type FxParams,
  PIANO_NOTES,
  type PresetId,
  REMIX_PRESETS,
  type StepPattern,
} from './presets';
import './RemixStudioPage.css';

const DEFAULT_PRESET = REMIX_PRESETS[0]!;

function defaultMuted(): Record<ChannelId, boolean> {
  return { kick: false, snare: false, hat: false, cowbell: false, bass: false, lead: false };
}

function defaultVolumes(): Record<ChannelId, number> {
  return {
    kick: 0.9,
    snare: 0.72,
    hat: 0.55,
    cowbell: 0.65,
    bass: 0.78,
    lead: 0.58,
  };
}

function fmtDur(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const RemixStudioPage = memo(function RemixStudioPage() {
  const currentTrack = useSlice('ui.player_track', (t) =>
    t?.urn ? { title: t.title, artist: t.artist, durationMs: t.durationMs } : null,
  );

  const engineRef = useRef<RemixAudioEngine | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const specCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [activePreset, setActivePreset] = useState<PresetId>(DEFAULT_PRESET.id);
  const [bpm, setBpm] = useState(DEFAULT_PRESET.bpm);
  const [swing, setSwing] = useState(DEFAULT_PRESET.swing);
  const [kickPitch, setKickPitch] = useState(DEFAULT_PRESET.kickPitch);
  const [patternSlot, setPatternSlot] = useState<'A' | 'B'>('A');
  const [patterns, setPatterns] = useState<Record<'A' | 'B', StepPattern>>(() => ({
    A: clonePattern(DEFAULT_PRESET.pattern),
    B: clonePattern(REMIX_PRESETS[1]!.pattern),
  }));
  const [melody, setMelody] = useState<Array<number | null>>(() => [...DEFAULT_PRESET.melody]);
  const [bassNotes, setBassNotes] = useState<Array<number | null>>(() => [...DEFAULT_PRESET.bassNotes]);
  const [muted, setMuted] = useState<Record<ChannelId, boolean>>(defaultMuted);
  const [volumes, setVolumes] = useState<Record<ChannelId, number>>(defaultVolumes);
  const [fx, setFx] = useState<FxParams>(() => ({ ...DEFAULT_PRESET.fx }));
  const [playing, setPlaying] = useState(false);
  const [step, setStep] = useState(-1);
  const [studioTab, setStudioTab] = useState<'rack' | 'piano'>('rack');
  const [trackInfo, setTrackInfo] = useState<{ name: string; duration: number; peaks: number[] } | null>(null);
  const [loadingFile, setLoadingFile] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  const activePattern = patterns[patternSlot];

  const liveState: LiveState = useMemo(
    () => ({
      bpm,
      swing,
      kickPitch,
      pattern: activePattern,
      melody,
      bassNotes,
      muted,
      volumes,
      fx,
    }),
    [bpm, swing, kickPitch, activePattern, melody, bassNotes, muted, volumes, fx],
  );

  // Lazy-create Web Audio engine once
  useEffect(() => {
    const engine = new RemixAudioEngine();
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Push live state changes into audio graph smoothly without restarting playback
  useEffect(() => {
    engineRef.current?.syncState(liveState);
  }, [liveState]);

  // Live spectrum visualizer via project's startVisibleRaf (zero raw rAF)
  useEffect(() => {
    if (!playing) return undefined;
    const freqData = new Uint8Array(64);
    let lastTs = 0;
    return startVisibleRaf((ts) => {
      if (ts - lastTs < 33) return;
      lastTs = ts;
      const canvas = specCanvasRef.current;
      const analyser = engineRef.current?.analyser;
      if (!canvas || !analyser) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      analyser.getByteFrequencyData(freqData);
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      const bars = 36;
      const gap = 3;
      const bw = Math.max(2, (w - gap * (bars - 1)) / bars);
      for (let i = 0; i < bars; i += 1) {
        const val = (freqData[i] ?? 0) / 255;
        const bh = Math.max(3, val * (h - 4));
        ctx.fillStyle = val > 0.68 ? '#ff5500' : `rgba(255,255,255,${(0.22 + val * 0.65).toFixed(2)})`;
        ctx.fillRect(i * (bw + gap), h - bh, bw, bh);
      }
    });
  }, [playing]);

  const applyPreset = useCallback(
    (id: PresetId) => {
      const preset = REMIX_PRESETS.find((p) => p.id === id);
      if (!preset) return;
      setActivePreset(preset.id);
      setBpm(preset.bpm);
      setSwing(preset.swing);
      setKickPitch(preset.kickPitch);
      setFx({ ...preset.fx });
      setPatterns((prev) => ({
        ...prev,
        [patternSlot]: clonePattern(preset.pattern),
      }));
      setMelody([...preset.melody]);
      setBassNotes([...preset.bassNotes]);
      setStatusMsg(`Применён стиль: ${preset.name} (${preset.tag})`);
    },
    [patternSlot],
  );

  const runAiAutoRemix = useCallback(() => {
    const pool = REMIX_PRESETS.filter((p) => p.id !== activePreset);
    const pick = pool[Math.floor(Math.random() * pool.length)] ?? DEFAULT_PRESET;
    const nextPat = clonePattern(pick.pattern);
    // Subtle procedural drum fill variation
    if (Math.random() > 0.4) nextPat.hat[15] = true;
    if (Math.random() > 0.5) nextPat.kick[13] = !nextPat.kick[13];
    const scaleNotes = [60, 62, 63, 65, 67, 68, 70, 72];
    const nextMelody: Array<number | null> = pick.melody.map((n, i) => {
      if (n !== null && Math.random() > 0.55) {
        return scaleNotes[Math.floor(Math.random() * scaleNotes.length)] ?? n;
      }
      if (n === null && i % 4 === 2 && Math.random() > 0.72) {
        return scaleNotes[Math.floor(Math.random() * scaleNotes.length)] ?? null;
      }
      return n;
    });
    const nextFx: FxParams = {
      ...pick.fx,
      playbackRate: Number(Math.max(0.74, Math.min(1.32, pick.fx.playbackRate + (Math.random() - 0.5) * 0.06)).toFixed(2)),
      reverb: Number(Math.max(0.05, Math.min(0.75, pick.fx.reverb + (Math.random() - 0.5) * 0.12)).toFixed(2)),
    };
    setActivePreset(pick.id);
    setBpm(pick.bpm);
    setSwing(pick.swing);
    setKickPitch(pick.kickPitch);
    setFx(nextFx);
    setPatterns((prev) => ({ ...prev, [patternSlot]: nextPat }));
    setMelody(nextMelody);
    setBassNotes([...pick.bassNotes]);
    setStatusMsg(`AI Авто-Ремикс: сгенерирована версия ${pick.name} • ${pick.bpm} BPM`);
  }, [activePreset, patternSlot]);

  const togglePlay = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (playing) {
      engine.stop();
      setPlaying(false);
      setStep(-1);
    } else {
      engine.start(liveState, (s) => setStep(s));
      setPlaying(true);
    }
  }, [playing, liveState]);

  const handleFile = useCallback(async (file: File | undefined) => {
    if (!file || !engineRef.current) return;
    setLoadingFile(true);
    setStatusMsg('Декодирую аудио...');
    try {
      const info = await engineRef.current.loadFile(file);
      setTrackInfo(info);
      setStatusMsg(`Загружен трек: ${info.name} (${fmtDur(info.duration)})`);
    } catch {
      setStatusMsg('Не удалось прочитать аудиофайл. Попробуй MP3, WAV или OGG.');
    } finally {
      setLoadingFile(false);
    }
  }, []);

  const handleExport = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine || exporting) return;
    setExporting(true);
    setStatusMsg('Рендерю микс в .WAV...');
    try {
      const blob = await engine.exportWav(liveState, 8);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const base = trackInfo?.name || 'soundcloud-remix';
      a.download = `${base}-${activePreset}-${bpm}bpm.wav`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      setStatusMsg(`Готово! Экспортирован WAV (${activePreset}, ${bpm} BPM).`);
    } catch {
      setStatusMsg('Ошибка при экспорте WAV.');
    } finally {
      setExporting(false);
    }
  }, [activePreset, bpm, exporting, liveState, trackInfo?.name]);

  const toggleStep = useCallback(
    (ch: ChannelId, idx: number) => {
      setPatterns((prev) => {
        const nextRow = [...prev[patternSlot][ch]];
        nextRow[idx] = !nextRow[idx];
        return {
          ...prev,
          [patternSlot]: { ...prev[patternSlot], [ch]: nextRow },
        };
      });
    },
    [patternSlot],
  );

  const togglePianoNote = useCallback(
    (stepIdx: number, midi: number) => {
      setMelody((prev) => {
        const next = [...prev];
        const turningOn = next[stepIdx] !== midi;
        next[stepIdx] = turningOn ? midi : null;
        if (turningOn) {
          engineRef.current?.previewNote(midi, 'lead');
          setPatterns((pp) => {
            const leadRow = [...pp[patternSlot].lead];
            leadRow[stepIdx] = true;
            return { ...pp, [patternSlot]: { ...pp[patternSlot], lead: leadRow } };
          });
        }
        return next;
      });
    },
    [patternSlot],
  );

  const updateFx = useCallback(<K extends keyof FxParams>(key: K, value: FxParams[K]) => {
    setFx((prev) => ({ ...prev, [key]: value }));
  }, []);

  const currentPresetMeta = REMIX_PRESETS.find((p) => p.id === activePreset) ?? DEFAULT_PRESET;

  return (
    <div
      className="sc-studio"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const file = e.dataTransfer.files?.[0];
        if (file) void handleFile(file);
      }}
    >
      {/* Top Transport Bar */}
      <header className="sc-studio__bar">
        <div className="sc-studio__brand">
          <h1 className="sc-studio__title">Ремикс Студия</h1>
          <span className="sc-studio__badge">FL MODE</span>
        </div>

        <div className="sc-studio__transport">
          <button
            type="button"
            className={playing ? 'sc-st-play is-on' : 'sc-st-play'}
            onClick={togglePlay}
            aria-label={playing ? 'Стоп' : 'Играть'}
          >
            {playing ? <PauseIcon size={16} /> : <PlayIcon size={16} />}
            <span>{playing ? 'Стоп' : 'Играть'}</span>
          </button>

          <label className="sc-st-bpm">
            <span>BPM</span>
            <input
              type="number"
              min={70}
              max={210}
              value={bpm}
              onChange={(e) => setBpm(Math.max(70, Math.min(210, Number(e.target.value) || 120)))}
            />
          </label>

          <div className="sc-st-seg" role="group" aria-label="Паттерн">
            {(['A', 'B'] as const).map((slot) => (
              <button
                key={slot}
                type="button"
                className={patternSlot === slot ? 'is-on' : ''}
                onClick={() => setPatternSlot(slot)}
              >
                {slot}
              </button>
            ))}
          </div>

          <button type="button" className="sc-st-btn" onClick={runAiAutoRemix}>
            <SparklesIcon size={14} />
            <span>AI Ремикс</span>
          </button>

          <button
            type="button"
            className="sc-st-btn is-primary"
            disabled={exporting}
            onClick={() => void handleExport()}
          >
            <DownloadIcon size={14} />
            <span>{exporting ? 'Рендер...' : 'Экспорт WAV'}</span>
          </button>
        </div>
      </header>

      {/* Track Loader + Waveform + Live Spectrum */}
      <section className="sc-studio__deck">
        <div className="sc-st-card sc-st-track">
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFile(f);
              e.target.value = '';
            }}
          />
          <div className="sc-st-track__top">
            <div className="sc-st-track__meta">
              <div className="sc-st-track__name">
                {trackInfo ? trackInfo.name : currentTrack ? `${currentTrack.artist} — ${currentTrack.title}` : 'Встроенный бит-проект (без аудиофайла)'}
              </div>
              <div className="sc-st-track__sub">
                {trackInfo
                  ? `Локальный файл • ${fmtDur(trackInfo.duration)} • перетащи другой MP3/WAV/OGG`
                  : 'Перетащи MP3/WAV/OGG или выбери файл, чтобы ремиксить его целиком с 8D, замедлением и битом'}
              </div>
            </div>
            <div className="sc-st-track__acts">
              <button
                type="button"
                className="sc-st-btn"
                disabled={loadingFile}
                onClick={() => fileInputRef.current?.click()}
              >
                <UploadIcon size={14} />
                <span>{loadingFile ? 'Загрузка...' : 'Выбрать файл'}</span>
              </button>
              {trackInfo && (
                <button
                  type="button"
                  className="sc-st-btn is-ghost"
                  onClick={() => {
                    engineRef.current?.clearTrack();
                    setTrackInfo(null);
                    setStatusMsg('Трек убран — играет встроенный бит.');
                  }}
                >
                  Сбросить
                </button>
              )}
            </div>
          </div>

          <div className="sc-st-wave" aria-hidden="true">
            {(trackInfo?.peaks ?? Array.from({ length: 72 }, (_, i) => 0.16 + Math.abs(Math.sin(i * 0.43)) * 0.56)).map(
              (peak, i) => (
                <span
                  key={i}
                  className={playing && Math.floor((step / 16) * 72) === i ? 'is-hot' : ''}
                  style={{ height: `${Math.max(12, Math.round(peak * 100))}%` }}
                />
              ),
            )}
          </div>
          {statusMsg && <div className="sc-st-status">{statusMsg}</div>}
        </div>

        <div className="sc-st-card sc-st-spec">
          <div className="sc-st-spec__head">
            <span>СПЕКТР</span>
            <span className="sc-st-spec__tag">{currentPresetMeta.name}</span>
          </div>
          <canvas ref={specCanvasRef} width={280} height={84} className="sc-st-spec__cv" />
          <div className="sc-st-spec__desc">{currentPresetMeta.desc}</div>
        </div>
      </section>

      {/* AI Genre Presets Grid (all 10 styles) */}
      <section className="sc-st-card sc-studio__presets">
        <div className="sc-st-section-head">
          <span>Стили ремикса (10 пресетов)</span>
          <span className="sc-st-muted">Нажми любой стиль — сразу настроит бит, мелодию и эффекты</span>
        </div>
        <div className="sc-st-preset-grid">
          {REMIX_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={activePreset === preset.id ? 'sc-st-preset is-active' : 'sc-st-preset'}
              onClick={() => applyPreset(preset.id)}
            >
              <div className="sc-st-preset__row">
                <span className="sc-st-preset__name">{preset.name}</span>
                <span className="sc-st-preset__tag">{preset.tag}</span>
              </div>
              <p className="sc-st-preset__desc">{preset.desc}</p>
            </button>
          ))}
        </div>
      </section>

      {/* FL Studio Channel Rack / Piano Roll + Effects Mixer */}
      <section className="sc-studio__work">
        <div className="sc-st-card sc-st-rack-card">
          <div className="sc-st-tabs">
            <button
              type="button"
              className={studioTab === 'rack' ? 'is-on' : ''}
              onClick={() => setStudioTab('rack')}
            >
              Channel Rack (16 шагов)
            </button>
            <button
              type="button"
              className={studioTab === 'piano' ? 'is-on' : ''}
              onClick={() => setStudioTab('piano')}
            >
              Piano Roll (Мелодия)
            </button>
          </div>

          {studioTab === 'rack' ? (
            <div className="sc-st-rack">
              {CHANNELS.map((ch) => (
                <div key={ch.id} className={muted[ch.id] ? 'sc-st-row is-muted' : 'sc-st-row'}>
                  <div className="sc-st-row__head">
                    <button
                      type="button"
                      className={muted[ch.id] ? 'sc-st-mute' : 'sc-st-mute is-on'}
                      title={muted[ch.id] ? 'Включить канал' : 'Выключить канал'}
                      onClick={() => setMuted((prev) => ({ ...prev, [ch.id]: !prev[ch.id] }))}
                    />
                    <span className="sc-st-row__label">{ch.label}</span>
                    <input
                      type="range"
                      className="sc-st-mini-vol"
                      min={0}
                      max={1}
                      step={0.02}
                      value={volumes[ch.id]}
                      onChange={(e) =>
                        setVolumes((prev) => ({ ...prev, [ch.id]: Number(e.target.value) }))
                      }
                    />
                  </div>
                  <div className="sc-st-steps">
                    {activePattern[ch.id].map((on, idx) => (
                      <button
                        key={idx}
                        type="button"
                        className={[
                          'sc-st-pad',
                          idx % 4 === 0 ? 'is-beat' : '',
                          on ? 'is-on' : '',
                          step === idx ? 'is-now' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        aria-label={`${ch.label} шаг ${idx + 1}`}
                        onClick={() => toggleStep(ch.id, idx)}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="sc-st-piano">
              {PIANO_NOTES.map((note) => (
                <div key={note.midi} className={note.black ? 'sc-st-prow is-black' : 'sc-st-prow'}>
                  <button
                    type="button"
                    className="sc-st-pkey"
                    onClick={() => engineRef.current?.previewNote(note.midi, 'lead')}
                  >
                    {note.label}
                  </button>
                  <div className="sc-st-psteps">
                    {melody.map((val, idx) => {
                      const active = val === note.midi;
                      return (
                        <button
                          key={idx}
                          type="button"
                          className={[
                            'sc-st-ppad',
                            idx % 4 === 0 ? 'is-beat' : '',
                            active ? 'is-on' : '',
                            step === idx ? 'is-now' : '',
                          ]
                            .filter(Boolean)
                            .join(' ')}
                          onClick={() => togglePianoNote(idx, note.midi)}
                        />
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Mixer / DSP Effects */}
        <aside className="sc-st-card sc-st-mixer">
          <div className="sc-st-section-head">
            <span>Микшер и эффекты</span>
          </div>

          <FxSlider
            label="Скорость / Питч"
            value={fx.playbackRate}
            display={`${fx.playbackRate.toFixed(2)}×`}
            min={0.55}
            max={1.55}
            step={0.01}
            onChange={(v) => updateFx('playbackRate', v)}
          />
          <FxSlider
            label="Перегруз (Drive)"
            value={fx.distortion}
            display={`${Math.round(fx.distortion * 100)}%`}
            min={0}
            max={1}
            step={0.01}
            onChange={(v) => updateFx('distortion', v)}
          />
          <FxSlider
            label="Реверберация"
            value={fx.reverb}
            display={`${Math.round(fx.reverb * 100)}%`}
            min={0}
            max={1}
            step={0.01}
            onChange={(v) => updateFx('reverb', v)}
          />
          <FxSlider
            label="Бас 808"
            value={fx.bassBoost}
            display={`${fx.bassBoost > 0 ? '+' : ''}${fx.bassBoost.toFixed(1)} dB`}
            min={-6}
            max={14}
            step={0.5}
            onChange={(v) => updateFx('bassBoost', v)}
          />
          <FxSlider
            label="Фильтр (LPF)"
            value={fx.filterHz}
            display={fx.filterHz >= 1000 ? `${(fx.filterHz / 1000).toFixed(1)} kHz` : `${Math.round(fx.filterHz)} Hz`}
            min={400}
            max={20000}
            step={100}
            onChange={(v) => updateFx('filterHz', v)}
          />
          <FxSlider
            label="8D Вращение"
            value={fx.pan8dHz}
            display={fx.pan8dHz < 0.02 ? 'Выкл' : `${fx.pan8dHz.toFixed(2)} Hz`}
            min={0}
            max={0.6}
            step={0.01}
            onChange={(v) => updateFx('pan8dHz', v)}
          />
          <FxSlider
            label="Клубный Чоппер"
            value={fx.chopper}
            display={`${Math.round(fx.chopper * 100)}%`}
            min={0}
            max={1}
            step={0.01}
            onChange={(v) => updateFx('chopper', v)}
          />
          <FxSlider
            label="Свинг"
            value={swing}
            display={`${Math.round(swing * 100)}%`}
            min={0}
            max={0.35}
            step={0.01}
            onChange={setSwing}
          />
          <FxSlider
            label="Громкость трека"
            value={fx.trackVol}
            display={`${Math.round(fx.trackVol * 100)}%`}
            min={0}
            max={1.2}
            step={0.02}
            onChange={(v) => updateFx('trackVol', v)}
          />
          <FxSlider
            label="Громкость бита"
            value={fx.beatVol}
            display={`${Math.round(fx.beatVol * 100)}%`}
            min={0}
            max={1.2}
            step={0.02}
            onChange={(v) => updateFx('beatVol', v)}
          />
        </aside>
      </section>
    </div>
  );
});

function FxSlider({
  label,
  value,
  display,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  display: string;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="sc-st-fx">
      <span className="sc-st-fx__top">
        <span>{label}</span>
        <span className="sc-st-fx__val">{display}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}
