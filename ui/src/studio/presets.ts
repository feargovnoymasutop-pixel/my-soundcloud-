export type ChannelId = 'kick' | 'sub808' | 'snare' | 'hat' | 'cowbell' | 'bass' | 'lead' | 'fx';

export type SynthEngineId = 'supersaw' | 'fm_sytrus' | 'acid303' | 'osc3x' | 'pluck';

export type PresetId =
  | 'traprage'
  | 'phonk'
  | 'hardtekk'
  | 'hardstyle'
  | 'slaphouse'
  | 'jersey'
  | 'breakcore'
  | 'nightcore'
  | 'slowed'
  | 'speedup'
  | 'eightd';

export type PatternSlot = 'A' | 'B' | 'C';

export type ChannelMeta = {
  id: ChannelId;
  label: string;
  short: string;
  engine: string;
  defaultVol: number;
  defaultPan: number;
  color: string;
  melodic?: boolean;
};

export const CHANNELS: ReadonlyArray<ChannelMeta> = [
  { id: 'kick', label: 'Kick Punch', short: 'KCK', engine: 'BassDrum', defaultVol: 0.96, defaultPan: 0, color: '#ff5500' },
  { id: 'sub808', label: '808 Sub', short: '808', engine: '808 Sub', defaultVol: 0.88, defaultPan: 0, color: '#ff7b3a', melodic: true },
  { id: 'snare', label: 'Snare / Clap', short: 'CLP', engine: 'FPC Clap', defaultVol: 0.82, defaultPan: 0, color: '#e5e7eb' },
  { id: 'hat', label: 'Hi-Hat Roll', short: 'HAT', engine: 'Drumaxx', defaultVol: 0.56, defaultPan: 0.14, color: '#9ca3af' },
  { id: 'cowbell', label: 'Cowbell', short: 'CWB', engine: '808 Bell', defaultVol: 0.64, defaultPan: -0.18, color: '#f59e0b', melodic: true },
  { id: 'bass', label: 'Acid / Slap', short: 'BAS', engine: 'TB-303', defaultVol: 0.72, defaultPan: 0, color: '#a855f7', melodic: true },
  { id: 'lead', label: 'Lead Synth', short: 'SYN', engine: 'GMS Saw', defaultVol: 0.62, defaultPan: 0, color: '#38bdf8', melodic: true },
  { id: 'fx', label: 'Drop Impact', short: 'SFX', engine: 'Impact', defaultVol: 0.7, defaultPan: 0, color: '#10b981' },
];

export const SYNTH_ENGINES: ReadonlyArray<{ id: SynthEngineId; label: string; desc: string }> = [
  { id: 'supersaw', label: 'GMS Supersaw', desc: '3-voice detuned wide saw lead' },
  { id: 'fm_sytrus', label: 'Sytrus FM', desc: 'Aggressive metallic FM operator' },
  { id: 'acid303', label: 'Transistor 303', desc: 'Resonant square/saw filter bite' },
  { id: 'osc3x', label: '3x Osc', desc: 'Classic layered subtractive synth' },
  { id: 'pluck', label: 'Harmless Pluck', desc: 'Fast resonant harmonic pluck' },
];

export const PIANO_NOTES: ReadonlyArray<{ midi: number; label: string; black: boolean }> = [
  { midi: 74, label: 'D5', black: false },
  { midi: 73, label: 'C#5', black: true },
  { midi: 72, label: 'C5', black: false },
  { midi: 71, label: 'B4', black: false },
  { midi: 70, label: 'A#4', black: true },
  { midi: 69, label: 'A4', black: false },
  { midi: 68, label: 'G#4', black: true },
  { midi: 67, label: 'G4', black: false },
  { midi: 66, label: 'F#4', black: true },
  { midi: 65, label: 'F4', black: false },
  { midi: 64, label: 'E4', black: false },
  { midi: 63, label: 'D#4', black: true },
  { midi: 62, label: 'D4', black: false },
  { midi: 61, label: 'C#4', black: true },
  { midi: 60, label: 'C4', black: false },
];

