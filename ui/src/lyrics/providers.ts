import type { LyricLine, Mark } from '../core/gen/rpc';

export type FallbackLyricsResult = {
  source: 'LRCLIB' | 'Lyrics.ovh';
  synced: boolean;
  lines: LyricLine[];
  plain: string;
  rawLrc: string | null;
  matchedTitle: string;
  matchedArtist: string;
};

type LrcLibItem = {
  id?: number;
  trackName?: string;
  artistName?: string;
  duration?: number;
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
};

type QueryPair = {
  artist: string;
  title: string;
};

const CACHE_KEY = 'scd:lyrics-fallback-cache:v1';
const CACHE_MAX = 80;
const TIMEOUT_MS = 6500;

const NOISE_BRACKETS =
  /\s*[([][^)\]]*(?:prod\.?|feat\.?|ft\.?|slowed|reverb|sped\s*up|nightcore|bass\s*boost|official\s*(?:audio|video|music|lyric|visual)?|lyric\s*video|lyrics?|hq|hd|mp3|wav|remaster(?:ed)?|edit|remix|flip|bootleg|extended|radio|clean|explicit|clip|snippet|leak|demo|unreleased|out\s*now|\d{4})[^)\]]*[)\]]/gi;

const NOISE_SUFFIX =
  /\s*(?:\||\/\/|•)\s*.*$|\s+-\s*(?:slowed|sped\s*up|reverb|official|lyric|prod\.?).*$/gi;

