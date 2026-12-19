import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = Number(process.env.DEMO_PORT || 4173);
const HOST = '127.0.0.1';
const __dirname = fileURLToPath(new URL('.', import.meta.url));
const DIST_DIR = resolve(__dirname, '..', 'dist');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

const TRACK_URN = 'soundcloud:tracks:demo1';
const DURATION_SEC = 87;

const BAND_FREQS = ['32', '64', '125', '250', '500', '1K', '2K', '4K', '8K', '16K'];
const PRESETS = {
  flat: { name: 'Плоский', gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  electronic: { name: 'Электроника', gains: [3.5, 2.5, 0.5, -1, -1.5, 0.5, 1.5, 2.5, 3, 2.5] },
  classical: { name: 'Классика', gains: [0, 0, 0, 0, 0, 0, -1.5, -1.5, -2, -2.5] },
  loudness: { name: 'Громкость', gains: [4, 3, 0, 0, -1, 0, -1, -2, 3, 1.5] },
  vshape: { name: 'V-образный', gains: [4.5, 3, 0.5, -2, -3, -2, 0.5, 2.5, 4, 4.5] },
  night: { name: 'Ночной', gains: [-1.5, -1, 0.5, 2, 3, 3, 2, 0.5, -1.5, -2.5] },
};

function buildEqCurve(gains, w = 400, h = 100) {
  const step = w / 9;
  const pts = gains.map((g, i) => ({
    x: Number((i * step).toFixed(1)),
    y: Number((h / 2 - (g / 12) * (h * 0.42)).toFixed(1)),
  }));
  let d = `M${pts[0].x},${pts[0].y}`;
  for (let i = 1; i < pts.length; i += 1) {
    const cx = ((pts[i - 1].x + pts[i].x) / 2).toFixed(1);
    d += ` C${cx},${pts[i - 1].y} ${cx},${pts[i].y} ${pts[i].x},${pts[i].y}`;
  }
  return { curve: d, points: pts };
}

function makeLines() {
  const raw = [
    [0, 'I am alive'],
    [3.2, 'Болен, не помогают препараты, да, я болен'],
    [8.0, 'Она спасёт меня, она снова зароллит'],
    [13.0, 'Взрываю три, мне уже всё равно на здоровье'],
    [18.0, 'Болен тобой, болен тревогой, да, я болен'],
    [23.5, 'Болен, не помогают препараты, да, я болен'],
    [29.5, 'Она спасёт меня, она снова зароллит'],
    [34.5, 'Взрываю три, мне уже всё равно на здоровье'],
    [40.0, 'Болен тобой, болен тревогой, да, я болен (Да, я болен)'],
    [46.5, 'Болен, не помогают препараты, да, я болен'],
    [52.5, 'Она спасёт меня, она снова зароллит'],
    [58.0, 'Болен тобой, болен тревогой, да, я болен'],
    [64.5, 'Тишина в наушниках, но ритм не отпускает'],
    [71.0, 'Снова ставлю этот отрезок на повтор'],
    [78.0, 'Болен, не помогают препараты, да, я болен'],
  ];
  return raw.map(([t, text], i) => {
    const next = raw[i + 1]?.[0] ?? DURATION_SEC;
    return {
      time: t,
      text,
      pause: false,
      duration: Number(Math.max(1.5, next - t).toFixed(2)),
      words: false,
      marks: [
        { t, p: 0 },
        { t: next, p: 1 },
      ],
    };
  });
}

const LYRIC_LINES = makeLines();
const COMMENTS = [
  { urn: 'soundcloud:comments:1', ts: 4000, user: 'arxive', body: 'На 0:04 просто мурашки' },
  { urn: 'soundcloud:comments:2', ts: 18500, user: 'kiryha', body: 'С 0:30 до 0:57 самый лучший кусок трека' },
  { urn: 'soundcloud:comments:3', ts: 31000, user: 'n1ght', body: 'Поставил отрезок на повтор, идеально' },
  { urn: 'soundcloud:comments:4', ts: 42000, user: 'mira', body: 'Бит и сведение очень чистые' },
  { urn: 'soundcloud:comments:5', ts: 54000, user: 'vanya', body: 'Этот припев зашёл с первого раза' },
];

const versions = new Map();
const state = new Map();
const clients = new Set();

let currentPos = 34;
let playing = true;
let rate = 1;
let pitch = -1.5;
let eqEnabled = true;
let eqPreset = 'night';
let eqGains = [...PRESETS.night.gains];
let fxEnabled = false;
let fxPreset = 'off';
let abLoop = null;
let cuts = {
  urn: TRACK_URN,
  durationSec: DURATION_SEC,
  saved: true,
  enabled: true,
  segments: [{ start: 30, end: 57 }],
  totalSec: 27,
};
let shell = {
  queueOpen: false,
  lyricsOpen: false,
  shortcutsOpen: false,
  soundOpen: true,
  soundSection: 'main',
};
let lyricsPanelTab = 'lyrics';
let lyricsRightOpen = true;
let lyricsSplit = 0.5;
let volume = 82;
let lastTickMs = Date.now();
let liked = true;
let shuffle = false;
let repeat = 'one';

function setSlice(key, value) {
  const nextVer = (versions.get(key) ?? 0) + 1;
  versions.set(key, nextVer);
  if (value === null) state.delete(key);
  else state.set(key, value);
  const msg = JSON.stringify({ type: 'slice', key, version: nextVer, value });
  for (const ws of clients) {
    if (ws.subs.some((k) => (k.endsWith(':') ? key.startsWith(k) : k === key))) {
      sendWs(ws.socket, msg);
    }
  }
}

function buildSoundView() {
  return {
    gains: eqGains.map((g) => `${g > 0 ? '+' : ''}${g.toFixed(1)}`),
    gainTop: '+12',
    gainBottom: '-12',
    preamp: '-1.5',
    fx: { reverb: '0%', room: '50%', warmth: '55%', eightDHz: '0.15', bassDb: '0' },
    rate: { value: rate, text: `${rate.toFixed(2).replace(/\.00$/, '')}x`, changed: Math.abs(rate - 1) > 0.01, rest: 1, min: 0.5, max: 2, step: 0.01 },
    speedPresets: [0.75, 0.9, 1, 1.1, 1.25, 1.5].map((r) => ({ rate: r, text: `${r}x` })),
    pitch: { value: pitch, text: `${pitch > 0 ? '+' : ''}${pitch.toFixed(1)}`, changed: Math.abs(pitch) > 0.01, rest: 0, min: -12, max: 12, step: 0.5 },
    pitchAuto: false,
    sleepMinutes: [15, 30, 45, 60],
  };
}

function buildEqSlice() {
  const { curve, points } = buildEqCurve(eqGains);
  return {
    enabled: eqEnabled,
    gains: [...eqGains],
    preset: eqPreset,
    preamp: null,
    autoPreamp: -1.5,
    clipping: false,
    changed: true,
    curve,
    points,
  };
}

function publishClock() {
  setSlice('player.clock', { pos: currentPos, at: Date.now(), rate, playing });
}

function activeLineIndex(pos) {
  let idx = 0;
  for (let i = 0; i < LYRIC_LINES.length; i += 1) {
    if (LYRIC_LINES[i].time <= pos) idx = i;
    else break;
  }
  return idx;
}

function publishLyricsActive() {
  setSlice('lyrics.active', {
    track: TRACK_URN,
    rev: 1,
    line: activeLineIndex(currentPos),
    speech: null,
    word: null,
  });
}

function publishShell() {
  setSlice('ui.shell', { ...shell });
  setSlice('ui.lyrics_panel', {
    open: shell.lyricsOpen,
    tab: lyricsPanelTab,
    rightPanelOpen: lyricsRightOpen,
    splitRatio: lyricsSplit,
    coverBoxOpacity: 1,
    urn: TRACK_URN,
    lyricsKey: `lyrics:${TRACK_URN}`,
    isLocal: false,
  });
}

function publishNow() {
  setSlice('player.now', {
    track: TRACK_URN,
    playing,
    volume,
    mutedVolume: 82,
    rate,
    pitch,
    pitchMode: 'manual',
    pitchEffective: pitch,
    abLoop,
    quality: 'SQ',
    source: 'online',
    playSeq: 1,
  });
}

function seedAll() {
  setSlice('auth.session', {
    loggedIn: true,
    validated: true,
    premium: true,
    user: { id: 1, urn: 'soundcloud:users:1', username: 'demo', avatar_url: null, full_name: 'Demo' },
    recovery: { kind: 'none' },
  });
  setSlice('api.hosts', { offlineBypass: true, api: 'ok', stream: 'ok' });
  setSlice('ui.perf', {
    perfMode: 'normal',
    software: false,
    light: false,
    glow: true,
    blurScale: 1,
    crateMaxLayers: 8,
    authStarRatio: 1,
    trayStockOpacity: 0.9,
  });
  setSlice('settings.core', {
    language: 'ru',
    lyricsHighlight: 'word',
    lyricsVisualizer: false,
    videoPlace: 'cover',
    videoCoverOpacity: 1,
  });
  setSlice('settings.desktop', {
    playerSeekStyle: 'waveform',
    miniPlayerOpacity: 0.9,
    miniPlayerSolid: false,
    miniPlayerMode: 'normal',
    miniPlayerGameLook: 'compact',
    miniPlayerGameAnimations: true,
    uiScale: 100,
    coverTint: false,
    coverAccent: false,
  });
  setSlice('ui.appearance_meta', {
    presets: [],
    accents: ['#ff5500', '#ffffff'],
    fonts: [],
    uiScales: [80, 90, 100, 110, 125],
    uiScaleDefault: 100,
    wallpaperDim: { min: 0, max: 1, step: 0.05, default: 0.5 },
    wallpaperOpacity: { min: 0, max: 1, step: 0.05, default: 0.5 },
    wallpaperBlur: { min: 0, max: 40, step: 1, default: 12 },
    deckCoverOpacity: { min: 0, max: 1, step: 0.05, default: 0.4 },
    miniPlayerOpacity: { min: 0.2, max: 1, step: 0.05, default: 0.9 },
    wallpaperSources: [],
    wallpaperColors: [],
    rotationMinutes: [15, 30, 60],
    defaultRotationMinutes: 30,
    defaultAccent: '#ff5500',
    defaultBg: '#0d0d10',
    catalogSearchFrom: 2,
    fontNameMax: 40,
    themeGuideUrl: '',
    wallhavenKeyUrl: '',
    isMacos: false,
  });
  setSlice('ui.route', { pathname: '/home', page: 'home', settingsSection: null, nav: 0 });
  setSlice('ui.home_layout', { blocks: ['river'], allStations: [], authenticated: true, premium: true });
  setSlice('ui.player_track', {
    urn: TRACK_URN,
    isLocal: false,
    title: 'болен',
    artist: 'dope17, mapt0v',
    coverRaw: null,
    primaryArtistId: '1',
    userUrn: 'soundcloud:users:1',
    artistRoute: null,
    albumRoute: null,
    albumTitle: null,
    quality: 'SQ',
    durationMs: DURATION_SEC * 1000,
    rating: { tier: 'A', quality: 'SQ' },
    hasVideo: false,
  });
  setSlice('ui.player_reactions', {
    urn: TRACK_URN,
    usable: true,
    liked,
    superliked: false,
    disliked: false,
  });
  setSlice('palette.current', {
    cover: {
      average: [118, 42, 42],
      tintPrimary: [90, 36, 36],
      tintSecondary: [32, 32, 38],
      accent: '#ffffff',
    },
  });
  setSlice('player.queue', { shuffle, repeat, items: [TRACK_URN], index: 0 });
  setSlice('sound.catalog', {
    effects: ['off', 'slowedReverb', 'spedUp', 'eightD', 'bass'].map((p) => ({
      preset: p,
      rate: p === 'slowedReverb' ? 0.85 : p === 'spedUp' ? 1.2 : 1,
      reverb: p === 'slowedReverb' ? 0.6 : 0,
      room: 0.5,
      warmth: 0.55,
      eightD: p === 'eightD',
      eightDHz: 0.18,
      bassDb: p === 'bass' ? 6 : 0,
    })),
    reverbPresets: [
      { id: 'room', reverb: 0.35, room: 0.4, warmth: 0.6 },
      { id: 'hall', reverb: 0.65, room: 0.78, warmth: 0.45 },
      { id: 'air', reverb: 0.45, room: 0.6, warmth: 0.3 },
    ],
    fxRanges: {
      reverb: { min: 0, max: 1, step: 0.01 },
      room: { min: 0, max: 1, step: 0.01 },
      warmth: { min: 0, max: 1, step: 0.01 },
      eightDHz: { min: 0.05, max: 0.6, step: 0.01 },
      bassDb: { min: 0, max: 12, step: 0.5 },
    },
    eq: {
      bands: BAND_FREQS.map((label, i) => ({ index: i, label, hz: i })),
      gain: { min: -12, max: 12, step: 0.5 },
      preamp: { min: -12, max: 12, step: 0.5 },
      nameMax: 32,
      customLimit: 10,
      curveWidth: 400,
      curveHeight: 100,
    },
  });
  setSlice('sound.presets', {
    items: Object.entries(PRESETS).map(([id, p]) => ({ id, name: p.name, own: false })),
    full: false,
  });
  setSlice('sound.effects', {
    enabled: fxEnabled,
    preset: fxPreset,
    active: fxPreset,
    locked: false,
    reverb: 0,
    room: 0.5,
    warmth: 0.55,
    eightD: false,
    eightDHz: 0.15,
    bassDb: 0,
  });
  setSlice('sound.eq', buildEqSlice());
  setSlice('sound.tokens', { tokens: [], speaks: false, changed: true });
  setSlice('sound.track', { saved: true });
  setSlice('ui.sound', buildSoundView());
  setSlice('ui.track_cuts', cuts);
  setSlice(`lyrics:${TRACK_URN}`, {
    status: 'synced',
    rev: 1,
    polling: false,
    source: 'lrclib',
    language: 'ru',
    own: false,
    lrclibId: 1,
    unsynced: false,
    plain: LYRIC_LINES.map((l) => l.text).join('\n'),
    lines: LYRIC_LINES,
    offset: 0,
    edit: 'find',
  });
  setSlice('lyrics.comments', {
    track: TRACK_URN,
    loading: false,
    items: COMMENTS.map((c) => c.urn),
    active: 1,
    shown: null,
  });
  for (const c of COMMENTS) {
    setSlice(`comment:${c.urn}`, {
      urn: c.urn,
      body: c.body,
      timestamp: c.ts,
      created_at: new Date(Date.now() - 3600_000).toISOString(),
      user: { id: 1, urn: 'soundcloud:users:2', username: c.user, avatar_url: null },
    });
  }
  setSlice('miniplayer.status', {
    open: false,
    mode: 'normal',
    gameLook: 'compact',
    gameAnimations: true,
    clickThrough: false,
    onTopAvailable: true,
    onTopUnavailableReason: null,
  });
  publishNow();
  publishClock();
  publishLyricsActive();
  publishShell();
}

seedAll();

// Live playback clock + Track Cuts enforcement!
setInterval(() => {
  const now = Date.now();
  const dt = Math.min(1, (now - lastTickMs) / 1000);
  lastTickMs = now;
  if (!playing) return;
  currentPos += dt * rate;
  if (cuts.saved && cuts.enabled && cuts.segments.length > 0) {
    const first = cuts.segments[0];
    const last = cuts.segments[cuts.segments.length - 1];
    if (currentPos < first.start - 0.35 || currentPos >= last.end - 0.08) {
      currentPos = first.start;
    } else {
      for (let i = 0; i < cuts.segments.length - 1; i += 1) {
        if (currentPos >= cuts.segments[i].end - 0.08 && currentPos < cuts.segments[i + 1].start - 0.35) {
          currentPos = cuts.segments[i + 1].start;
          break;
        }
      }
    }
  } else if (currentPos >= DURATION_SEC) {
    currentPos = 0;
  }
  publishClock();
  publishLyricsActive();
}, 250);

function handleRpc(method, args) {
  switch (method) {
    case 'ui.set_sound_open':
      shell.soundOpen = Boolean(args?.open);
      publishShell();
      return shell;
    case 'ui.toggle_sound':
      shell.soundOpen = !shell.soundOpen;
      publishShell();
      return shell;
    case 'ui.open_sound_section':
      shell.soundOpen = true;
      shell.soundSection = args?.section || 'main';
      publishShell();
      return shell;
    case 'ui.toggle_sound_section':
      shell.soundSection = shell.soundSection === args?.section ? 'main' : args?.section || 'main';
      publishShell();
      return shell;
    case 'ui.set_lyrics_open':
      shell.lyricsOpen = Boolean(args?.open);
      publishShell();
      return shell;
    case 'ui.toggle_lyrics':
      shell.lyricsOpen = !shell.lyricsOpen;
      publishShell();
      return shell;
    case 'ui.lyrics_set_tab':
      lyricsPanelTab = args?.tab || 'lyrics';
      lyricsRightOpen = true;
      publishShell();
      return state.get('ui.lyrics_panel');
    case 'ui.lyrics_toggle_right':
      lyricsRightOpen = !lyricsRightOpen;
      publishShell();
      return state.get('ui.lyrics_panel');
    case 'ui.lyrics_set_split':
      lyricsSplit = Math.max(0.32, Math.min(0.68, Number(args?.ratio) || 0.5));
      publishShell();
      return state.get('ui.lyrics_panel');
    case 'player.toggle':
      playing = !playing;
      publishNow();
      publishClock();
      return null;
    case 'player.seek':
      currentPos = Math.max(0, Math.min(DURATION_SEC, Number(args?.pos) || 0));
      publishClock();
      publishLyricsActive();
      return null;
    case 'player.prev':
      currentPos = cuts.saved && cuts.enabled ? cuts.segments[0].start : 0;
      publishClock();
      publishLyricsActive();
      return null;
    case 'player.next':
      currentPos = cuts.saved && cuts.enabled ? cuts.segments[0].start : 0;
      publishClock();
      publishLyricsActive();
      return null;
    case 'player.set_rate':
      rate = Math.max(0.5, Math.min(2, Number(args?.rate) || 1));
      publishNow();
      publishClock();
      setSlice('ui.sound', buildSoundView());
      return null;
    case 'player.reset_rate':
      rate = 1;
      publishNow();
      publishClock();
      setSlice('ui.sound', buildSoundView());
      return null;
    case 'player.set_pitch':
      pitch = Math.max(-12, Math.min(12, Number(args?.pitch) || 0));
      publishNow();
      setSlice('ui.sound', buildSoundView());
      return null;
    case 'player.set_volume':
      volume = Math.max(0, Math.min(150, Number(args?.volume) || 0));
      publishNow();
      return null;
    case 'player.toggle_repeat':
      repeat = repeat === 'off' ? 'all' : repeat === 'all' ? 'one' : 'off';
      setSlice('player.queue', { shuffle, repeat, items: [TRACK_URN], index: 0 });
      return null;
    case 'player.toggle_shuffle':
      shuffle = !shuffle;
      setSlice('player.queue', { shuffle, repeat, items: [TRACK_URN], index: 0 });
      return null;
    case 'sound.set_eq_enabled':
      eqEnabled = Boolean(args?.on);
      setSlice('sound.eq', buildEqSlice());
      return null;
    case 'sound.apply_eq_preset':
      if (PRESETS[args?.id]) {
        eqPreset = args.id;
        eqGains = [...PRESETS[args.id].gains];
        setSlice('sound.eq', buildEqSlice());
        setSlice('ui.sound', buildSoundView());
      }
      return null;
    case 'sound.set_eq_band':
      if (typeof args?.band === 'number' && typeof args?.gain === 'number') {
        eqGains[args.band] = Math.max(-12, Math.min(12, args.gain));
        eqPreset = 'custom';
        setSlice('sound.eq', buildEqSlice());
        setSlice('ui.sound', buildSoundView());
      }
      return null;
    case 'sound.select_effect':
      fxPreset = args?.preset || 'off';
      fxEnabled = fxPreset !== 'off';
      setSlice('sound.effects', {
        ...state.get('sound.effects'),
        enabled: fxEnabled,
        preset: fxPreset,
        active: fxPreset,
      });
      return null;
    case 'ui.sound_mark_loop':
      if (args?.bound === 'a') abLoop = { a: Math.floor(currentPos), b: abLoop?.b ?? null };
      else if (abLoop) abLoop = { a: abLoop.a, b: Math.max(abLoop.a + 1, Math.floor(currentPos)) };
      publishNow();
      return null;
    case 'player.ab_clear':
      abLoop = null;
      publishNow();
      return null;
    case 'ui.track_cuts_save': {
      const segs = (args?.segments || [])
        .map((s) => ({ start: Math.max(0, Number(s.start) || 0), end: Math.min(DURATION_SEC, Number(s.end) || DURATION_SEC) }))
        .filter((s) => s.end - s.start >= 0.5)
        .sort((a, b) => a.start - b.start);
      cuts = {
        urn: TRACK_URN,
        durationSec: DURATION_SEC,
        saved: segs.length > 0,
        enabled: segs.length > 0,
        segments: segs,
        totalSec: segs.reduce((sum, s) => sum + (s.end - s.start), 0),
      };
      if (segs.length > 0 && (currentPos < segs[0].start || currentPos >= segs[segs.length - 1].end)) {
        currentPos = segs[0].start;
        publishClock();
      }
      setSlice('ui.track_cuts', cuts);
      return cuts;
    }
    case 'ui.track_cuts_clear':
      cuts = { urn: TRACK_URN, durationSec: DURATION_SEC, saved: false, enabled: false, segments: [], totalSec: 0 };
      setSlice('ui.track_cuts', cuts);
      return cuts;
    case 'ui.track_cuts_set_enabled':
      cuts = { ...cuts, enabled: Boolean(args?.enabled) };
      setSlice('ui.track_cuts', cuts);
      return cuts;
    case 'ui.track_cuts_use_ab':
      if (!abLoop) return cuts;
      return handleRpc('ui.track_cuts_save', {
        urn: TRACK_URN,
        segments: [{ start: abLoop.a, end: abLoop.b ?? DURATION_SEC }],
      });
    case 'library.like':
      liked = Boolean(args?.on);
      setSlice('ui.player_reactions', { urn: TRACK_URN, usable: true, liked, superliked: false, disliked: false });
      return null;
    case 'waveform.bars':
      return {
        bars: Array.from({ length: Number(args?.count) || 96 }, (_, i) => {
          const wave = Math.sin((i / 96) * Math.PI);
          return Number((0.18 + wave * 0.48 + ((i * 37) % 100) / 360).toFixed(3));
        }),
      };
    default:
      return null;
  }
}

// Minimal RFC 6455 text WebSocket helpers
function sendWs(socket, text) {
  const payload = Buffer.from(text);
  let header;
  if (payload.length < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x81;
    header[1] = payload.length;
  } else if (payload.length < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(payload.length, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(payload.length), 2);
  }
  try {
    socket.write(Buffer.concat([header, payload]));
  } catch {
    // closed
  }
}

function decodeWsFrames(buf, onText) {
  let offset = 0;
  while (offset + 2 <= buf.length) {
    const b1 = buf[offset];
    const b2 = buf[offset + 1];
    const opcode = b1 & 0x0f;
    const masked = (b2 & 0x80) !== 0;
    let len = b2 & 0x7f;
    let hdr = 2;
    if (len === 126) {
      if (offset + 4 > buf.length) break;
      len = buf.readUInt16BE(offset + 2);
      hdr = 4;
    } else if (len === 127) {
      if (offset + 10 > buf.length) break;
      len = Number(buf.readBigUInt64BE(offset + 2));
      hdr = 10;
    }
    const maskBytes = masked ? 4 : 0;
    if (offset + hdr + maskBytes + len > buf.length) break;
    const data = Buffer.from(buf.subarray(offset + hdr + maskBytes, offset + hdr + maskBytes + len));
    if (masked) {
      const mask = buf.subarray(offset + hdr, offset + hdr + 4);
      for (let i = 0; i < data.length; i += 1) data[i] ^= mask[i % 4];
    }
    if (opcode === 0x01) onText(data.toString('utf8'));
    else if (opcode === 0x08) return null;
    offset += hdr + maskBytes + len;
  }
  return buf.subarray(offset);
}

const server = createServer((req, res) => {
  const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);

  if (url.pathname.startsWith('/rpc/') && req.method === 'POST') {
    const method = url.pathname.slice(5);
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      let args = null;
      try { args = body ? JSON.parse(body) : null; } catch { args = null; }
      const out = handleRpc(method, args);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(out ?? null));
    });
    return;
  }

  let filePath = join(DIST_DIR, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
  if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
    filePath = join(DIST_DIR, 'index.html');
  }
  const mime = MIME[extname(filePath).toLowerCase()] || 'application/octet-stream';
  res.writeHead(200, { 'content-type': mime });
  res.end(readFileSync(filePath));
});

