import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { startVisibleRaf, useSlice } from '../core';
import { DownloadIcon, PauseIcon, PlayIcon, SparklesIcon, UploadIcon } from '../ui';
import { type LiveState, RemixAudioEngine } from './audioEngine';
import {
  BROWSER_ITEMS,
  type BrowserItem,
  CHANNELS,
  type ChannelId,
  clonePattern,
  defaultVelocities,
  emptyPattern,
  type FxParams,
  MIXER_INSERT_SLOTS,
  type PatternSlot,
  PIANO_NOTES,
  type PresetId,
  REMIX_PRESETS,
  type StepPattern,
  SYNTH_ENGINES,
  type SynthEngineId,
  type VelocityMap,
} from './presets';
import './RemixStudioPage.css';

type StudioModule = 'rack' | 'piano' | 'playlist' | 'mixer';

const DEFAULT_PRESET = REMIX_PRESETS[0]!;
const STEP_GROUPS = [0, 4, 8, 12] as const;
const BAR_INDICES = [0, 1, 2, 3, 4, 5, 6, 7] as const;

function defaultMuted(): Record<ChannelId, boolean> {
  return { kick: false, sub808: false, snare: false, hat: false, cowbell: false, bass: false, lead: false, fx: false };
}

function defaultVolumes(): Record<ChannelId, number> {
  return Object.fromEntries(CHANNELS.map((c) => [c.id, c.defaultVol])) as Record<ChannelId, number>;
}

