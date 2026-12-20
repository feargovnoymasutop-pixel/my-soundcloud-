import { useEffect, useState } from 'react';

export type LyricsAccentPreset = 'red' | 'blue' | 'white' | 'black' | 'custom';

export type LyricsStudioPrefs = {
  accentPreset: LyricsAccentPreset;
  customColor: string;
  showTemperature: boolean;
  temperature: number;
  temperatureLabel: string;
  showRhythm: boolean;
  rhythmSpeed: 1 | 2 | 3;
  showComments: boolean;
  showMotes: boolean;
  showBackdropGlow: boolean;
  showBlackHole: boolean;
  showPlanets: boolean;
  showSnow: boolean;
  emphasisPopup: boolean;
  emphasisHighlight: boolean;
  customWords: string;
};

export const DEFAULT_STUDIO_PREFS: LyricsStudioPrefs = {
  accentPreset: 'white',
  customColor: '#ffffff',
  showTemperature: false,
  temperature: 36.6,
  temperatureLabel: '',
  showRhythm: true,
  rhythmSpeed: 2,
  showComments: true,
  showMotes: false,
  showBackdropGlow: false,
  showBlackHole: true,
  showPlanets: true,
  showSnow: true,
  emphasisPopup: true,
  emphasisHighlight: true,
  customWords: '',
};

const STORAGE_KEY = 'scd:lyrics-studio-prefs:v1';
const EVENT_NAME = 'scd:lyrics-studio-changed';

export const ACCENT_PRESETS: ReadonlyArray<{
  id: Exclude<LyricsAccentPreset, 'custom'>;
  hex: string;
  rgb: string;
  glowRgb: string;
  labelRu: string;
  labelEn: string;
}> = [
  {
    id: 'red',
    hex: '#ff4e46',
    rgb: '255 78 70',
    glowRgb: '255 69 58',
    labelRu: 'Красный',
    labelEn: 'Red',
  },
  {
    id: 'blue',
    hex: '#4aa3ff',
    rgb: '74 163 255',
    glowRgb: '56 152 255',
    labelRu: 'Синий',
    labelEn: 'Blue',
  },
  {
    id: 'white',
    hex: '#ffffff',
    rgb: '255 255 255',
    glowRgb: '235 242 255',
    labelRu: 'Белый',
    labelEn: 'White',
  },
  {
    id: 'black',
    hex: '#101014',
    rgb: '16 16 20',
    glowRgb: '255 255 255',
    labelRu: 'Чёрный',
    labelEn: 'Black',
  },
];

function hexToRgbTriplet(hex: string): string {
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return '255 78 70';
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return `${r} ${g} ${b}`;
}

export function resolveAccentColors(prefs: LyricsStudioPrefs): {
  hex: string;
  rgb: string;
  glowRgb: string;
  isDark: boolean;
} {
  if (prefs.accentPreset === 'custom') {
    const rgb = hexToRgbTriplet(prefs.customColor);
    const parts = rgb.split(' ').map(Number);
    const lum = (0.2126 * (parts[0] ?? 255) + 0.7152 * (parts[1] ?? 78) + 0.0722 * (parts[2] ?? 70)) / 255;
    return {
      hex: prefs.customColor,
      rgb,
      glowRgb: lum < 0.16 ? '255 255 255' : rgb,
      isDark: lum < 0.16,
    };
  }
  const found = ACCENT_PRESETS.find((p) => p.id === prefs.accentPreset) ?? {
    id: 'red' as const,
    hex: '#ff4e46',
    rgb: '255 78 70',
    glowRgb: '255 69 58',
    labelRu: 'Красный',
    labelEn: 'Red',
  };
  return {
    hex: found.hex,
    rgb: found.rgb,
    glowRgb: found.glowRgb,
    isDark: found.id === 'black',
  };
}

export function readStudioPrefs(): LyricsStudioPrefs {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STUDIO_PREFS;
    const parsed = JSON.parse(raw) as Partial<LyricsStudioPrefs>;
    return { ...DEFAULT_STUDIO_PREFS, ...parsed };
  } catch {
    return DEFAULT_STUDIO_PREFS;
  }
}

export function writeStudioPrefs(next: LyricsStudioPrefs): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: next }));
}

export function updateStudioPrefs(patch: Partial<LyricsStudioPrefs>): void {
  const current = readStudioPrefs();
  writeStudioPrefs({ ...current, ...patch });
}

export function useStudioPrefs(): LyricsStudioPrefs {
  const [prefs, setPrefs] = useState(readStudioPrefs);
  useEffect(() => {
    const onChange = (e: Event) => {
      const detail = (e as CustomEvent<LyricsStudioPrefs>).detail;
      setPrefs(detail ?? readStudioPrefs());
    };
    window.addEventListener(EVENT_NAME, onChange);
    return () => window.removeEventListener(EVENT_NAME, onChange);
  }, []);
  return prefs;
}

export function parseCustomWords(raw: string): string[] {
  return raw
    .split(/[,;\n]+/)
    .map((w) => w.trim().toLowerCase().replace(/ё/g, 'е'))
    .filter((w) => w.length >= 2);
}