export type FxParams = {
  playbackRate: number;   // 0.55 - 1.55
  distortion: number;     // 0 - 1 (Soft Clipper / Overdrive)
  soundgoodizer: number;  // 0 - 1 (Exciter + glue punch)
  limiter: number;        // 0 - 1 (Brickwall compression)
  reverb: number;         // 0 - 1 (Fruity Reeverb 2)
  delay: number;          // 0 - 1 (Fruity Delay 3 tempo-synced)
  bassBoost: number;      // -6 to +14 dB (EQ Low Shelf)
  midGain: number;        // -8 to +8 dB (EQ Mid Peak)
  highGain: number;       // -8 to +10 dB (EQ High Air)
  filterHz: number;       // 400 - 20000 (Love Philter LP)
  pan8dHz: number;        // 0 = off, 0.08 - 0.6 Hz
  chopper: number;        // 0 - 1 (Gross Beat sidechain pump)
  trackVol: number;       // 0 - 1.2
  beatVol: number;        // 0 - 1.3
};

export type StepPattern = Record<ChannelId, boolean[]>;
export type VelocityMap = Record<ChannelId, number[]>;

export type InsertSlotMeta = {
  id: string;
  name: string;
  category: string;
  paramKey?: keyof FxParams;
  enabled: boolean;
};

export const MIXER_INSERT_SLOTS: ReadonlyArray<InsertSlotMeta> = [
  { id: 'eq2', name: 'Parametric EQ 2', category: 'EQ', paramKey: 'bassBoost', enabled: true },
  { id: 'sgz', name: 'Soundgoodizer', category: 'MAX', paramKey: 'soundgoodizer', enabled: true },
  { id: 'clip', name: 'Soft Clipper', category: 'SAT', paramKey: 'distortion', enabled: true },
  { id: 'lim', name: 'Fruity Limiter', category: 'DYN', paramKey: 'limiter', enabled: true },
  { id: 'gb', name: 'Gross Beat SC', category: 'TIME', paramKey: 'chopper', enabled: true },
  { id: 'rev', name: 'Reeverb 2', category: 'SPC', paramKey: 'reverb', enabled: true },
  { id: 'dly', name: 'Delay 3', category: 'DLY', paramKey: 'delay', enabled: true },
  { id: 'flt', name: 'Love Philter', category: 'FLT', paramKey: 'filterHz', enabled: true },
  { id: 'pan', name: '8D Auto-Pan', category: 'MOD', paramKey: 'pan8dHz', enabled: false },
  { id: 'spd', name: 'Spreader', category: 'ST', enabled: true },
];

export type BrowserItem = {
  id: string;
  group: 'presets' | 'generators' | 'drums' | 'fx';
  name: string;
  meta: string;
  presetId?: PresetId;
  engineId?: SynthEngineId;
  previewChannel?: ChannelId;
  previewMidi?: number;
};

export const BROWSER_ITEMS: ReadonlyArray<BrowserItem> = [
  { id: 'g-sup', group: 'generators', name: 'GMS Supersaw', meta: 'Lead', engineId: 'supersaw', previewChannel: 'lead', previewMidi: 64 },
  { id: 'g-fms', group: 'generators', name: 'Sytrus FM', meta: 'FM / RM', engineId: 'fm_sytrus', previewChannel: 'lead', previewMidi: 67 },
  { id: 'g-303', group: 'generators', name: 'Transistor Bass', meta: 'TB-303', engineId: 'acid303', previewChannel: 'bass', previewMidi: 36 },
  { id: 'g-3xo', group: 'generators', name: '3x Osc', meta: 'Sub', engineId: 'osc3x', previewChannel: 'sub808', previewMidi: 36 },
  { id: 'g-plk', group: 'generators', name: 'Harmless Pluck', meta: 'Add', engineId: 'pluck', previewChannel: 'lead', previewMidi: 69 },
  { id: 'd-kck', group: 'drums', name: 'Kick Punch', meta: 'BassDrum', previewChannel: 'kick', previewMidi: 48 },
  { id: 'd-808', group: 'drums', name: '808 Sub Slam', meta: 'Sub', previewChannel: 'sub808', previewMidi: 36 },
  { id: 'd-snr', group: 'drums', name: 'Snare / Clap', meta: 'FPC', previewChannel: 'snare', previewMidi: 60 },
  { id: 'd-hat', group: 'drums', name: 'Hi-Hat Crisp', meta: 'Drumaxx', previewChannel: 'hat', previewMidi: 60 },
  { id: 'd-cwb', group: 'drums', name: 'Phonk Cowbell', meta: 'TR-808', previewChannel: 'cowbell', previewMidi: 64 },
  { id: 'd-sfx', group: 'drums', name: 'Drop Impact', meta: 'FX', previewChannel: 'fx', previewMidi: 36 },
  { id: 'f-eq', group: 'fx', name: 'Parametric EQ 2', meta: '3-Band' },
  { id: 'f-sg', group: 'fx', name: 'Soundgoodizer', meta: 'Maximizer' },
  { id: 'f-sc', group: 'fx', name: 'Soft Clipper', meta: 'Saturation' },
  { id: 'f-lm', group: 'fx', name: 'Fruity Limiter', meta: 'Brickwall' },
  { id: 'f-gb', group: 'fx', name: 'Gross Beat', meta: 'Sidechain' },
  { id: 'f-rv', group: 'fx', name: 'Reeverb 2', meta: 'Space' },
  { id: 'f-dl', group: 'fx', name: 'Delay 3', meta: 'Ping-Pong' },
];