server.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'];
  if (!key) {
    socket.destroy();
    return;
  }
  const accept = createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
  socket.write(
    `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`,
  );

  const client = { socket, subs: [] };
  clients.add(client);
  let rest = Buffer.alloc(0);

  socket.on('data', (chunk) => {
    rest = Buffer.concat([rest, chunk]);
    const next = decodeWsFrames(rest, (text) => {
      let msg;
      try { msg = JSON.parse(text); } catch { return; }
      if (msg.type === 'subscribe' && Array.isArray(msg.keys)) {
        for (const k of msg.keys) {
          if (!client.subs.includes(k)) client.subs.push(k);
        }
        const slices = [];
        for (const [k, v] of state.entries()) {
          if (msg.keys.some((w) => (w.endsWith(':') ? k.startsWith(w) : w === k))) {
            slices.push({ key: k, version: versions.get(k) ?? 1, value: v });
          }
        }
        sendWs(socket, JSON.stringify({ type: 'snapshot', keys: msg.keys, slices }));
      } else if (msg.type === 'unsubscribe' && Array.isArray(msg.keys)) {
        client.subs = client.subs.filter((k) => !msg.keys.includes(k));
      }
    });
    if (next === null) {
      socket.end();
      return;
    }
    rest = next;
  });

  socket.on('close', () => clients.delete(client));
  socket.on('error', () => clients.delete(client));
});

server.listen(PORT, HOST, () => {
  console.log(`DEMO_READY: http://${HOST}:${PORT}/`);
});
