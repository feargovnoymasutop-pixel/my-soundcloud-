import type { LyricLine } from '../core/gen/rpc';

const STOP_WORDS = new Set([
  // Russian
  'и', 'в', 'во', 'не', 'что', 'он', 'на', 'я', 'с', 'со', 'как', 'а', 'то', 'все', 'всё',
  'она', 'так', 'его', 'но', 'да', 'ты', 'к', 'у', 'же', 'вы', 'за', 'бы', 'по', 'только',
  'её', 'ее', 'мне', 'было', 'вот', 'от', 'меня', 'еще', 'ещё', 'нет', 'о', 'из', 'ему',
  'теперь', 'когда', 'даже', 'ну', 'ли', 'если', 'уже', 'или', 'ни', 'быть', 'был', 'него',
  'до', 'вас', 'нибудь', 'опять', 'уж', 'вам', 'ведь', 'там', 'потом', 'себя', 'ничего',
  'ей', 'может', 'они', 'тут', 'где', 'есть', 'надо', 'ней', 'для', 'мы', 'тебя', 'их',
  'чем', 'была', 'сам', 'чтоб', 'без', 'будто', 'чего', 'раз', 'тоже', 'себе', 'под',
  'будет', 'тогда', 'кто', 'этот', 'этого', 'того', 'этой', 'этом', 'эти', 'эта', 'это',
  'про', 'при', 'мой', 'моя', 'моё', 'мое', 'твой', 'твоя', 'свой', 'своя', 'наш', 'ваш',
  'тебе', 'тобой', 'мной', 'нами', 'вами', 'ними', 'оно', 'пока', 'опять', 'снова',
  // English
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by',
  'is', 'am', 'are', 'was', 'were', 'be', 'been', 'it', 'its', 'my', 'your', 'our', 'their',
  'his', 'her', 'i', 'you', 'he', 'she', 'we', 'they', 'me', 'him', 'us', 'them', 'this',
  'that', 'these', 'those', 'do', 'does', 'did', 'not', 'no', 'so', 'up', 'out', 'if',
  'then', 'than', 'when', 'what', 'who', 'how', 'all', 'just', 'like', 'know', 'got',
  'get', 'go', 'going', 'gonna', 'wanna', 'oh', 'yeah', 'hey', 'ayy', 'uh', 'ya',
  'feat', 'ft', 'prod', 'remix', 'slowed', 'reverb', 'sped', 'version', 'mix', 'edit',
]);

const NOISE_IN_TITLE = /\s*[([][^)\]]*[)\]]/g;

export function normalizeWord(word: string): string {
  return word
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
}

export function extractTitleWords(title: string): Set<string> {
  const cleaned = title.replace(NOISE_IN_TITLE, ' ').replace(/^.+?\s+[-–—]\s+/, '');
  const out = new Set<string>();
  for (const raw of cleaned.split(/[\s,._/\\|+×&]+/)) {
    const w = normalizeWord(raw);
    if (w.length >= 3 && !STOP_WORDS.has(w)) {
      out.add(w);
    }
  }
  return out;
}

export function buildEmphasisSet(
  lines: ReadonlyArray<LyricLine>,
  trackTitle: string,
  customWords: ReadonlyArray<string> = [],
): Set<string> {
  const titleWords = extractTitleWords(trackTitle);
  const freq = new Map<string, number>();

  for (const line of lines) {
    if (line.pause) continue;
    for (const raw of line.text.split(/\s+/)) {
      const w = normalizeWord(raw);
      if (w.length < 3 || STOP_WORDS.has(w)) continue;
      freq.set(w, (freq.get(w) ?? 0) + 1);
    }
  }

  const out = new Set<string>();
  for (const cw of customWords) {
    const norm = normalizeWord(cw);
    if (norm.length >= 2) out.add(norm);
  }
  for (const w of titleWords) {
    if ((freq.get(w) ?? 0) >= 1) {
      out.add(w);
    }
  }

  // Also include strong hook words that repeat frequently in the song
  const ranked = Array.from(freq.entries())
    .filter(([w, count]) => count >= 3 && !out.has(w) && w.length >= 4)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);

  for (const [w] of ranked) {
    out.add(w);
  }

  return out;
}

export function pickLineEmphasisWord(
  lineText: string,
  titleWords: Set<string>,
  emphasisSet: Set<string>,
): string | null {
  const tokens = lineText.split(/\s+/).filter(Boolean);
  let bestWord: string | null = null;
  let bestScore = 0;

  for (const raw of tokens) {
    const norm = normalizeWord(raw);
    if (norm.length < 3 || STOP_WORDS.has(norm)) continue;

    let score = 0;
    if (titleWords.has(norm)) {
      score = 10;
    } else if (emphasisSet.has(norm)) {
      score = 6;
    } else if (raw.length >= 4 && raw === raw.toUpperCase() && /\p{L}/u.test(raw)) {
      score = 5;
    } else if (raw.endsWith('!') && norm.length >= 4) {
      score = 4;
    }

    if (score > bestScore) {
      bestScore = score;
      bestWord = raw.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    }
  }

  return bestWord && bestWord.length >= 3 ? bestWord.toUpperCase() : null;
}

export function isEmphasisToken(raw: string, emphasisSet: Set<string>): boolean {
  const norm = normalizeWord(raw);
  return norm.length >= 3 && emphasisSet.has(norm);
}