export type RemixPreset = {
  id: PresetId;
  name: string;
  tag: string;
  desc: string;
  bpm: number;
  swing: number;
  kickPitch: number;
  leadEngine: SynthEngineId;
  fx: FxParams;
  pattern: StepPattern;
  melody: Array<number | null>;
  bassNotes: Array<number | null>;
};

function steps(indices: number[]): boolean[] {
  const out = Array<boolean>(16).fill(false);
  for (const i of indices) {
    if (i >= 0 && i < 16) out[i] = true;
  }
  return out;
}

function emptyNotes(): Array<number | null> {
  return Array<number | null>(16).fill(null);
}

function makeNotes(pairs: Array<[number, number]>): Array<number | null> {
  const arr = emptyNotes();
  for (const [step, midi] of pairs) {
    if (step >= 0 && step < 16) arr[step] = midi;
  }
  return arr;
}

export function defaultVelocities(): VelocityMap {
  return {
    kick: Array<number>(16).fill(1),
    sub808: Array<number>(16).fill(0.95),
    snare: Array<number>(16).fill(0.92),
    hat: Array.from({ length: 16 }, (_, i) => (i % 2 === 0 ? 0.82 : 0.48)),
    cowbell: Array.from({ length: 16 }, (_, i) => (i % 4 === 0 ? 0.95 : 0.72)),
    bass: Array<number>(16).fill(0.9),
    lead: Array<number>(16).fill(0.86),
    fx: Array<number>(16).fill(0.9),
  };
}