const memoryCache = new Map<string, FallbackLyricsResult | null>();

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanPart(raw: string): string {
  return raw
    .replace(NOISE_BRACKETS, ' ')
    .replace(NOISE_SUFFIX, '')
    .replace(/["'«»“”]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function primaryArtist(raw: string): string {
  const first = raw.split(/\s*(?:,|&|\/|\bx\b|\b×\b|\bfeat\.?\b|\bft\.?\b)\s*/i)[0] ?? raw;
  return first.trim();
}

export function buildSearchQueries(rawTitle: string, rawArtist: string): QueryPair[] {
  const out: QueryPair[] = [];
  const seen = new Set<string>();

  const push = (artist: string, title: string) => {
    const a = artist.trim();
    const t = title.trim();
    if (!t) return;
    const key = `${a.toLowerCase()}|||${t.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ artist: a, title: t });
  };

  const titleClean = cleanPart(rawTitle);
  const artistClean = cleanPart(rawArtist);

  // Many SoundCloud uploads store "Artist - Track Title" inside the title itself
  const dashSplit = titleClean.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (dashSplit) {
    const left = (dashSplit[1] ?? '').trim();
    const right = (dashSplit[2] ?? '').trim();
    if (left && right) {
      push(left, right);
      push(primaryArtist(left), right);
      push(right, left);
      push(artistClean, right);
    }
  }

  push(artistClean, titleClean);
  const primArtist = primaryArtist(artistClean);
  if (primArtist !== artistClean) {
    push(primArtist, titleClean);
  }
  push('', titleClean);
  if (titleClean !== rawTitle.trim()) {
    push(artistClean, rawTitle.trim());
  }

  return out.slice(0, 6);
}

function tokenOverlap(a: string, b: string): number {
  const ta = new Set(normalizeText(a).split(' ').filter(Boolean));
  const tb = new Set(normalizeText(b).split(' ').filter(Boolean));
  if (ta.size === 0 || tb.size === 0) return 0;
  let shared = 0;
  for (const tok of ta) {
    if (tb.has(tok)) shared += 1;
  }
  return shared / Math.max(ta.size, tb.size);
}

function scoreCandidate(
  item: LrcLibItem,
  targetTitle: string,
  targetArtist: string,
  durationSec: number,
): number {
  const hasSynced = Boolean(item.syncedLyrics?.trim());
  const hasPlain = Boolean(item.plainLyrics?.trim());
  if (!hasSynced && !hasPlain) return -1;

  const titleScore = tokenOverlap(item.trackName ?? '', targetTitle);
  const artistScore = targetArtist ? tokenOverlap(item.artistName ?? '', targetArtist) : 0.4;

  let durationScore = 0.5;
  if (durationSec > 0 && typeof item.duration === 'number' && item.duration > 0) {
    const diff = Math.abs(item.duration - durationSec);
    durationScore = diff <= 3 ? 1 : diff <= 10 ? 0.75 : diff <= 25 ? 0.4 : 0.05;
  }

  if (titleScore < 0.34) return -1;

  return titleScore * 5 + artistScore * 3 + durationScore * 1.5 + (hasSynced ? 1.8 : 0);
}

const LRC_TIME_RE = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;

export function parseLrc(lrc: string, fallbackDuration = 0): LyricLine[] {
  const rawLines: Array<{ time: number; text: string }> = [];
  for (const line of lrc.split(/\r?\n/)) {
    const matches = Array.from(line.matchAll(LRC_TIME_RE));
    if (matches.length === 0) continue;
    const text = line.replace(LRC_TIME_RE, '').trim();
    if (!text) continue;
    for (const m of matches) {
      const min = Number(m[1] ?? 0);
      const sec = Number(m[2] ?? 0);
      const fracRaw = m[3] ?? '0';
      const frac = Number(fracRaw) / 10 ** fracRaw.length;
      const time = min * 60 + sec + frac;
      if (Number.isFinite(time) && time >= 0) {
        rawLines.push({ time, text });
      }
    }
  }

  rawLines.sort((a, b) => a.time - b.time);

  return rawLines.map((item, i) => {
    const nextTime = rawLines[i + 1]?.time ?? (fallbackDuration > item.time ? fallbackDuration : item.time + 3.5);
    const span = Math.max(0.8, Math.min(8, nextTime - item.time));
    const marks: Mark[] = [
      { t: item.time, p: 0 },
      { t: item.time + span, p: 1 },
    ];
    return {
      time: item.time,
      text: item.text,
      pause: false,
      duration: span,
      words: false,
      marks,
    };
  });
}

function fromLrcLib(item: LrcLibItem, durationSec: number): FallbackLyricsResult | null {
  const rawLrc = item.syncedLyrics?.trim() || null;
  const plain = item.plainLyrics?.trim() || '';
  if (rawLrc) {
    const lines = parseLrc(rawLrc, durationSec);
    if (lines.length > 0) {
      return {
        source: 'LRCLIB',
        synced: true,
        lines,
        plain: plain || lines.map((l) => l.text).join('\n'),
        rawLrc,
        matchedTitle: item.trackName ?? '',
        matchedArtist: item.artistName ?? '',
      };
    }
  }
  if (plain) {
    return {
      source: 'LRCLIB',
      synced: false,
      lines: [],
      plain,
      rawLrc: null,
      matchedTitle: item.trackName ?? '',
      matchedArtist: item.artistName ?? '',
    };
  }
  return null;
}

async function fetchJson<T>(url: string, signal?: AbortSignal): Promise<T | null> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  const onAbort = () => ctrl.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

function readPersistentCache(): Record<string, FallbackLyricsResult> {
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, FallbackLyricsResult>) : {};
  } catch {
    return {};
  }
}

function writePersistentCache(urn: string, value: FallbackLyricsResult) {
  try {
    const cache = readPersistentCache();
    delete cache[urn];
    cache[urn] = value;
    const keys = Object.keys(cache);
    while (keys.length > CACHE_MAX) {
      const oldest = keys.shift();
      if (oldest) delete cache[oldest];
    }
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    // quota or disabled storage
  }
}

export async function searchLrcLibFallback(
  rawTitle: string,
  rawArtist: string,
  durationSec = 0,
  signal?: AbortSignal,
): Promise<LrcLibItem[]> {
  const queries = buildSearchQueries(rawTitle, rawArtist);
  const seen = new Set<number>();
  const collected: LrcLibItem[] = [];

  for (const q of queries.slice(0, 3)) {
    if (signal?.aborted) break;
    const queryStr = q.artist ? `${q.artist} ${q.title}` : q.title;
    const url = `https://lrclib.net/api/search?q=${encodeURIComponent(queryStr)}`;
    const items = await fetchJson<LrcLibItem[]>(url, signal);
    if (!Array.isArray(items)) continue;
    for (const item of items) {
      if (typeof item.id === 'number' && seen.has(item.id)) continue;
      if (typeof item.id === 'number') seen.add(item.id);
      if (item.syncedLyrics || item.plainLyrics) collected.push(item);
    }
    if (collected.length >= 6) break;
  }

  collected.sort(
    (a, b) =>
      scoreCandidate(b, cleanPart(rawTitle), cleanPart(rawArtist), durationSec) -
      scoreCandidate(a, cleanPart(rawTitle), cleanPart(rawArtist), durationSec),
  );
  return collected;
}

export async function resolveFallbackLyrics(
  urn: string,
  rawTitle: string,
  rawArtist: string,
  durationSec: number,
  signal?: AbortSignal,
): Promise<FallbackLyricsResult | null> {
  if (!urn || !rawTitle.trim()) return null;

  if (memoryCache.has(urn)) {
    return memoryCache.get(urn) ?? null;
  }

  const persisted = readPersistentCache()[urn];
  if (persisted) {
    memoryCache.set(urn, persisted);
    return persisted;
  }

  const queries = buildSearchQueries(rawTitle, rawArtist);

  // 1. LRCLIB exact match with cleaned artist/title
  for (const q of queries.slice(0, 2)) {
    if (!q.artist || signal?.aborted) continue;
    const params = new URLSearchParams({
      track_name: q.title,
      artist_name: q.artist,
    });
    if (durationSec > 0) params.set('duration', String(Math.round(durationSec)));
    const item = await fetchJson<LrcLibItem>(`https://lrclib.net/api/get?${params.toString()}`, signal);
    if (item) {
      const mapped = fromLrcLib(item, durationSec);
      if (mapped) {
        memoryCache.set(urn, mapped);
        writePersistentCache(urn, mapped);
        return mapped;
      }
    }
  }

  // 2. LRCLIB fuzzy multi-variant search
  if (!signal?.aborted) {
    const candidates = await searchLrcLibFallback(rawTitle, rawArtist, durationSec, signal);
    let best: LrcLibItem | null = null;
    let bestScore = -1;
    const titleForScore = cleanPart(rawTitle);
    const artistForScore = cleanPart(rawArtist);
    for (const c of candidates) {
      const score = scoreCandidate(c, titleForScore, artistForScore, durationSec);
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
    if (best && bestScore >= 3.2) {
      const mapped = fromLrcLib(best, durationSec);
      if (mapped) {
        memoryCache.set(urn, mapped);
        writePersistentCache(urn, mapped);
        return mapped;
      }
    }
  }

  // 3. Lyrics.ovh plain-text fallback
  for (const q of queries.slice(0, 2)) {
    if (!q.artist || signal?.aborted) continue;
    const url = `https://api.lyrics.ovh/v1/${encodeURIComponent(q.artist)}/${encodeURIComponent(q.title)}`;
    const res = await fetchJson<{ lyrics?: string }>(url, signal);
    const plain = res?.lyrics?.trim();
    if (plain && plain.length > 20) {
      const mapped: FallbackLyricsResult = {
        source: 'Lyrics.ovh',
        synced: false,
        lines: [],
        plain,
        rawLrc: null,
        matchedTitle: q.title,
        matchedArtist: q.artist,
      };
      memoryCache.set(urn, mapped);
      writePersistentCache(urn, mapped);
      return mapped;
    }
  }

  memoryCache.set(urn, null);
  return null;
}

export function clearFallbackCache(urn: string) {
  memoryCache.delete(urn);
  try {
    const cache = readPersistentCache();
    delete cache[urn];
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    // ignore
  }
}
