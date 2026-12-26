export type ChannelId = 'kick' | 'snare' | 'hat' | 'cowbell' | 'bass' | 'lead';

export type PresetId =
  | 'hardtekk'
  | 'nightcore'
  | 'slowed'
  | 'speedup'
  | 'phonk'
  | 'hardstyle'
  | 'slaphouse'
  | 'jersey'
  | 'breakcore'
  | 'eightd';

export type ChannelMeta = {
  id: ChannelId;
  label: string;
  short: string;
  defaultVol: number;
};

export const CHANNELS: ReadonlyArray<ChannelMeta> = [
  { id: 'kick', label: 'Kick / 808', short: '808', defaultVol: 0.9 },
  { id: 'snare', label: 'Snare / Clap', short: 'CLP', defaultVol: 0.72 },
  { id: 'hat', label: 'Hi-Hat', short: 'HAT', defaultVol: 0.55 },
  { id: 'cowbell', label: 'Cowbell', short: 'CWB', defaultVol: 0.65 },
  { id: 'bass', label: 'Slap Bass', short: 'BAS', defaultVol: 0.78 },
  { id: 'lead', label: 'Lead Synth', short: 'SYN', defaultVol: 0.58 },
];

export const PIANO_NOTES: ReadonlyArray<{ midi: number; label: string; black: boolean }> = [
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
  playbackRate: number; // 0.55 - 1.55
  distortion: number; // 0 - 1
  reverb: number; // 0 - 1
  bassBoost: number; // -6 to +14 dB
  filterHz: number; // 400 - 20000
  pan8dHz: number; // 0 = off, 0.08 - 0.6 Hz
  chopper: number; // 0 - 1 (Jersey / Hardstyle rhythmic ducking)
  trackVol: number; // 0 - 1.2
  beatVol: number; // 0 - 1.2
};

export type StepPattern = Record<ChannelId, boolean[]>;