export const REMIX_PRESETS: ReadonlyArray<RemixPreset> = [
  {
    id: 'traprage',
    name: 'Trap / Rage',
    tag: '146 BPM',
    desc: 'Плотный лимитированный микс с перегруженным 808, широким лидом и дроп-импактом.',
    bpm: 146,
    swing: 0.04,
    kickPitch: 52,
    leadEngine: 'supersaw',
    fx: {
      playbackRate: 1.0,
      distortion: 0.56,
      soundgoodizer: 0.74,
      limiter: 0.82,
      reverb: 0.24,
      delay: 0.26,
      bassBoost: 8.5,
      midGain: 2.0,
      highGain: 3.5,
      filterHz: 17500,
      pan8dHz: 0,
      chopper: 0.58,
      trackVol: 0.9,
      beatVol: 1.12,
    },
    pattern: {
      kick: steps([0, 3, 6, 10, 14]),
      sub808: steps([0, 3, 6, 10, 14]),
      snare: steps([4, 12]),
      hat: steps([0, 1, 2, 4, 6, 7, 8, 9, 10, 12, 13, 14, 15]),
      cowbell: steps([0, 6, 12]),
      bass: steps([0, 6, 10, 14]),
      lead: steps([0, 2, 3, 6, 8, 10, 11, 14]),
      fx: steps([0]),
    },
    melody: makeNotes([
      [0, 64], [2, 67], [3, 64], [6, 71], [8, 69], [10, 67], [11, 64], [14, 62],
    ]),
    bassNotes: makeNotes([
      [0, 35], [3, 35], [6, 38], [10, 33], [14, 31],
    ]),
  },
  {
    id: 'phonk',
    name: 'Phonk / Drift',
    tag: '132 BPM',
    desc: 'Тяжёлые 808-е, перегруз, ковбеллы в духе мемфис-рэпа.',
    bpm: 132,
    swing: 0.08,
    kickPitch: 46,
    leadEngine: 'fm_sytrus',
    fx: {
      playbackRate: 0.96,
      distortion: 0.62,
      soundgoodizer: 0.72,
      limiter: 0.85,
      reverb: 0.28,
      delay: 0.22,
      bassBoost: 9.5,
      midGain: 1.5,
      highGain: 2.0,
      filterHz: 13000,
      pan8dHz: 0,
      chopper: 0.48,
      trackVol: 0.85,
      beatVol: 1.15,
    },
    pattern: {
      kick: steps([0, 3, 6, 8, 11, 14]),
      sub808: steps([0, 6, 8, 14]),
      snare: steps([4, 12]),
      hat: steps([0, 2, 4, 6, 7, 8, 10, 12, 14, 15]),
      cowbell: steps([0, 2, 3, 5, 7, 8, 10, 11, 13, 14]),
      bass: steps([0, 6, 8, 14]),
      lead: steps([0, 3, 7, 10, 12]),
      fx: steps([0]),
    },
    melody: makeNotes([
      [0, 60], [2, 63], [3, 65], [5, 67], [7, 63], [8, 60], [10, 68], [11, 67], [13, 65], [14, 63],
    ]),
    bassNotes: makeNotes([[0, 36], [6, 36], [8, 39], [14, 34]]),
  },
  {
    id: 'hardtekk',
    name: 'Hardtekk',
    tag: '170 BPM',
    desc: 'Агрессивный темп 160–180 BPM и перегруженная бочка.',
    bpm: 170,
    swing: 0,
    kickPitch: 56,
    leadEngine: 'acid303',
    fx: {
      playbackRate: 1.12,
      distortion: 0.82,
      soundgoodizer: 0.88,
      limiter: 0.92,
      reverb: 0.18,
      delay: 0.18,
      bassBoost: 11,
      midGain: 3.0,
      highGain: 2.5,
      filterHz: 15500,
      pan8dHz: 0,
      chopper: 0.65,
      trackVol: 0.8,
      beatVol: 1.2,
    },
    pattern: {
      kick: steps([0, 4, 8, 12, 14]),
      sub808: steps([0, 4, 8, 12]),
      snare: steps([4, 12]),
      hat: steps([2, 6, 10, 14, 15]),
      cowbell: steps([]),
      bass: steps([2, 6, 10, 14]),
      lead: steps([0, 3, 6, 8, 11, 14]),
      fx: steps([0]),
    },
    melody: makeNotes([[0, 60], [3, 60], [6, 63], [8, 65], [11, 63], [14, 67]]),
    bassNotes: makeNotes([[2, 38], [6, 38], [10, 41], [14, 36]]),
  },
  {
    id: 'hardstyle',
    name: 'Hardstyle',
    tag: '150 BPM',
    desc: 'Прыгающая плотная бочка и эпичный суперпила-лид.',
    bpm: 150,
    swing: 0,
    kickPitch: 58,
    leadEngine: 'supersaw',
    fx: {
      playbackRate: 1.06,
      distortion: 0.68,
      soundgoodizer: 0.84,
      limiter: 0.9,
      reverb: 0.36,
      delay: 0.32,
      bassBoost: 10,
      midGain: 2.2,
      highGain: 4.0,
      filterHz: 16500,
      pan8dHz: 0,
      chopper: 0.62,
      trackVol: 0.85,
      beatVol: 1.16,
    },
    pattern: {
      kick: steps([0, 4, 8, 12]),
      sub808: steps([0, 4, 8, 12]),
      snare: steps([4, 12]),
      hat: steps([2, 6, 10, 14]),
      cowbell: steps([]),
      bass: steps([2, 6, 10, 14]),
      lead: steps([0, 2, 4, 6, 8, 10, 12, 14]),
      fx: steps([0]),
    },
    melody: makeNotes([[0, 64], [2, 67], [4, 71], [6, 67], [8, 69], [10, 72], [12, 71], [14, 67]]),
    bassNotes: makeNotes([[2, 40], [6, 40], [10, 45], [14, 43]]),
  },
  {
    id: 'slaphouse',
    name: 'Slap House',
    tag: '124 BPM',
    desc: 'Клубный упругий слэп-бас и мощный сайдчейн-кач.',
    bpm: 124,
    swing: 0.04,
    kickPitch: 52,
    leadEngine: 'pluck',
    fx: {
      playbackRate: 1.0,
      distortion: 0.24,
      soundgoodizer: 0.68,
      limiter: 0.78,
      reverb: 0.24,
      delay: 0.28,
      bassBoost: 7.5,
      midGain: 1.0,
      highGain: 3.0,
      filterHz: 14500,
      pan8dHz: 0,
      chopper: 0.72,
      trackVol: 0.9,
      beatVol: 1.05,
    },
    pattern: {
      kick: steps([0, 4, 8, 12]),
      sub808: steps([0, 3, 6, 8, 10, 14]),
      snare: steps([4, 12]),
      hat: steps([2, 6, 10, 14]),
      cowbell: steps([]),
      bass: steps([0, 3, 6, 8, 10, 14]),
      lead: steps([0, 6, 12]),
      fx: steps([0]),
    },
    melody: makeNotes([[0, 67], [6, 64], [12, 62]]),
    bassNotes: makeNotes([[0, 36], [3, 36], [6, 39], [8, 41], [10, 41], [14, 38]]),
  },
  {
    id: 'jersey',
    name: 'Jersey Club',
    tag: '140 BPM',
    desc: 'Триольный рисунок бочки и агрессивный чоппер.',
    bpm: 140,
    swing: 0.1,
    kickPitch: 55,
    leadEngine: 'fm_sytrus',
    fx: {
      playbackRate: 1.04,
      distortion: 0.28,
      soundgoodizer: 0.65,
      limiter: 0.8,
      reverb: 0.18,
      delay: 0.2,
      bassBoost: 7,
      midGain: 1.5,
      highGain: 2.5,
      filterHz: 16500,
      pan8dHz: 0,
      chopper: 0.82,
      trackVol: 0.92,
      beatVol: 1.08,
    },
    pattern: {
      kick: steps([0, 4, 8, 11, 14]),
      sub808: steps([0, 8, 11, 14]),
      snare: steps([4, 12]),
      hat: steps([0, 2, 4, 6, 8, 10, 12, 14]),
      cowbell: steps([2, 6, 10]),
      bass: steps([0, 8, 11, 14]),
      lead: steps([0, 4, 8, 11, 14]),
      fx: steps([0]),
    },
    melody: makeNotes([[0, 65], [4, 67], [8, 69], [11, 67], [14, 65]]),
    bassNotes: makeNotes([[0, 37], [8, 37], [11, 41], [14, 40]]),
  },
  {
    id: 'breakcore',
    name: 'Breakcore / DnB',
    tag: '174 BPM',
    desc: 'Ломаные быстрые барабаны и плотная энергия 174 BPM.',
    bpm: 174,
    swing: 0,
    kickPitch: 50,
    leadEngine: 'fm_sytrus',
    fx: {
      playbackRate: 1.1,
      distortion: 0.44,
      soundgoodizer: 0.72,
      limiter: 0.85,
      reverb: 0.26,
      delay: 0.3,
      bassBoost: 8,
      midGain: 2.0,
      highGain: 3.5,
      filterHz: 17500,
      pan8dHz: 0.12,
      chopper: 0.36,
      trackVol: 0.88,
      beatVol: 1.1,
    },
    pattern: {
      kick: steps([0, 6, 10, 13]),
      sub808: steps([0, 6, 10]),
      snare: steps([4, 7, 9, 12, 15]),
      hat: steps([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]),
      cowbell: steps([]),
      bass: steps([0, 6, 10]),
      lead: steps([0, 3, 7, 10, 14]),
      fx: steps([0]),
    },
    melody: makeNotes([[0, 62], [3, 65], [7, 69], [10, 67], [14, 65]]),
    bassNotes: makeNotes([[0, 38], [6, 38], [10, 36]]),
  },
  {
    id: 'nightcore',
    name: 'Nightcore',
    tag: '+25%',
    desc: 'Ускорение на 25% с высоким питчем и ярким воздухом.',
    bpm: 158,
    swing: 0,
    kickPitch: 60,
    leadEngine: 'supersaw',
    fx: {
      playbackRate: 1.25,
      distortion: 0.08,
      soundgoodizer: 0.56,
      limiter: 0.72,
      reverb: 0.18,
      delay: 0.22,
      bassBoost: 3,
      midGain: 0.5,
      highGain: 4.5,
      filterHz: 19800,
      pan8dHz: 0,
      chopper: 0.25,
      trackVol: 1.0,
      beatVol: 0.65,
    },
    pattern: {
      kick: steps([0, 4, 8, 12]),
      sub808: steps([0, 8]),
      snare: steps([4, 12]),
      hat: steps([2, 6, 10, 14]),
      cowbell: steps([]),
      bass: steps([0, 8]),
      lead: steps([0, 4, 8, 12]),
      fx: steps([]),
    },
    melody: makeNotes([[0, 67], [4, 71], [8, 72], [12, 69]]),
    bassNotes: makeNotes([[0, 43], [8, 45]]),
  },
  {
    id: 'slowed',
    name: 'Slowed + Reverb',
    tag: '0.82×',
    desc: 'Замедление и глубокий атмосферный реверб.',
    bpm: 88,
    swing: 0.05,
    kickPitch: 40,
    leadEngine: 'osc3x',
    fx: {
      playbackRate: 0.82,
      distortion: 0.04,
      soundgoodizer: 0.42,
      limiter: 0.62,
      reverb: 0.66,
      delay: 0.34,
      bassBoost: 5,
      midGain: -1,
      highGain: -1.5,
      filterHz: 7200,
      pan8dHz: 0.08,
      chopper: 0,
      trackVol: 0.96,
      beatVol: 0.45,
    },
    pattern: {
      kick: steps([0, 10]),
      sub808: steps([0]),
      snare: steps([8]),
      hat: steps([4, 12]),
      cowbell: steps([]),
      bass: steps([0]),
      lead: steps([0, 8]),
      fx: steps([]),
    },
    melody: makeNotes([[0, 64], [8, 60]]),
    bassNotes: makeNotes([[0, 36]]),
  },
  {
    id: 'speedup',
    name: 'Speed Up',
    tag: '1.18×',
    desc: 'Чистое ускорение под короткие ролики.',
    bpm: 142,
    swing: 0,
    kickPitch: 56,
    leadEngine: 'pluck',
    fx: {
      playbackRate: 1.18,
      distortion: 0.02,
      soundgoodizer: 0.46,
      limiter: 0.68,
      reverb: 0.1,
      delay: 0.14,
      bassBoost: 2,
      midGain: 0.5,
      highGain: 2.5,
      filterHz: 18500,
      pan8dHz: 0,
      chopper: 0,
      trackVol: 1.0,
      beatVol: 0.32,
    },
    pattern: {
      kick: steps([0, 4, 8, 12]),
      sub808: steps([]),
      snare: steps([4, 12]),
      hat: steps([2, 6, 10, 14]),
      cowbell: steps([]),
      bass: steps([]),
      lead: steps([]),
      fx: steps([]),
    },
    melody: emptyNotes(),
    bassNotes: emptyNotes(),
  },
  {
    id: 'eightd',
    name: '8D Audio',
    tag: 'L ↔ R',
    desc: 'Плавное вращение звука вокруг головы в наушниках.',
    bpm: 118,
    swing: 0,
    kickPitch: 48,
    leadEngine: 'supersaw',
    fx: {
      playbackRate: 1.0,
      distortion: 0,
      soundgoodizer: 0.38,
      limiter: 0.65,
      reverb: 0.36,
      delay: 0.2,
      bassBoost: 3.5,
      midGain: 0,
      highGain: 1.5,
      filterHz: 17500,
      pan8dHz: 0.24,
      chopper: 0,
      trackVol: 1.0,
      beatVol: 0.26,
    },
    pattern: {
      kick: steps([0, 8]),
      sub808: steps([]),
      snare: steps([4, 12]),
      hat: steps([2, 6, 10, 14]),
      cowbell: steps([]),
      bass: steps([]),
      lead: steps([]),
      fx: steps([]),
    },
    melody: emptyNotes(),
    bassNotes: emptyNotes(),
  },
];

export function clonePattern(p: StepPattern): StepPattern {
  return {
    kick: [...p.kick],
    sub808: [...p.sub808],
    snare: [...p.snare],
    hat: [...p.hat],
    cowbell: [...p.cowbell],
    bass: [...p.bass],
    lead: [...p.lead],
    fx: [...p.fx],
  };
}

export function emptyPattern(): StepPattern {
  return {
    kick: Array<boolean>(16).fill(false),
    sub808: Array<boolean>(16).fill(false),
    snare: Array<boolean>(16).fill(false),
    hat: Array<boolean>(16).fill(false),
    cowbell: Array<boolean>(16).fill(false),
    bass: Array<boolean>(16).fill(false),
    lead: Array<boolean>(16).fill(false),
    fx: Array<boolean>(16).fill(false),
  };
}