function defaultPans(): Record<ChannelId, number> {
  return Object.fromEntries(CHANNELS.map((c) => [c.id, c.defaultPan])) as Record<ChannelId, number>;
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
  const meterRefs = useRef<Partial<Record<ChannelId, HTMLDivElement | null>>>({});

  const [browserOpen, setBrowserOpen] = useState(true);
  const [browserQuery, setBrowserQuery] = useState('');
  const [module, setModule] = useState<StudioModule>('rack');
  const [mode, setMode] = useState<'pat' | 'song'>('song');
  const [activePreset, setActivePreset] = useState<PresetId>(DEFAULT_PRESET.id);
  const [leadEngine, setLeadEngine] = useState<SynthEngineId>(DEFAULT_PRESET.leadEngine);
  const [bpm, setBpm] = useState(DEFAULT_PRESET.bpm);
  const [swing, setSwing] = useState(DEFAULT_PRESET.swing);
  const [kickPitch, setKickPitch] = useState(DEFAULT_PRESET.kickPitch);
  const [activeSlot, setActiveSlot] = useState<PatternSlot>('A');
  const [patterns, setPatterns] = useState<Record<PatternSlot, StepPattern>>(() => {
    const patB = clonePattern(DEFAULT_PRESET.pattern);
    patB.hat = patB.hat.map((_, i) => i % 2 === 0 || i === 15);
    patB.cowbell = Array<boolean>(16).fill(false);
    const patC = clonePattern(REMIX_PRESETS[1]!.pattern);
    return {
      A: clonePattern(DEFAULT_PRESET.pattern),
      B: patB,
      C: patC,
    };
  });
  const [playlist, setPlaylist] = useState<Array<PatternSlot | null>>(['B', 'B', 'A', 'A', 'C', 'C', 'A', 'A']);
  const [automationFilter, setAutomationFilter] = useState<number[]>([0.32, 0.58, 1, 1, 0.85, 0.65, 1, 1]);
  const [velocities, setVelocities] = useState<VelocityMap>(defaultVelocities);
  const [melody, setMelody] = useState<Array<number | null>>(() => [...DEFAULT_PRESET.melody]);
  const [bassNotes, setBassNotes] = useState<Array<number | null>>(() => [...DEFAULT_PRESET.bassNotes]);
  const [muted, setMuted] = useState<Record<ChannelId, boolean>>(defaultMuted);
  const [solo, setSolo] = useState<ChannelId | null>(null);
  const [volumes, setVolumes] = useState<Record<ChannelId, number>>(defaultVolumes);
  const [pans, setPans] = useState<Record<ChannelId, number>>(defaultPans);
  const [fx, setFx] = useState<FxParams>(() => ({ ...DEFAULT_PRESET.fx }));
  const [playing, setPlaying] = useState(false);
  const [step, setStep] = useState(-1);
  const [bar, setBar] = useState(0);
  const [trackInfo, setTrackInfo] = useState<{ name: string; duration: number; peaks: number[] } | null>(null);
  const [loadingFile, setLoadingFile] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [hint, setHint] = useState('Готово · Alt+F8 Браузер · F5 Плейлист · F6 Каналы · F7 Пиано · F9 Микшер');

  const activePattern = patterns[activeSlot];

  const liveState: LiveState = useMemo(
    () => ({
      bpm,
      swing,
      kickPitch,
      leadEngine,
      mode,
      activeSlot,
      patterns,
      playlist,
      automationFilter,
      velocities,
      melody,
      bassNotes,
      muted,
      solo,
      volumes,
      pans,
      fx,
    }),
    [
      bpm,
      swing,
      kickPitch,
      leadEngine,
      mode,
      activeSlot,
      patterns,
      playlist,
      automationFilter,
      velocities,
      melody,
      bassNotes,
      muted,
      solo,
      volumes,
      pans,
      fx,
    ],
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

  // Keyboard shortcuts matching FL Studio
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return;
      if (e.altKey && e.code === 'F8') {
        e.preventDefault();
        setBrowserOpen((v) => !v);
      } else if (e.code === 'F5') {
        e.preventDefault();
        setModule('playlist');
      } else if (e.code === 'F6') {
        e.preventDefault();
        setModule('rack');
      } else if (e.code === 'F7') {
        e.preventDefault();
        setModule('piano');
      } else if (e.code === 'F9') {
        e.preventDefault();
        setModule('mixer');
      } else if (e.code === 'Space') {
        e.preventDefault();
        const engine = engineRef.current;
        if (!engine) return;
        setPlaying((prev) => {
          if (prev) {
            engine.stop();
            setStep(-1);
            return false;
          }
          engine.start(liveState, (s, b) => {
            setStep(s);
            setBar(b);
          });
          return true;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [liveState]);

  // Live spectrum + mixer peak meters via shared visible RAF
  useEffect(() => {
    const freqData = new Uint8Array(64);
    let lastTs = 0;
    return startVisibleRaf((ts) => {
      if (ts - lastTs < 33) return;
      lastTs = ts;
      const engine = engineRef.current;
      if (!engine) return;

      // Update channel peak meters smoothly
      for (const ch of CHANNELS) {
        const cur = engine.channelPeaks[ch.id] ?? 0;
        const next = Math.max(0, cur * 0.84);
        engine.channelPeaks[ch.id] = next;
        const el = meterRefs.current[ch.id];
        if (el) el.style.height = `${Math.round(next * 100)}%`;
      }

      if (!playing) return;
      const canvas = specCanvasRef.current;
      const analyser = engine.analyser;
      if (!canvas || !analyser) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      analyser.getByteFrequencyData(freqData);
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      const bars = 40;
      const gap = 2;
      const bw = Math.max(2, (w - gap * (bars - 1)) / bars);
      for (let i = 0; i < bars; i += 1) {
        const val = (freqData[i] ?? 0) / 255;
        const bh = Math.max(2, val * (h - 2));
        ctx.fillStyle = val > 0.68 ? '#ff5500' : val > 0.42 ? 'rgba(255,140,70,0.85)' : 'rgba(255,255,255,0.28)';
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
      setLeadEngine(preset.leadEngine);
      setFx({ ...preset.fx });
      setPatterns((prev) => ({
        ...prev,
        [activeSlot]: clonePattern(preset.pattern),
      }));
      setMelody([...preset.melody]);
      setBassNotes([...preset.bassNotes]);
      setHint(`Пресет: ${preset.name} · ${preset.bpm} BPM · Движок ${preset.leadEngine}`);
    },
    [activeSlot],
  );

  const runAiAutoRemix = useCallback(() => {
    const pool = REMIX_PRESETS.filter((p) => p.id !== activePreset);
    const pick = pool[Math.floor(Math.random() * pool.length)] ?? DEFAULT_PRESET;
    const nextPat = clonePattern(pick.pattern);
    if (Math.random() > 0.35) nextPat.hat[15] = true;
    if (Math.random() > 0.45) nextPat.kick[13] = !nextPat.kick[13];
    nextPat.fx[0] = true;
    const scaleNotes = [60, 62, 64, 65, 67, 69, 71, 72];
    const nextMelody = pick.melody.map((n, i) => {
      if (n !== null && Math.random() > 0.5) return scaleNotes[Math.floor(Math.random() * scaleNotes.length)] ?? n;
      if (n === null && i % 4 === 2 && Math.random() > 0.72) return scaleNotes[Math.floor(Math.random() * scaleNotes.length)] ?? null;
      return n;
    });
    setActivePreset(pick.id);
    setBpm(pick.bpm);
    setSwing(pick.swing);
    setKickPitch(pick.kickPitch);
    setLeadEngine(pick.leadEngine);
    setFx({
      ...pick.fx,
      soundgoodizer: Number(Math.max(0.45, Math.min(0.95, pick.fx.soundgoodizer + (Math.random() - 0.5) * 0.14)).toFixed(2)),
      distortion: Number(Math.max(0.05, Math.min(0.88, pick.fx.distortion + (Math.random() - 0.5) * 0.12)).toFixed(2)),
    });
    setPatterns((prev) => ({ ...prev, [activeSlot]: nextPat }));
    setMelody(nextMelody);
    setBassNotes([...pick.bassNotes]);
    setHint(`AI Ремикс → ${pick.name} · ${pick.bpm} BPM`);
  }, [activePreset, activeSlot]);

  const togglePlay = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (playing) {
      engine.stop();
      setPlaying(false);
      setStep(-1);
    } else {
      engine.start(liveState, (s, b) => {
        setStep(s);
        setBar(b);
      });
      setPlaying(true);
    }
  }, [playing, liveState]);

  const handleFile = useCallback(async (file: File | undefined) => {
    if (!file || !engineRef.current) return;
    setLoadingFile(true);
    setHint('Декодирование аудиофайла...');
    try {
      const info = await engineRef.current.loadFile(file);
      setTrackInfo(info);
      setHint(`Загружен: ${info.name} · ${fmtDur(info.duration)}`);
    } catch {
      setHint('Ошибка чтения файла — выбери MP3, WAV или OGG');
    } finally {
      setLoadingFile(false);
    }
  }, []);

  const handleExport = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine || exporting) return;
    setExporting(true);
    setHint('Рендер WAV через OfflineAudioContext...');
    try {
      const blob = await engine.exportWav(liveState, 8);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const base = trackInfo?.name || 'soundcloud-remix';
      a.download = `${base}-${activePreset}-${bpm}bpm.wav`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      setHint(`Готово: ${base}-${activePreset}-${bpm}bpm.wav`);
    } catch {
      setHint('Ошибка экспорта WAV');
    } finally {
      setExporting(false);
    }
  }, [activePreset, bpm, exporting, liveState, trackInfo?.name]);

  const toggleStep = useCallback(
    (ch: ChannelId, idx: number) => {
      setPatterns((prev) => {
        const nextRow = [...prev[activeSlot][ch]];
        nextRow[idx] = !nextRow[idx];
        return {
          ...prev,
          [activeSlot]: { ...prev[activeSlot], [ch]: nextRow },
        };
      });
      if (!activePattern[ch][idx]) {
        engineRef.current?.previewNote(melody[idx] ?? 64, ch);
      }
    },
    [activePattern, activeSlot, melody],
  );

  const togglePianoNote = useCallback(
    (stepIdx: number, midi: number) => {
      setMelody((prev) => {
        const next = [...prev];
        const turningOn = next[stepIdx] !== midi;
        next[stepIdx] = turningOn ? midi : null;
        if (turningOn) {
          engineRef.current?.previewNote(midi, 'lead', leadEngine);
          setPatterns((pp) => {
            const leadRow = [...pp[activeSlot].lead];
            leadRow[stepIdx] = true;
            return { ...pp, [activeSlot]: { ...pp[activeSlot], lead: leadRow } };
          });
        }
        return next;
      });
    },
    [activeSlot, leadEngine],
  );

  const cyclePlaylistBar = useCallback((idx: number) => {
    setPlaylist((prev) => {
      const next = [...prev];
      const cur = next[idx];
      next[idx] = cur === null ? 'A' : cur === 'A' ? 'B' : cur === 'B' ? 'C' : null;
      return next;
    });
    setHint(`Плейлист: такт ${idx + 1} обновлён`);
  }, []);

  const updateFx = useCallback(<K extends keyof FxParams>(key: K, value: FxParams[K], label?: string) => {
    setFx((prev) => ({ ...prev, [key]: value }));
    if (label) setHint(label);
  }, []);

  const filteredBrowser = useMemo(() => {
    const q = browserQuery.trim().toLowerCase();
    const presetsAsItems: BrowserItem[] = REMIX_PRESETS.map((p) => ({
      id: `p-${p.id}`,
      group: 'presets',
      name: p.name,
      meta: p.tag,
      presetId: p.id,
    }));
    const all: BrowserItem[] = [...presetsAsItems, ...BROWSER_ITEMS];
    return q ? all.filter((item) => item.name.toLowerCase().includes(q) || item.meta.toLowerCase().includes(q)) : all;
  }, [browserQuery]);

  const waveBars = trackInfo?.peaks ?? Array.from({ length: 84 }, (_, i) => 0.16 + Math.abs(Math.sin(i * 0.42)) * 0.66);

  return (
    <div
      className="fls"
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

      {/* Top FL Studio Toolbar */}
      <header className="fls__toolbar">
        <div className="fls__tgroup">
          <div className="fls-seg" role="group" aria-label="Режим PAT / SONG">
            {(['pat', 'song'] as const).map((m) => (
              <button
                key={m}
                type="button"
                className={mode === m ? 'is-on' : ''}
                aria-pressed={mode === m}
                onMouseEnter={() => setHint(m === 'pat' ? 'PAT — зациклить текущий паттерн' : 'SONG — играть весь 8-тактовый плейлист')}
                onClick={() => setMode(m)}
              >
                {m.toUpperCase()}
              </button>
            ))}
          </div>

          <button
            type="button"
            className={playing ? 'fls-play is-on' : 'fls-play'}
            onClick={togglePlay}
            onMouseEnter={() => setHint('Space — Play / Stop')}
            aria-pressed={playing}
          >
            {playing ? <PauseIcon size={13} /> : <PlayIcon size={13} />}
            <span>{playing ? 'Стоп' : 'Играть'}</span>
          </button>

          <div className="fls-clock" onMouseEnter={() => setHint('Позиция: Такт : Шаг (1/16)')}>
            <span>{String(bar + 1).padStart(2, '0')}</span>
            <span className="fls-clock__sep">:</span>
            <span>{String(step >= 0 ? step + 1 : 1).padStart(2, '0')}</span>
          </div>

          <label className="fls-bpm" onMouseEnter={() => setHint('Темп проекта (BPM: 70–210)')}>
            <span>BPM</span>
            <input
              type="number"
              min={70}
              max={210}
              value={bpm}
              onChange={(e) => setBpm(Math.max(70, Math.min(210, Number(e.target.value) || 140)))}
            />
          </label>

          <div className="fls-seg" role="group" aria-label="Паттерны A/B/C">
            {(['A', 'B', 'C'] as const).map((slot) => (
              <button
                key={slot}
                type="button"
                className={activeSlot === slot ? 'is-on' : ''}
                aria-pressed={activeSlot === slot}
                onClick={() => {
                  setActiveSlot(slot);
                  setHint(`Активный паттерн: ${slot}`);
                }}
              >
                {slot}
              </button>
            ))}
          </div>
        </div>

        {/* 5-Module Switcher */}
        <nav className="fls__modules" aria-label="Модули студии">
          <button
            type="button"
            className={browserOpen ? 'is-on' : ''}
            onClick={() => setBrowserOpen((v) => !v)}
            onMouseEnter={() => setHint('Browser (Alt+F8) — библиотека пресетов, синтов и семплов')}
          >
            Browser <kbd>Alt+F8</kbd>
          </button>
          <button
            type="button"
            className={module === 'playlist' ? 'is-on' : ''}
            onClick={() => setModule('playlist')}
            onMouseEnter={() => setHint('Playlist (F5) — 8-тактовая аранжировка, Audio & Automation Clips')}
          >
            Playlist <kbd>F5</kbd>
          </button>
          <button
            type="button"
            className={module === 'rack' ? 'is-on' : ''}
            onClick={() => setModule('rack')}
            onMouseEnter={() => setHint('Channel Rack (F6) — 8-канальный секвенсор 1/16')}
          >
            Rack <kbd>F6</kbd>
          </button>
          <button
            type="button"
            className={module === 'piano' ? 'is-on' : ''}
            onClick={() => setModule('piano')}
            onMouseEnter={() => setHint('Piano Roll (F7) — нотная сетка и Velocity контроллер')}
          >
            Piano <kbd>F7</kbd>
          </button>
          <button
            type="button"
            className={module === 'mixer' ? 'is-on' : ''}
            onClick={() => setModule('mixer')}
            onMouseEnter={() => setHint('Mixer (F9) — 8 каналов, Master, 10 слотов Insert FX, 3-band EQ')}
          >
            Mixer <kbd>F9</kbd>
          </button>
        </nav>

        <div className="fls__tgroup">
          <button
            type="button"
            className="fls-btn"
            disabled={loadingFile}
            onClick={() => fileInputRef.current?.click()}
            onMouseEnter={() => setHint('Загрузить локальный MP3/WAV/OGG в Audio Clip')}
          >
            <UploadIcon size={12} />
            <span>{loadingFile ? '…' : 'Трек'}</span>
          </button>
          <button
            type="button"
            className="fls-btn"
            onClick={runAiAutoRemix}
            onMouseEnter={() => setHint('AI Ремикс — сгенерировать новый стиль, рисунок и мастеринг')}
          >
            <SparklesIcon size={12} />
            <span>AI</span>
          </button>
          <button
            type="button"
            className="fls-btn is-accent"
            disabled={exporting}
            onClick={() => void handleExport()}
            onMouseEnter={() => setHint('Экспорт 8 тактов или трека в 16-bit WAV через OfflineAudioContext')}
          >
            <DownloadIcon size={12} />
            <span>{exporting ? '…' : 'WAV'}</span>
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className={browserOpen ? 'fls__body has-browser' : 'fls__body'}>
        {/* Module 1: Browser (Alt+F8) */}
        {browserOpen && (
          <aside className="fls-browser" aria-label="Browser">
            <div className="fls-browser__head">
              <span>BROWSER</span>
              <input
                type="search"
                value={browserQuery}
                onChange={(e) => setBrowserQuery(e.target.value)}
                placeholder="Поиск..."
                aria-label="Поиск в браузере"
              />
            </div>
            <div className="fls-browser__list">
              {(['presets', 'generators', 'drums', 'fx'] as const).map((group) => {
                const items = filteredBrowser.filter((i) => i.group === group);
                if (!items.length) return null;
                const label =
                  group === 'presets' ? 'Пресеты (11)' : group === 'generators' ? 'Синтезаторы' : group === 'drums' ? 'Ударные / Семплы' : 'Эффекты (Mixer)';
                return (
                  <div key={group} className="fls-browser__group">
                    <div className="fls-browser__gtitle">{label}</div>
                    {items.map((item) => {
                      const isActive = item.presetId === activePreset || item.engineId === leadEngine;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          className={isActive ? 'fls-bitem is-on' : 'fls-bitem'}
                          onClick={() => {
                            if (item.presetId) {
                              applyPreset(item.presetId);
                            } else if (item.engineId) {
                              setLeadEngine(item.engineId);
                              engineRef.current?.previewNote(item.previewMidi ?? 64, item.previewChannel ?? 'lead', item.engineId);
                              setHint(`Синтезатор: ${item.name} (${item.meta})`);
                            } else if (item.previewChannel) {
                              engineRef.current?.previewNote(item.previewMidi ?? 60, item.previewChannel);
                              setHint(`Предпрослушивание: ${item.name}`);
                            } else {
                              setModule('mixer');
                              setHint(`Открыт Mixer Insert: ${item.name}`);
                            }
                          }}
                        >
                          <span className="fls-bitem__name">{item.name}</span>
                          <span className="fls-bitem__meta">{item.meta}</span>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </aside>
        )}

        {/* Center Active Module */}
        <main className="fls-main">
          {/* Compact Audio Clip / Live Spectrum Strip */}
          <div className="fls-meterbar">
            <div className="fls-wave">
              {waveBars.map((p, i) => (
                <span key={i} style={{ height: `${Math.max(14, Math.round(p * 100))}%` }} />
              ))}
              <div className="fls-wave__tag">
                {trackInfo ? `${trackInfo.name} · ${fmtDur(trackInfo.duration)}` : currentTrack ? `${currentTrack.artist} — ${currentTrack.title}` : 'Демо-проект: Trap / Rage Master Bus'}
              </div>
            </div>
            <canvas ref={specCanvasRef} width={320} height={36} className="fls-spec" />
          </div>

          {/* Module 2: Channel Rack (F6) */}
          {module === 'rack' && (
            <section className="fls-panel" aria-label="Channel Rack">
              <div className="fls-panel__bar">
                <span>CHANNEL RACK — Паттерн {activeSlot}</span>
                <div className="fls-panel__tools">
                  <select
                    aria-label="Синтезатор лида"
                    value={leadEngine}
                    onChange={(e) => {
                      const next = e.target.value as SynthEngineId;
                      setLeadEngine(next);
                      engineRef.current?.previewNote(64, 'lead', next);
                      setHint(`Lead движок: ${next}`);
                    }}
                  >
                    {SYNTH_ENGINES.map((eng) => (
                      <option key={eng.id} value={eng.id}>
                        {eng.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="fls-mini-btn"
                    onClick={() => {
                      setPatterns((prev) => ({ ...prev, [activeSlot]: emptyPattern() }));
                      setHint(`Паттерн ${activeSlot} очищен`);
                    }}
                  >
                    Очистить
                  </button>
                </div>
              </div>

              <div className="fls-rack">
                <div className="fls-rack__ruler">
                  <span />
                  {STEP_GROUPS.map((g) => (
                    <span key={g} className="fls-rack__barlabel">
                      BAR {g / 4 + 1}
                    </span>
                  ))}
                </div>
                {CHANNELS.map((ch) => {
                  const isMuted = solo ? solo !== ch.id : muted[ch.id];
                  return (
                    <div key={ch.id} className={isMuted ? 'fls-row is-muted' : 'fls-row'}>
                      <div className="fls-ch">
                        <span className="fls-ch__dot" style={{ background: ch.color }} />
                        <button
                          type="button"
                          className="fls-ch__name"
                          onClick={() => engineRef.current?.previewNote(64, ch.id)}
                          onMouseEnter={() => setHint(`${ch.label} (${ch.engine}) — клик для превью`)}
                        >
                          <span>{ch.label}</span>
                          <small>{ch.engine}</small>
                        </button>
                        <button
                          type="button"
                          className={!muted[ch.id] ? 'fls-led is-on' : 'fls-led'}
                          title="Mute"
                          onClick={() => setMuted((prev) => ({ ...prev, [ch.id]: !prev[ch.id] }))}
                        />
                        <button
                          type="button"
                          className={solo === ch.id ? 'fls-solo is-on' : 'fls-solo'}
                          title="Solo"
                          onClick={() => setSolo((prev) => (prev === ch.id ? null : ch.id))}
                        >
                          S
                        </button>
                      </div>

                      <div className="fls-steps">
                        {STEP_GROUPS.map((start) => (
                          <div key={start} className="fls-stepgrp">
                            {[0, 1, 2, 3].map((off) => {
                              const idx = start + off;
                              const on = activePattern[ch.id][idx];
                              const head = step === idx && playing;
                              return (
                                <button
                                  key={idx}
                                  type="button"
                                  className={`fls-pad${on ? ' is-on' : ''}${head ? ' is-head' : ''}`}
                                  style={on ? { borderColor: ch.color, background: `${ch.color}33` } : undefined}
                                  aria-label={`${ch.label} шаг ${idx + 1}`}
                                  onClick={() => toggleStep(ch.id, idx)}
                                />
                              );
                            })}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Module 3: Piano Roll (F7) with Velocity Lane */}
          {module === 'piano' && (
            <section className="fls-panel" aria-label="Piano Roll">
              <div className="fls-panel__bar">
                <span>PIANO ROLL — Lead Synth ({leadEngine})</span>
                <span className="fls-muted-meta">Клик по сетке ставит ноту · Внизу громкость (Velocity)</span>
              </div>
              <div className="fls-piano">
                {PIANO_NOTES.map((note) => (
                  <div key={note.midi} className={note.black ? 'fls-prow is-black' : 'fls-prow'}>
                    <button
                      type="button"
                      className="fls-pkey"
                      onClick={() => engineRef.current?.previewNote(note.midi, 'lead', leadEngine)}
                    >
                      {note.label}
                    </button>
                    <div className="fls-pcells">
                      {Array.from({ length: 16 }, (_, idx) => {
                        const on = melody[idx] === note.midi;
                        const head = step === idx && playing;
                        return (
                          <button
                            key={idx}
                            type="button"
                            className={`fls-pcell${on ? ' is-on' : ''}${head ? ' is-head' : ''}${idx % 4 === 0 ? ' is-beat' : ''}`}
                            onClick={() => togglePianoNote(idx, note.midi)}
                          />
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              {/* Velocity Controller Lane */}
              <div className="fls-vel">
                <span className="fls-vel__label">VEL</span>
                <div className="fls-vel__bars">
                  {Array.from({ length: 16 }, (_, idx) => {
                    const v = velocities.lead[idx] ?? 0.86;
                    return (
                      <button
                        key={idx}
                        type="button"
                        className="fls-vel__col"
                        onClick={() => {
                          const nextVal = v > 0.9 ? 0.35 : Number((v + 0.2).toFixed(2));
                          setVelocities((prev) => {
                            const row = [...prev.lead];
                            row[idx] = Math.min(1, nextVal);
                            return { ...prev, lead: row };
                          });
                          setHint(`Velocity шаг ${idx + 1}: ${Math.round(Math.min(1, nextVal) * 100)}%`);
                        }}
                        title={`Velocity ${Math.round(v * 100)}%`}
                      >
                        <span style={{ height: `${Math.round(v * 100)}%`, opacity: melody[idx] !== null ? 1 : 0.25 }} />
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>
          )}

          {/* Module 4: Playlist (F5) */}
          {module === 'playlist' && (
            <section className="fls-panel" aria-label="Playlist">
              <div className="fls-panel__bar">
                <span>PLAYLIST — 8 Тактов ({mode.toUpperCase()} режим)</span>
                <span className="fls-muted-meta">Клик по клипу меняет A → B → C → пусто</span>
              </div>
              <div className="fls-playlist">
                <div className="fls-pl-row is-ruler">
                  <span className="fls-pl-name">Трек</span>
                  <div className="fls-pl-bars">
                    {BAR_INDICES.map((b) => (
                      <span key={b} className={bar === b && playing && mode === 'song' ? 'is-head' : ''}>
                        {b + 1}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="fls-pl-row">
                  <span className="fls-pl-name">Pattern Clips</span>
                  <div className="fls-pl-bars">
                    {BAR_INDICES.map((b) => {
                      const slot = playlist[b];
                      return (
                        <button
                          key={b}
                          type="button"
                          className={`fls-clip${slot ? ` is-${slot.toLowerCase()}` : ''}`}
                          onClick={() => cyclePlaylistBar(b)}
                        >
                          {slot ? `PAT ${slot}` : '—'}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="fls-pl-row">
                  <span className="fls-pl-name">Audio Clip</span>
                  <div className="fls-pl-audio">
                    <span>{trackInfo ? `🎧 ${trackInfo.name} (${fmtDur(trackInfo.duration)})` : 'Перетащи MP3/WAV сюда или нажми «Трек»'}</span>
                  </div>
                </div>

                <div className="fls-pl-row">
                  <span className="fls-pl-name">Auto: Cutoff</span>
                  <div className="fls-pl-bars">
                    {BAR_INDICES.map((b) => {
                      const v = automationFilter[b] ?? 1;
                      return (
                        <button
                          key={b}
                          type="button"
                          className="fls-auto"
                          onClick={() => {
                            const next = v >= 0.95 ? 0.28 : Number(Math.min(1, v + 0.24).toFixed(2));
                            setAutomationFilter((prev) => {
                              const arr = [...prev];
                              arr[b] = next;
                              return arr;
                            });
                            setHint(`Automation Cutoff такт ${b + 1}: ${Math.round(next * 100)}%`);
                          }}
                        >
                          <span style={{ height: `${Math.round(v * 100)}%` }} />
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Module 5: Mixer (F9) */}
          {module === 'mixer' && (
            <section className="fls-panel fls-mixer-wrap" aria-label="Mixer">
              <div className="fls-mixer">
                {CHANNELS.map((ch) => (
                  <div key={ch.id} className="fls-strip">
                    <span className="fls-strip__name" style={{ borderTopColor: ch.color }}>
                      {ch.short}
                    </span>
                    <div className="fls-strip__meter">
                      <div ref={(el) => { meterRefs.current[ch.id] = el; }} style={{ background: ch.color }} />
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1.2}
                      step={0.01}
                      value={volumes[ch.id]}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setVolumes((prev) => ({ ...prev, [ch.id]: val }));
                        setHint(`${ch.label} громкость: ${Math.round(val * 100)}%`);
                      }}
                      aria-label={`${ch.label} громкость`}
                    />
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.02}
                      value={pans[ch.id]}
                      className="fls-pan"
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setPans((prev) => ({ ...prev, [ch.id]: val }));
                        setHint(`${ch.label} панорама: ${val === 0 ? 'C' : val < 0 ? `L${Math.round(-val * 100)}` : `R${Math.round(val * 100)}`}`);
                      }}
                      aria-label={`${ch.label} панорама`}
                    />
                    <div className="fls-strip__btns">
                      <button
                        type="button"
                        className={!muted[ch.id] ? 'is-on' : ''}
                        onClick={() => setMuted((prev) => ({ ...prev, [ch.id]: !prev[ch.id] }))}
                      >
                        M
                      </button>
                      <button
                        type="button"
                        className={solo === ch.id ? 'is-solo' : ''}
                        onClick={() => setSolo((prev) => (prev === ch.id ? null : ch.id))}
                      >
                        S
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* 10-Slot Master Insert Rack */}
              <div className="fls-inserts">
                <div className="fls-panel__bar">
                  <span>MASTER INSERT RACK (10 СЛОТОВ)</span>
                </div>
                <div className="fls-slots">
                  {MIXER_INSERT_SLOTS.map((slot, i) => (
                    <div key={slot.id} className={slot.enabled ? 'fls-slot is-on' : 'fls-slot'}>
                      <span className="fls-slot__num">{i + 1}</span>
                      <span className="fls-slot__name">{slot.name}</span>
                      <span className="fls-slot__cat">{slot.category}</span>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}
        </main>

        {/* Right Always-Visible Master FX & Mastering Strip */}
        <aside className="fls-fx" aria-label="Мастеринг и эффекты">
          <div className="fls-fx__head">
            <span>MASTER FX</span>
            <small>{REMIX_PRESETS.find((p) => p.id === activePreset)?.tag}</small>
          </div>

          <label className="fls-knob">
            <span><span>Soundgoodizer</span><b>{Math.round(fx.soundgoodizer * 100)}%</b></span>
            <input type="range" min={0} max={1} step={0.01} value={fx.soundgoodizer} onChange={(e) => updateFx('soundgoodizer', Number(e.target.value), `Soundgoodizer: ${Math.round(Number(e.target.value) * 100)}%`)} />
          </label>
          <label className="fls-knob">
            <span><span>Soft Clipper</span><b>{Math.round(fx.distortion * 100)}%</b></span>
            <input type="range" min={0} max={1} step={0.01} value={fx.distortion} onChange={(e) => updateFx('distortion', Number(e.target.value), `Soft Clipper Drive: ${Math.round(Number(e.target.value) * 100)}%`)} />
          </label>
          <label className="fls-knob">
            <span><span>Fruity Limiter</span><b>{Math.round(fx.limiter * 100)}%</b></span>
            <input type="range" min={0} max={1} step={0.01} value={fx.limiter} onChange={(e) => updateFx('limiter', Number(e.target.value), `Limiter Ceiling: ${Math.round(Number(e.target.value) * 100)}%`)} />
          </label>
          <label className="fls-knob">
            <span><span>Sidechain SC</span><b>{Math.round(fx.chopper * 100)}%</b></span>
            <input type="range" min={0} max={1} step={0.01} value={fx.chopper} onChange={(e) => updateFx('chopper', Number(e.target.value), `Gross Beat Sidechain: ${Math.round(Number(e.target.value) * 100)}%`)} />
          </label>
          <label className="fls-knob">
            <span><span>EQ Low (98 Hz)</span><b>{fx.bassBoost > 0 ? `+${fx.bassBoost}` : fx.bassBoost} dB</b></span>
            <input type="range" min={-6} max={14} step={0.5} value={fx.bassBoost} onChange={(e) => updateFx('bassBoost', Number(e.target.value), `EQ Low: ${Number(e.target.value)} dB`)} />
          </label>
          <label className="fls-knob">
            <span><span>EQ Mid (1.2k)</span><b>{fx.midGain > 0 ? `+${fx.midGain}` : fx.midGain} dB</b></span>
            <input type="range" min={-8} max={8} step={0.5} value={fx.midGain} onChange={(e) => updateFx('midGain', Number(e.target.value), `EQ Mid: ${Number(e.target.value)} dB`)} />
          </label>
          <label className="fls-knob">
            <span><span>EQ High (8.4k)</span><b>{fx.highGain > 0 ? `+${fx.highGain}` : fx.highGain} dB</b></span>
            <input type="range" min={-8} max={10} step={0.5} value={fx.highGain} onChange={(e) => updateFx('highGain', Number(e.target.value), `EQ High: ${Number(e.target.value)} dB`)} />
          </label>
          <label className="fls-knob">
            <span><span>Reeverb 2</span><b>{Math.round(fx.reverb * 100)}%</b></span>
            <input type="range" min={0} max={1} step={0.01} value={fx.reverb} onChange={(e) => updateFx('reverb', Number(e.target.value), `Reeverb 2 Wet: ${Math.round(Number(e.target.value) * 100)}%`)} />
          </label>
          <label className="fls-knob">
            <span><span>Delay 3</span><b>{Math.round(fx.delay * 100)}%</b></span>
            <input type="range" min={0} max={1} step={0.01} value={fx.delay} onChange={(e) => updateFx('delay', Number(e.target.value), `Delay 3 Feedback Mix: ${Math.round(Number(e.target.value) * 100)}%`)} />
          </label>
          <label className="fls-knob">
            <span><span>Cutoff Filter</span><b>{(fx.filterHz / 1000).toFixed(1)} kHz</b></span>
            <input type="range" min={450} max={20000} step={50} value={fx.filterHz} onChange={(e) => updateFx('filterHz', Number(e.target.value), `Love Philter Cutoff: ${Number(e.target.value)} Hz`)} />
          </label>
          <label className="fls-knob">
            <span><span>Speed / Pitch</span><b>{fx.playbackRate.toFixed(2)}×</b></span>
            <input type="range" min={0.6} max={1.45} step={0.01} value={fx.playbackRate} onChange={(e) => updateFx('playbackRate', Number(e.target.value), `Playback Rate: ${Number(e.target.value).toFixed(2)}×`)} />
          </label>
          <label className="fls-knob">
            <span><span>8D Auto-Pan</span><b>{fx.pan8dHz <= 0.01 ? 'OFF' : `${fx.pan8dHz.toFixed(2)} Hz`}</b></span>
            <input type="range" min={0} max={0.5} step={0.02} value={fx.pan8dHz} onChange={(e) => updateFx('pan8dHz', Number(e.target.value), `8D Pan LFO: ${Number(e.target.value).toFixed(2)} Hz`)} />
          </label>
        </aside>
      </div>

      {/* Hint Panel (FL Studio style) */}
      <footer className="fls__hint">
        <span className="fls__hint-dot" />
        <span>{hint}</span>
      </footer>
    </div>
  );
});
