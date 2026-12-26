import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const DIST_HTML = resolve(__dirname, '..', 'dist', 'index.html');

const TRACK_URN = 'soundcloud:tracks:demo1';
const DURATION_SEC = 87;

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
const NOW = Date.now();
const START_POS = 24;

const slices = [
  ['auth.session', {
    loggedIn: true,
    validated: true,
    premium: true,
    user: { id: 1, urn: 'soundcloud:users:1', username: 'demo', avatar_url: null, full_name: 'Demo' },
    recovery: { kind: 'none' },
  }],
  ['api.hosts', { offlineBypass: true, api: 'ok', stream: 'ok' }],
  ['ui.perf', {
    perfMode: 'normal',
    software: false,
    light: false,
    glow: true,
    blurScale: 1,
    crateMaxLayers: 8,
    authStarRatio: 1,
    trayStockOpacity: 0.9,
  }],
  ['settings.core', {
    language: 'ru',
    lyricsHighlight: 'word',
    lyricsVisualizer: false,
    videoPlace: 'cover',
    videoCoverOpacity: 1,
  }],
  ['settings.desktop', {
    playerSeekStyle: 'waveform',
    miniPlayerOpacity: 0.9,
    miniPlayerSolid: false,
    miniPlayerMode: 'normal',
    miniPlayerGameLook: 'compact',
    miniPlayerGameAnimations: true,
    uiScale: 100,
    coverTint: false,
    coverAccent: false,
  }],
  ['ui.route', { pathname: '/home', page: 'home', settingsSection: null, nav: 0 }],
  ['ui.home_layout', { blocks: ['river'], allStations: [], authenticated: true, premium: true }],
  ['ui.shell', {
    queueOpen: false,
    lyricsOpen: true,
    shortcutsOpen: false,
    soundOpen: false,
    soundSection: 'main',
  }],
  ['ui.lyrics_panel', {
    open: true,
    tab: 'lyrics',
    rightPanelOpen: true,
    splitRatio: 0.5,
    coverBoxOpacity: 1,
    urn: TRACK_URN,
    lyricsKey: `lyrics:${TRACK_URN}`,
    isLocal: false,
  }],
  ['ui.player_track', {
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
  }],
  ['ui.player_reactions', {
    urn: TRACK_URN,
    usable: true,
    liked: true,
    superliked: false,
    disliked: false,
  }],
  ['palette.current', {
    cover: {
      average: [118, 42, 42],
      tintPrimary: [90, 36, 36],
      tintSecondary: [32, 32, 38],
      accent: '#ffffff',
    },
  }],
  ['player.queue', { shuffle: false, repeat: 'one', items: [TRACK_URN], index: 0 }],
  ['player.now', {
    track: TRACK_URN,
    playing: true,
    volume: 82,
    mutedVolume: 82,
    rate: 1,
    pitch: 0,
    pitchMode: 'manual',
    pitchEffective: 0,
    abLoop: null,
    quality: 'SQ',
    source: 'online',
    playSeq: 1,
  }],
  ['player.clock', { pos: START_POS, at: NOW, rate: 1, playing: true }],
  ['lyrics.active', { track: TRACK_URN, rev: 1, line: 5, speech: null, word: null }],
  [`lyrics:${TRACK_URN}`, {
    status: 'ready',
    track: TRACK_URN,
    rev: 1,
    source: 'lrclib',
    synced: true,
    lines: LYRIC_LINES,
    plain: LYRIC_LINES.map((l) => l.text),
    title: 'болен',
    artist: 'dope17, mapt0v',
  }],
  ['player.cuts', {
    urn: TRACK_URN,
    durationSec: DURATION_SEC,
    saved: true,
    enabled: false,
    segments: [{ start: 30, end: 57 }],
    totalSec: 27,
  }],
];

const snapshot = {
  type: 'snapshot',
  slices: slices.map(([key, value]) => ({ key, version: 1, value })),
};

const bootTag = `<script id="scd-boot" type="application/json">${JSON.stringify(snapshot).replace(/<\//g, '<\\/')}</script>`;

