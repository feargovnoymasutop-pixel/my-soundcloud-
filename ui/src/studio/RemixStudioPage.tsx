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
const STEP_GROUPS = [0, 4, 8, 12] as const;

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

  useEffect(() => {
    const engine = new RemixAudioEngine();
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.syncState(liveState);
  }, [liveState]);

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
      const bars = 32;
      const gap = 2;
      const bw = Math.max(2, (w - gap * (bars - 1)) / bars);
      for (let i = 0; i < bars; i += 1) {
        const val = (freqData[i] ?? 0) / 255;
        const bh = Math.max(2, val * (h - 2));
        ctx.fillStyle = val > 0.66 ? '#ff5500' : `rgba(255,255,255,${(0.24 + val * 0.62).toFixed(2)})`;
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
      setStatusMsg(`${preset.name} • ${preset.bpm} BPM`);
    },
    [patternSlot],
  );

  const runAiAutoRemix = useCallback(() => {
    const pool = REMIX_PRESETS.filter((p) => p.id !== activePreset);
    const pick = pool[Math.floor(Math.random() * pool.length)] ?? DEFAULT_PRESET;
    const nextPat = clonePattern(pick.pattern);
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
    setStatusMsg(`AI → ${pick.name} • ${pick.bpm} BPM`);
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
      setStatusMsg(`${info.name} • ${fmtDur(info.duration)}`);
    } catch {
      setStatusMsg('Ошибка чтения файла — выбери MP3, WAV или OGG');
    } finally {
      setLoadingFile(false);
    }
  }, []);

  const handleExport = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine || exporting) return;
    setExporting(true);
    setStatusMsg('Рендер WAV...');
    try {
      const blob = await engine.exportWav(liveState, 8);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const base = trackInfo?.name || 'soundcloud-remix';
      a.download = `${base}-${activePreset}-${bpm}bpm.wav`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      setStatusMsg(`Сохранено: ${base}-${activePreset}.wav`);
    } catch {
      setStatusMsg('Ошибка при экспорте WAV');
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

  const clearPattern = useCallback(() => {
    setPatterns((prev) => ({
      ...prev,
      [patternSlot]: {
        kick: Array<boolean>(16).fill(false),
        snare: Array<boolean>(16).fill(false),
        hat: Array<boolean>(16).fill(false),
        cowbell: Array<boolean>(16).fill(false),
        bass: Array<boolean>(16).fill(false),
        lead: Array<boolean>(16).fill(false),
      },
    }));
    setStatusMsg(`Паттерн ${patternSlot} очищен`);
  }, [patternSlot]);

  const updateFx = useCallback(<K extends keyof FxParams>(key: K, value: FxParams[K]) => {
    setFx((prev) => ({ ...prev, [key]: value }));
  }, []);

  const currentPresetMeta = REMIX_PRESETS.find((p) => p.id === activePreset) ?? DEFAULT_PRESET;
  const waveBars = trackInfo?.peaks ?? Array.from({ length: 84 }, (_, i) => 0.14 + Math.abs(Math.sin(i * 0.37)) * 0.62);

  return (
    <div
      className="daw"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const file = e.dataTransfer.files?.[0];
        if (file) void handleFile(file);
      }}
    >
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

      {/* 1. Unified Hardware Transport Bar */}
      <header className="daw__transport">
        <div className="daw__tgroup">
          <button
            type="button"
            className={playing ? 'daw-play is-on' : 'daw-play'}
            onClick={togglePlay}
            aria-pressed={playing}
            aria-label={playing ? 'Остановить' : 'Воспроизвести'}
          >
            {playing ? <PauseIcon size={14} /> : <PlayIcon size={14} />}
            <span>{playing ? 'Стоп' : 'Играть'}</span>
          </button>

          <div className="daw-readout" aria-label="Темп BPM">
            <span className="daw-readout__k">BPM</span>
            <input
              type="number"
              min={70}
              max={210}
              value={bpm}
              onChange={(e) => setBpm(Math.max(70, Math.min(210, Number(e.target.value) || 120)))}
            />
          </div>

          <div className="daw-seg" role="group" aria-label="Паттерн">
            {(['A', 'B'] as const).map((slot) => (
              <button
                key={slot}
                type="button"
                aria-pressed={patternSlot === slot}
                className={patternSlot === slot ? 'is-on' : ''}
                onClick={() => setPatternSlot(slot)}
              >
                {slot}
              </button>
            ))}
          </div>

          <span className="daw-track-pill" title={trackInfo ? trackInfo.name : currentTrack?.title ?? ''}>
            {trackInfo
              ? `${trackInfo.name} · ${fmtDur(trackInfo.duration)}`
              : currentTrack
                ? `${currentTrack.artist} — ${currentTrack.title}`
                : 'Демо-луп (FL Synth)'}
          </span>
        </div>

        <div className="daw__tgroup">
          <button
            type="button"
            className="daw-btn"
            disabled={loadingFile}
            onClick={() => fileInputRef.current?.click()}
          >
            <UploadIcon size={13} />
            <span>{loadingFile ? 'Загрузка…' : 'Аудиофайл'}</span>
          </button>

          {trackInfo && (
            <button
              type="button"
              className="daw-btn is-quiet"
              onClick={() => {
                engineRef.current?.clearTrack();
                setTrackInfo(null);
                setStatusMsg('Файл убран');
              }}
            >
              Сброс
            </button>
          )}

          <button type="button" className="daw-btn" onClick={runAiAutoRemix}>
            <SparklesIcon size={13} />
            <span>AI Ремикс</span>
          </button>

          <button
            type="button"
            className="daw-btn is-accent"
            disabled={exporting}
            onClick={() => void handleExport()}
          >
            <DownloadIcon size={13} />
            <span>{exporting ? 'Рендер…' : 'Экспорт WAV'}</span>
          </button>
        </div>
      </header>

      {/* 2. Waveform + Live Spectrum Strip */}
      <section className="daw__meter-strip">
        <div className="daw-wave" aria-hidden="true">
          {waveBars.map((peak, i) => {
            const active = playing && Math.floor((step / 16) * waveBars.length) === i;
            const past = playing && i < Math.floor((step / 16) * waveBars.length);
            return (
              <span
                key={i}
                className={active ? 'is-now' : past ? 'is-past' : ''}
                style={{ height: `${Math.max(14, Math.round(peak * 100))}%` }}
              />
            );
          })}
        </div>
        <canvas ref={specCanvasRef} width={220} height={46} className="daw-spec" aria-hidden="true" />
      </section>

      {/* 3. Single-row Style Preset Strip (all 10 styles without bulky card bloat) */}
      <section className="daw__styles" aria-label="Стили ремикса">
        <div className="daw-strip" role="tablist">
          {REMIX_PRESETS.map((preset) => {
            const active = activePreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={active ? 'daw-style is-active' : 'daw-style'}
                onClick={() => applyPreset(preset.id)}
              >
                <span>{preset.name}</span>
                <span className="daw-style__tag">{preset.tag}</span>
              </button>
            );
          })}
        </div>
        <div className="daw__recipe">
          <span>{currentPresetMeta.desc}</span>
          {statusMsg && <span className="daw__status">{statusMsg}</span>}
        </div>
      </section>

      {/* 4. Main DAW Console: Channel Rack / Piano Roll (left) + FX Strip (right) */}
      <section className="daw__console">
        <div className="daw-deck">
          <div className="daw-deck__head">
            <div className="daw-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={studioTab === 'rack'}
                className={studioTab === 'rack' ? 'is-on' : ''}
                onClick={() => setStudioTab('rack')}
              >
                Channel Rack
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={studioTab === 'piano'}
                className={studioTab === 'piano' ? 'is-on' : ''}
                onClick={() => setStudioTab('piano')}
              >
                Piano Roll
              </button>
            </div>
            <div className="daw-deck__tools">
              <label className="daw-inline-ctrl">
                <span>Swing</span>
                <span className="daw-mono">{Math.round(swing * 100)}%</span>
                <input
                  type="range"
                  min={0}
                  max={0.35}
                  step={0.01}
                  value={swing}
                  onChange={(e) => setSwing(Number(e.target.value))}
                />
              </label>
              <button type="button" className="daw-link-btn" onClick={clearPattern}>
                Очистить
              </button>
            </div>
          </div>

          {studioTab === 'rack' ? (
            <div className="daw-rack">
              {/* Beat Ruler */}
              <div className="daw-ruler" aria-hidden="true">
                <div className="daw-ruler__spacer" />
                <div className="daw-ruler__beats">
                  {STEP_GROUPS.map((g) => (
                    <span key={g}>{`BAR ${g / 4 + 1}`}</span>
                  ))}
                </div>
              </div>

              {CHANNELS.map((ch) => (
                <div key={ch.id} className={muted[ch.id] ? 'daw-row is-muted' : 'daw-row'}>
                  <div className="daw-chan">
                    <button
                      type="button"
                      className={muted[ch.id] ? 'daw-mute' : 'daw-mute is-on'}
                      aria-pressed={!muted[ch.id]}
                      aria-label={muted[ch.id] ? `Включить ${ch.label}` : `Заглушить ${ch.label}`}
                      onClick={() => setMuted((prev) => ({ ...prev, [ch.id]: !prev[ch.id] }))}
                    />
                    <span className="daw-chan__code">{ch.short}</span>
                    <span className="daw-chan__name">{ch.label}</span>
                    <input
                      type="range"
                      className="daw-chan__vol"
                      aria-label={`Громкость ${ch.label}`}
                      min={0}
                      max={1}
                      step={0.02}
                      value={volumes[ch.id]}
                      onChange={(e) =>
                        setVolumes((prev) => ({ ...prev, [ch.id]: Number(e.target.value) }))
                      }
                    />
                  </div>

                  <div className="daw-groups">
                    {STEP_GROUPS.map((startIdx) => (
                      <div key={startIdx} className="daw-grp">
                        {[0, 1, 2, 3].map((off) => {
                          const idx = startIdx + off;
                          const on = activePattern[ch.id][idx];
                          const isNow = step === idx;
                          return (
                            <button
                              key={idx}
                              type="button"
                              aria-pressed={on}
                              aria-label={`${ch.label} шаг ${idx + 1}`}
                              className={[
                                'daw-pad',
                                off === 0 ? 'is-downbeat' : '',
                                on ? 'is-on' : '',
                                isNow ? 'is-now' : '',
                              ]
                                .filter(Boolean)
                                .join(' ')}
                              onClick={() => toggleStep(ch.id, idx)}
                            />
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="daw-piano">
              {PIANO_NOTES.map((note) => (
                <div key={note.midi} className={note.black ? 'daw-prow is-black' : 'daw-prow'}>
                  <button
                    type="button"
                    className="daw-pkey"
                    onClick={() => engineRef.current?.previewNote(note.midi, 'lead')}
                  >
                    {note.label}
                  </button>
                  <div className="daw-psteps">
                    {melody.map((val, idx) => {
                      const active = val === note.midi;
                      return (
                        <button
                          key={idx}
                          type="button"
                          aria-pressed={active}
                          aria-label={`${note.label} шаг ${idx + 1}`}
                          className={[
                            'daw-ppad',
                            idx % 4 === 0 ? 'is-downbeat' : '',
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

        {/* Right: Hairline Master FX Rack */}
        <aside className="daw-fx" aria-label="Мастер эффекты">
          <div className="daw-fx__head">
            <span>Эффекты</span>
            <span className="daw-mono">{currentPresetMeta.name}</span>
          </div>

          <FxParam
            label="Скорость / Питч"
            value={fx.playbackRate}
            display={`${fx.playbackRate.toFixed(2)}×`}
            min={0.55}
            max={1.55}
            step={0.01}
            onChange={(v) => updateFx('playbackRate', v)}
          />
          <FxParam
            label="Перегруз"
            value={fx.distortion}
            display={`${Math.round(fx.distortion * 100)}%`}
            min={0}
            max={1}
            step={0.01}
            onChange={(v) => updateFx('distortion', v)}
          />
          <FxParam
            label="Реверб"
            value={fx.reverb}
            display={`${Math.round(fx.reverb * 100)}%`}
            min={0}
            max={1}
            step={0.01}
            onChange={(v) => updateFx('reverb', v)}
          />
          <FxParam
            label="Бас 808"
            value={fx.bassBoost}
            display={`${fx.bassBoost > 0 ? '+' : ''}${fx.bassBoost.toFixed(1)} dB`}
            min={-6}
            max={14}
            step={0.5}
            onChange={(v) => updateFx('bassBoost', v)}
          />
          <FxParam
            label="Фильтр LPF"
            value={fx.filterHz}
            display={fx.filterHz >= 1000 ? `${(fx.filterHz / 1000).toFixed(1)} kHz` : `${Math.round(fx.filterHz)} Hz`}
            min={400}
            max={20000}
            step={100}
            onChange={(v) => updateFx('filterHz', v)}
          />
          <FxParam
            label="8D Вращение"
            value={fx.pan8dHz}
            display={fx.pan8dHz < 0.02 ? 'Выкл' : `${fx.pan8dHz.toFixed(2)} Hz`}
            min={0}
            max={0.6}
            step={0.01}
            onChange={(v) => updateFx('pan8dHz', v)}
          />
          <FxParam
            label="Чоппер"
            value={fx.chopper}
            display={`${Math.round(fx.chopper * 100)}%`}
            min={0}
            max={1}
            step={0.01}
            onChange={(v) => updateFx('chopper', v)}
          />

          <div className="daw-fx__sep" />

          <div className="daw-fx__pair">
            <FxParam
              label="Трек"
              value={fx.trackVol}
              display={`${Math.round(fx.trackVol * 100)}%`}
              min={0}
              max={1.2}
              step={0.02}
              onChange={(v) => updateFx('trackVol', v)}
            />
            <FxParam
              label="Бит"
              value={fx.beatVol}
              display={`${Math.round(fx.beatVol * 100)}%`}
              min={0}
              max={1.2}
              step={0.02}
              onChange={(v) => updateFx('beatVol', v)}
            />
          </div>
        </aside>
      </section>
    </div>
  );
});

function FxParam({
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
    <label className="daw-param">
      <span className="daw-param__row">
        <span>{label}</span>
        <span className="daw-mono">{display}</span>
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