export type RemixPreset = {
  id: PresetId;
  name: string;
  tag: string;
  desc: string;
  bpm: number;
  swing: number;
  fx: FxParams;
  pattern: StepPattern;
  // Array of 16 steps; each holds MIDI note or null for the Lead Synth / Piano Roll
  melody: Array<number | null>;
  bassNotes: Array<number | null>;
  kickPitch: number;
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

export const REMIX_PRESETS: ReadonlyArray<RemixPreset> = [
  {
    id: 'phonk',
    name: 'Phonk / Drift',
    tag: '132 BPM',
    desc: 'Тяжёлые 808-е, перегруз, ковбеллы в духе мемфис-рэпа.',
    bpm: 132,
    swing: 0.08,
    kickPitch: 46,
    fx: {
      playbackRate: 0.96,
      distortion: 0.42,
      reverb: 0.24,
      bassBoost: 9,
      filterHz: 11500,
      pan8dHz: 0,
      chopper: 0.18,
      trackVol: 0.85,
      beatVol: 1.0,
    },
    pattern: {
      kick: steps([0, 3, 6, 8, 11, 14]),
      snare: steps([4, 12]),
      hat: steps([0, 2, 4, 6, 7, 8, 10, 12, 14, 15]),
      cowbell: steps([0, 2, 3, 5, 7, 8, 10, 11, 13, 14]),
      bass: steps([0, 6, 8, 14]),
      lead: steps([0, 3, 7, 10, 12]),
    },
    melody: makeNotes([
      [0, 60],
      [2, 63],
      [3, 65],
      [5, 67],
      [7, 63],
      [8, 60],
      [10, 68],
      [11, 67],
      [13, 65],
      [14, 63],
    ]),
    bassNotes: makeNotes([
      [0, 36],
      [6, 36],
      [8, 39],
      [14, 34],
    ]),
  },
  {
    id: 'hardtekk',
    name: 'Hardtekk',
    tag: '170 BPM',
    desc: 'Агрессивный темп 160–180 BPM и перегруженная бочка.',
    bpm: 170,
    swing: 0,
    kickPitch: 54,
    fx: {
      playbackRate: 1.12,
      distortion: 0.72,
      reverb: 0.18,
      bassBoost: 11,
      filterHz: 14000,
      pan8dHz: 0,
      chopper: 0.35,
      trackVol: 0.8,
      beatVol: 1.08,
    },
    pattern: {
      kick: steps([0, 4, 8, 12, 14]),
      snare: steps([4, 12]),
      hat: steps([2, 6, 10, 14, 15]),
      cowbell: steps([]),
      bass: steps([2, 6, 10, 14]),
      lead: steps([0, 3, 6, 8, 11, 14]),
    },
    melody: makeNotes([
      [0, 60],
      [3, 60],
      [6, 63],
      [8, 65],
      [11, 63],
      [14, 67],
    ]),
    bassNotes: makeNotes([
      [2, 38],
      [6, 38],
      [10, 41],
      [14, 36],
    ]),
  },
  {
    id: 'nightcore',
    name: 'Nightcore',
    tag: '+25%',
    desc: 'Ускорение на 25% с высоким питчем и ярким воздухом.',
    bpm: 158,
    swing: 0,
    kickPitch: 60,
    fx: {
      playbackRate: 1.25,
      distortion: 0.04,
      reverb: 0.16,
      bassBoost: 2,
      filterHz: 19500,
      pan8dHz: 0,
      chopper: 0,
      trackVol: 1.0,
      beatVol: 0.45,
    },
    pattern: {
      kick: steps([0, 4, 8, 12]),
      snare: steps([4, 12]),
      hat: steps([2, 6, 10, 14]),
      cowbell: steps([]),
      bass: steps([0, 8]),
      lead: steps([0, 4, 8, 12]),
    },
    melody: makeNotes([
      [0, 67],
      [4, 71],
      [8, 72],
      [12, 69],
    ]),
    bassNotes: makeNotes([
      [0, 43],
      [8, 45],
    ]),
  },
  {
    id: 'slowed',
    name: 'Slowed + Reverb',
    tag: '0.82×',
    desc: 'Замедление и глубокий атмосферный реверб для меланхолии.',
    bpm: 88,
    swing: 0.05,
    kickPitch: 40,
    fx: {
      playbackRate: 0.82,
      distortion: 0,
      reverb: 0.62,
      bassBoost: 4.5,
      filterHz: 6800,
      pan8dHz: 0.08,
      chopper: 0,
      trackVol: 0.96,
      beatVol: 0.35,
    },
    pattern: {
      kick: steps([0, 10]),
      snare: steps([8]),
      hat: steps([4, 12]),
      cowbell: steps([]),
      bass: steps([0]),
      lead: steps([0, 8]),
    },
    melody: makeNotes([
      [0, 64],
      [8, 60],
    ]),
    bassNotes: makeNotes([[0, 36]]),
  },
  {
    id: 'speedup',
    name: 'Speed Up',
    tag: '1.18×',
    desc: 'Чистое ускорение под короткие ролики без перегруза.',
    bpm: 142,
    swing: 0,
    kickPitch: 56,
    fx: {
      playbackRate: 1.18,
      distortion: 0,
      reverb: 0.08,
      bassBoost: 1.5,
      filterHz: 18500,
      pan8dHz: 0,
      chopper: 0,
      trackVol: 1.0,
      beatVol: 0.25,
    },
    pattern: {
      kick: steps([0, 4, 8, 12]),
      snare: steps([4, 12]),
      hat: steps([2, 6, 10, 14]),
      cowbell: steps([]),
      bass: steps([]),
      lead: steps([]),
    },
    melody: emptyNotes(),
    bassNotes: emptyNotes(),
  },
  {
    id: 'hardstyle',
    name: 'Hardstyle',
    tag: '150 BPM',
    desc: 'Прыгающая плотная бочка и эпичный лид-синтезатор.',
    bpm: 150,
    swing: 0,
    kickPitch: 58,
    fx: {
      playbackRate: 1.06,
      distortion: 0.56,
      reverb: 0.38,
      bassBoost: 10,
      filterHz: 15500,
      pan8dHz: 0,
      chopper: 0.42,
      trackVol: 0.85,
      beatVol: 1.05,
    },
    pattern: {
      kick: steps([0, 4, 8, 12]),
      snare: steps([4, 12]),
      hat: steps([2, 6, 10, 14]),
      cowbell: steps([]),
      bass: steps([2, 6, 10, 14]),
      lead: steps([0, 2, 4, 6, 8, 10, 12, 14]),
    },
    melody: makeNotes([
      [0, 64],
      [2, 67],
      [4, 71],
      [6, 67],
      [8, 69],
      [10, 72],
      [12, 71],
      [14, 67],
    ]),
    bassNotes: makeNotes([
      [2, 40],
      [6, 40],
      [10, 45],
      [14, 43],
    ]),
  },
  {
    id: 'slaphouse',
    name: 'Slap House',
    tag: '124 BPM',
    desc: 'Клубный упругий слэп-бас и сайдчейн-кач.',
    bpm: 124,
    swing: 0.04,
    kickPitch: 52,
    fx: {
      playbackRate: 1.0,
      distortion: 0.14,
      reverb: 0.22,
      bassBoost: 7,
      filterHz: 13000,
      pan8dHz: 0,
      chopper: 0.52,
      trackVol: 0.9,
      beatVol: 0.95,
    },
    pattern: {
      kick: steps([0, 4, 8, 12]),
      snare: steps([4, 12]),
      hat: steps([2, 6, 10, 14]),
      cowbell: steps([]),
      bass: steps([0, 3, 6, 8, 10, 14]),
      lead: steps([0, 6, 12]),
    },
    melody: makeNotes([
      [0, 67],
      [6, 64],
      [12, 62],
    ]),
    bassNotes: makeNotes([
      [0, 36],
      [3, 36],
      [6, 39],
      [8, 41],
      [10, 41],
      [14, 38],
    ]),
  },
  {
    id: 'jersey',
    name: 'Jersey Club',
    tag: '140 BPM',
    desc: 'Фирменный триольный рисунок бочки и ритмичный чоппер.',
    bpm: 140,
    swing: 0.1,
    kickPitch: 55,
    fx: {
      playbackRate: 1.04,
      distortion: 0.18,
      reverb: 0.16,
      bassBoost: 6.5,
      filterHz: 16000,
      pan8dHz: 0,
      chopper: 0.78,
      trackVol: 0.92,
      beatVol: 0.96,
    },
    pattern: {
      kick: steps([0, 4, 8, 11, 14]),
      snare: steps([4, 12]),
      hat: steps([0, 2, 4, 6, 8, 10, 12, 14]),
      cowbell: steps([2, 6, 10]),
      bass: steps([0, 8, 11, 14]),
      lead: steps([0, 4, 8, 11, 14]),
    },
    melody: makeNotes([
      [0, 65],
      [4, 67],
      [8, 69],
      [11, 67],
      [14, 65],
    ]),
    bassNotes: makeNotes([
      [0, 37],
      [8, 37],
      [11, 41],
      [14, 40],
    ]),
  },
  {
    id: 'breakcore',
    name: 'Breakcore / DnB',
    tag: '174 BPM',
    desc: 'Ломаные быстрые барабаны и плотная энергия 174 BPM.',
    bpm: 174,
    swing: 0,
    kickPitch: 50,
    fx: {
      playbackRate: 1.1,
      distortion: 0.36,
      reverb: 0.28,
      bassBoost: 8,
      filterHz: 17000,
      pan8dHz: 0.12,
      chopper: 0.24,
      trackVol: 0.88,
      beatVol: 1.0,
    },
    pattern: {
      kick: steps([0, 6, 10, 13]),
      snare: steps([4, 7, 9, 12, 15]),
      hat: steps([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]),
      cowbell: steps([]),
      bass: steps([0, 6, 10]),
      lead: steps([0, 3, 7, 10, 14]),
    },
    melody: makeNotes([
      [0, 62],
      [3, 65],
      [7, 69],
      [10, 67],
      [14, 65],
    ]),
    bassNotes: makeNotes([
      [0, 38],
      [6, 38],
      [10, 36],
    ]),
  },
  {
    id: 'eightd',
    name: '8D Audio',
    tag: 'L ↔ R',
    desc: 'Плавное вращение звука вокруг головы в наушниках + объём.',
    bpm: 118,
    swing: 0,
    kickPitch: 48,
    fx: {
      playbackRate: 1.0,
      distortion: 0,
      reverb: 0.34,
      bassBoost: 3,
      filterHz: 17500,
      pan8dHz: 0.22,
      chopper: 0,
      trackVol: 1.0,
      beatVol: 0.2,
    },
    pattern: {
      kick: steps([0, 8]),
      snare: steps([4, 12]),
      hat: steps([2, 6, 10, 14]),
      cowbell: steps([]),
      bass: steps([]),
      lead: steps([]),
    },
    melody: emptyNotes(),
    bassNotes: emptyNotes(),
  },
];

export function clonePattern(p: StepPattern): StepPattern {
  return {
    kick: [...p.kick],
    snare: [...p.snare],
    hat: [...p.hat],
    cowbell: [...p.cowbell],
    bass: [...p.bass],
    lead: [...p.lead],
  };
}