const shimScript = `<script>
(function(){
  var lines = ${JSON.stringify(LYRIC_LINES.map((l) => l.time))};
  var pos = ${START_POS};
  var playing = true;
  var dur = ${DURATION_SEC};
  var urn = ${JSON.stringify(TRACK_URN)};
  var ver = 10;
  var lastLine = 5;
  var wsListeners = [];

  function emit(msg) {
    var raw = JSON.stringify(msg);
    wsListeners.forEach(function(ws){
      try { if (ws.onmessage) ws.onmessage({ data: raw }); } catch(e){}
    });
  }

  function FakeWS() {
    var self = this;
    this.readyState = 1;
    this.binaryType = 'arraybuffer';
    wsListeners.push(this);
    setTimeout(function(){ if (self.onopen) self.onopen({}); }, 10);
  }
  FakeWS.OPEN = 1;
  FakeWS.CLOSED = 3;
  FakeWS.prototype.send = function(){};
  FakeWS.prototype.close = function(){ this.readyState = 3; };
  window.WebSocket = FakeWS;

  var origFetch = window.fetch ? window.fetch.bind(window) : null;
  window.fetch = function(input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.indexOf('/rpc') !== -1 || url.indexOf('/auth') !== -1) {
      var body = {};
      try { body = init && init.body ? JSON.parse(init.body) : {}; } catch(e){}
      var m = body.method || '';
      if (m === 'player.toggle' || m === 'player.play_pause') {
        playing = !playing;
        emit({ type: 'slice', key: 'player.now', version: ++ver, value: { track: urn, playing: playing, volume: 82, mutedVolume: 82, rate: 1, pitch: 0, pitchMode: 'manual', pitchEffective: 0, abLoop: null, quality: 'SQ', source: 'online', playSeq: 1 } });
        emit({ type: 'slice', key: 'player.clock', version: ++ver, value: { pos: pos, at: Date.now(), rate: 1, playing: playing } });
      } else if (m === 'player.seek' && typeof body.params?.pos === 'number') {
        pos = Math.max(0, Math.min(dur, body.params.pos));
        emit({ type: 'slice', key: 'player.clock', version: ++ver, value: { pos: pos, at: Date.now(), rate: 1, playing: playing } });
      } else if (m === 'ui.lyrics_panel_set') {
        var open = body.params && typeof body.params.open === 'boolean' ? body.params.open : true;
        var tab = (body.params && body.params.tab) || 'lyrics';
        emit({ type: 'slice', key: 'ui.lyrics_panel', version: ++ver, value: { open: open, tab: tab, rightPanelOpen: true, splitRatio: 0.5, coverBoxOpacity: 1, urn: urn, lyricsKey: 'lyrics:' + urn, isLocal: false } });
        emit({ type: 'slice', key: 'ui.shell', version: ++ver, value: { queueOpen: false, lyricsOpen: open, shortcutsOpen: false, soundOpen: false, soundSection: 'main' } });
      }
      return Promise.resolve(new Response(JSON.stringify({ ok: true, result: null }), { status: 200, headers: { 'content-type': 'application/json' } }));
    }
    return origFetch ? origFetch(input, init) : Promise.reject(new Error('offline'));
  };

  setInterval(function(){
    if (!playing) return;
    pos += 0.5;
    if (pos >= dur) pos = 0;
    var li = 0;
    for (var i = 0; i < lines.length; i++) { if (lines[i] <= pos) li = i; else break; }
    emit({ type: 'slice', key: 'player.clock', version: ++ver, value: { pos: pos, at: Date.now(), rate: 1, playing: true } });
    if (li !== lastLine) {
      lastLine = li;
      emit({ type: 'slice', key: 'lyrics.active', version: ++ver, value: { track: urn, rev: 1, line: li, speech: null, word: null } });
    }
  }, 500);
})();
</script>`;

let html = readFileSync(DIST_HTML, 'utf8');
html = html.replace('</head>', `${bootTag}\n${shimScript}\n</head>`);
html = html.replace('<title>SoundCloud Desktop</title>', '<title>SoundCloud BlackHole</title>');
writeFileSync(DIST_HTML, html, 'utf8');
console.log('[inject-android-boot] Injected standalone boot snapshot + offline shim into dist/index.html');
