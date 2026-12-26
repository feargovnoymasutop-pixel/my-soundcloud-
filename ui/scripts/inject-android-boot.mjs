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
const START_POS = 0;

const slices = [
  ['auth.session', {
    loggedIn: true,
    validated: true,
    premium: true,
    user: { id: 1, urn: 'soundcloud:users:1', username: 'android', avatar_url: null, full_name: 'Android' },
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
    isLocal: true,
  }],
  ['ui.player_track', {
    urn: TRACK_URN,
    isLocal: true,
    title: 'болен (нажми «MP3» сверху)',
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
    playing: false,
    volume: 90,
    mutedVolume: 90,
    rate: 1,
    pitch: 0,
    pitchMode: 'manual',
    pitchEffective: 0,
    abLoop: null,
    quality: 'SQ',
    source: 'local',
    playSeq: 1,
  }],
  ['player.clock', { pos: START_POS, at: NOW, rate: 1, playing: false }],
  ['lyrics.active', { track: TRACK_URN, rev: 1, line: 0, speech: null, word: null }],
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
  var pos = 0;
  var playing = false;
  var dur = ${DURATION_SEC};
  var urn = ${JSON.stringify(TRACK_URN)};
  var ver = 10;
  var lastLine = -1;
  var rev = 1;
  var wsListeners = [];
  var audio = document.createElement('audio');
  audio.preload = 'metadata';
  audio.volume = 0.9;
  var objectUrl = null;

  function emit(msg) {
    var raw = JSON.stringify(msg);
    wsListeners.forEach(function(ws){
      try { if (ws.onmessage) ws.onmessage({ data: raw }); } catch(e){}
    });
  }

  function pushNow() {
    emit({ type: 'slice', key: 'player.now', version: ++ver, value: {
      track: urn, playing: playing, volume: Math.round(audio.volume * 100), mutedVolume: 90,
      rate: audio.playbackRate || 1, pitch: 0, pitchMode: 'manual', pitchEffective: 0,
      abLoop: null, quality: 'SQ', source: 'local', playSeq: 1
    }});
  }

  function pushClock() {
    emit({ type: 'slice', key: 'player.clock', version: ++ver, value: {
      pos: pos, at: Date.now(), rate: audio.playbackRate || 1, playing: playing
    }});
  }

  function syncLyricLine() {
    if (!lines.length) return;
    var li = 0;
    for (var i = 0; i < lines.length; i++) { if (lines[i] <= pos) li = i; else break; }
    if (li !== lastLine) {
      lastLine = li;
      emit({ type: 'slice', key: 'lyrics.active', version: ++ver, value: {
        track: urn, rev: rev, line: li, speech: null, word: null
      }});
    }
  }

  audio.addEventListener('timeupdate', function() {
    pos = audio.currentTime || 0;
    pushClock();
    syncLyricLine();
  });
  audio.addEventListener('loadedmetadata', function() {
    if (isFinite(audio.duration) && audio.duration > 0) {
      dur = audio.duration;
      emit({ type: 'slice', key: 'ui.player_track', version: ++ver, value: {
        urn: urn, isLocal: true, title: window.__scdCurTitle || 'Трек', artist: window.__scdCurArtist || 'Локальный файл',
        coverRaw: null, primaryArtistId: '1', userUrn: 'soundcloud:users:1', artistRoute: null,
        albumRoute: null, albumTitle: null, quality: 'HQ', durationMs: Math.round(dur * 1000),
        rating: { tier: 'A', quality: 'HQ' }, hasVideo: false
      }});
    }
  });
  audio.addEventListener('ended', function() {
    audio.currentTime = 0;
    audio.play().catch(function(){});
  });

  function parseLrc(lrc, fallbackDur) {
    var out = [];
    var re = /\\[(\\d+):(\\d+(?:\\.\\d+)?)\\]\\s*(.*)/g;
    var m;
    while ((m = re.exec(lrc)) !== null) {
      var t = parseInt(m[1], 10) * 60 + parseFloat(m[2]);
      var text = (m[3] || '').trim();
      if (text) out.push({ t: t, text: text });
    }
    return out.map(function(row, i) {
      var next = out[i + 1] ? out[i + 1].t : Math.max(row.t + 3, fallbackDur || 180);
      return {
        time: row.t, text: row.text, pause: false,
        duration: Number(Math.max(1.2, next - row.t).toFixed(2)),
        words: false,
        marks: [{ t: row.t, p: 0 }, { t: next, p: 1 }]
      };
    });
  }

  function fetchLyrics(artist, title) {
    var q = 'https://lrclib.net/api/search?q=' + encodeURIComponent((artist ? artist + ' ' : '') + title);
    fetch(q).then(function(r){ return r.json(); }).then(function(arr){
      if (!Array.isArray(arr) || !arr.length) return;
      var best = arr.find(function(x){ return x.syncedLyrics; }) || arr[0];
      var parsed = [];
      var synced = false;
      if (best.syncedLyrics) {
        parsed = parseLrc(best.syncedLyrics, dur);
        synced = parsed.length > 0;
      } else if (best.plainLyrics) {
        var pl = best.plainLyrics.split(/\\n+/).filter(Boolean);
        var step = Math.max(2.5, (dur || 180) / Math.max(1, pl.length));
        parsed = pl.map(function(txt, idx){
          var t = idx * step;
          return { time: t, text: txt, pause: false, duration: step, words: false, marks: [{ t: t, p: 0 }, { t: t + step, p: 1 }] };
        });
      }
      if (!parsed.length) return;
      rev++;
      lines = parsed.map(function(l){ return l.time; });
      lastLine = -1;
      emit({ type: 'slice', key: 'lyrics:' + urn, version: ++ver, value: {
        status: 'ready', track: urn, rev: rev, source: 'lrclib', synced: synced,
        lines: parsed, plain: parsed.map(function(l){ return l.text; }), title: title, artist: artist
      }});
      syncLyricLine();
    }).catch(function(){});
  }

  function loadLocalFile(file) {
    if (!file) return;
    if (objectUrl) try { URL.revokeObjectURL(objectUrl); } catch(e){}
    objectUrl = URL.createObjectURL(file);
    var base = file.name.replace(/\\.[^.]+$/, '').replace(/_/g, ' ').trim();
    var parts = base.split(/\\s+[-–—]\\s+/);
    var artist = parts.length > 1 ? parts[0].trim() : 'Локальный трек';
    var title = parts.length > 1 ? parts.slice(1).join(' - ').trim() : base;
    window.__scdCurArtist = artist;
    window.__scdCurTitle = title;
    audio.src = objectUrl;
    audio.load();
    audio.play().then(function(){
      playing = true;
      pushNow();
      pushClock();
    }).catch(function(){});
    emit({ type: 'slice', key: 'ui.player_track', version: ++ver, value: {
      urn: urn, isLocal: true, title: title, artist: artist, coverRaw: null,
      primaryArtistId: '1', userUrn: 'soundcloud:users:1', artistRoute: null, albumRoute: null,
      albumTitle: null, quality: 'HQ', durationMs: Math.round(dur * 1000),
      rating: { tier: 'A', quality: 'HQ' }, hasVideo: false
    }});
    emit({ type: 'slice', key: 'ui.lyrics_panel', version: ++ver, value: {
      open: true, tab: 'lyrics', rightPanelOpen: true, splitRatio: 0.5,
      coverBoxOpacity: 1, urn: urn, lyricsKey: 'lyrics:' + urn, isLocal: true
    }});
    emit({ type: 'slice', key: 'ui.shell', version: ++ver, value: {
      queueOpen: false, lyricsOpen: true, shortcutsOpen: false, soundOpen: false, soundSection: 'main'
    }});
    fetchLyrics(artist === 'Локальный трек' ? '' : artist, title);
  }

  function mountPicker() {
    if (document.getElementById('scd-android-picker')) return;
    var input = document.createElement('input');
    input.type = 'file';
    input.accept = 'audio/*';
    input.style.display = 'none';
    input.addEventListener('change', function() {
      var f = input.files && input.files[0];
      if (f) loadLocalFile(f);
      input.value = '';
    });
    var btn = document.createElement('button');
    btn.id = 'scd-android-picker';
    btn.type = 'button';
    btn.textContent = '♫ Выбрать MP3';
    btn.style.cssText = 'position:fixed;top:10px;right:10px;z-index:99999;height:32px;padding:0 12px;border-radius:999px;border:1px solid rgba(255,255,255,.18);background:rgba(16,16,20,.88);color:#fff;font:600 12px system-ui,sans-serif;backdrop-filter:blur(10px);cursor:pointer;';
    btn.addEventListener('click', function(){ input.click(); });
    document.body.appendChild(input);
    document.body.appendChild(btn);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountPicker);
  else mountPicker();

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
        if (!audio.src) {
          document.getElementById('scd-android-picker')?.click();
        } else if (playing) {
          audio.pause(); playing = false; pushNow(); pushClock();
        } else {
          audio.play().catch(function(){}); playing = true; pushNow(); pushClock();
        }
      } else if (m === 'player.seek' && body.params && typeof body.params.pos === 'number') {
        pos = Math.max(0, Math.min(dur, body.params.pos));
        if (audio.src) audio.currentTime = pos;
        pushClock(); syncLyricLine();
      } else if (m === 'player.volume' && body.params && typeof body.params.volume === 'number') {
        audio.volume = Math.max(0, Math.min(1, body.params.volume / 100));
        pushNow();
      } else if (m === 'ui.lyrics_panel_set') {
        var open = body.params && typeof body.params.open === 'boolean' ? body.params.open : true;
        var tab = (body.params && body.params.tab) || 'lyrics';
        emit({ type: 'slice', key: 'ui.lyrics_panel', version: ++ver, value: { open: open, tab: tab, rightPanelOpen: true, splitRatio: 0.5, coverBoxOpacity: 1, urn: urn, lyricsKey: 'lyrics:' + urn, isLocal: true } });
        emit({ type: 'slice', key: 'ui.shell', version: ++ver, value: { queueOpen: false, lyricsOpen: open, shortcutsOpen: false, soundOpen: false, soundSection: 'main' } });
      }
      return Promise.resolve(new Response(JSON.stringify({ ok: true, result: null }), { status: 200, headers: { 'content-type': 'application/json' } }));
    }
    return origFetch ? origFetch(input, init) : Promise.reject(new Error('offline'));
  };
})();
</script>`;

let html = readFileSync(DIST_HTML, 'utf8');
html = html.replace('</head>', `${bootTag}\n${shimScript}\n</head>`);
html = html.replace('<title>SoundCloud Desktop</title>', '<title>SoundCloud BlackHole</title>');
writeFileSync(DIST_HTML, html, 'utf8');
console.log('[inject-android-boot] Injected real <audio> player + LRCLIB auto-lyrics + BlackHole boot');
