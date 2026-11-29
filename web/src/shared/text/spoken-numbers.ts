/**
 * Turns numbers spoken as words into digits, the way traders write them:
 * "thirty-five thousand" → "35,000", "two bags" → "2 bags", "30 thousand" → "30,000".
 * Speech recognition writes amounts as words; the ledger and the note check need digits.
 */

const UNITS: Readonly<Record<string, number>> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
};
const TENS: Readonly<Record<string, number>> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const SCALES: Readonly<Record<string, number>> = { thousand: 1_000, million: 1_000_000, billion: 1_000_000_000 };

/** The word without trailing punctuation, lower-cased, and the punctuation itself. */
function split(word: string): { core: string; tail: string } {
  const match = /^(.*?)([.,!?;:]*)$/.exec(word);
  return { core: (match?.[1] ?? word).toLowerCase(), tail: match?.[2] ?? '' };
}

const digitValue = (core: string) => (/^\d[\d,]*(\.\d+)?$/.test(core) ? Number(core.replace(/,/g, '')) : null);
const wordValue = (core: string) => UNITS[core] ?? TENS[core] ?? null;
const isNumberWord = (core: string) => wordValue(core) !== null || core in SCALES || core === 'hundred';

interface Run {
  readonly value: number;
  readonly end: number;
  readonly hasWords: boolean;
}

/** Applies one word to the running total; false when the word ends the number. */
function step(state: { total: number; current: number; any: boolean; words: boolean }, core: string): boolean {
  const parts = core.split('-');
  if (parts.length === 2 && parts.every((p) => wordValue(p) !== null)) {
    state.current += parts.reduce((sum, p) => sum + (wordValue(p) ?? 0), 0);
    state.any = state.words = true;
    return true;
  }
  const word = wordValue(core);
  if (word !== null) {
    state.current += word;
    state.any = state.words = true;
    return true;
  }
  if (core === 'hundred' && state.any) {
    state.current = (state.current || 1) * 100;
    state.words = true;
    return true;
  }
  const scale = SCALES[core];
  if (scale !== undefined && state.any) {
    state.total += (state.current || 1) * scale;
    state.current = 0;
    state.words = true;
    return true;
  }
  return false;
}

/**
 * How a number can start before the number words: "a" ("a thousand") or digits followed by a
 * scale ("30 thousand"). Returns the starting value and how many words it used, or null to skip.
 */
function lead(words: readonly string[], start: number): { current: number; used: number } | null {
  const first = split(words[start] ?? '');
  const next = split(words[start + 1] ?? '').core;
  if (first.core === 'a' && /^(hundred|thousand|million)$/.test(next)) return { current: 1, used: 1 };
  const digits = digitValue(first.core);
  if (digits === null) return { current: 0, used: 0 };
  // A bare number stays as it is unless a scale word follows.
  return next in SCALES && first.tail === '' ? { current: digits, used: 1 } : null;
}

/** The word at `index` split into its core and trailing punctuation (empty past the end). */
const wordAt = (words: readonly string[], index: number) => split(words[index] ?? '');

/** True for "and" inside a number ("one hundred and fifty"). */
const joins = (core: string, next: string) => core === 'and' && isNumberWord(next);

/** Reads the longest number starting at `start`, or null. */
function readRun(words: readonly string[], start: number): Run | null {
  const opening = lead(words, start);
  if (opening === null) return null;
  const state = { total: 0, current: opening.current, any: opening.used > 0, words: false };
  let i = start + opening.used;
  for (; i < words.length; i += 1) {
    const { core, tail } = wordAt(words, i);
    if (state.any && joins(core, wordAt(words, i + 1).core)) continue;
    if (!step(state, core)) break;
    if (tail !== '') return { value: state.total + state.current, end: i + 1, hasWords: state.words };
  }
  return state.any ? { value: state.total + state.current, end: i, hasWords: state.words } : null;
}

const format = (n: number) => (n >= 1000 ? n.toLocaleString('en-US') : String(n));

/** Replaces spoken numbers in `text` with digits; everything else is left as it is. */
export function spokenNumbersToDigits(text: string): string {
  const words = text.split(' ');
  const out: string[] = [];
  for (let i = 0; i < words.length;) {
    const run = readRun(words, i);
    if (run === null || !run.hasWords || run.end <= i) {
      out.push(words[i] ?? '');
      i += 1;
      continue;
    }
    out.push(format(run.value) + split(words[run.end - 1] ?? '').tail);
    i = run.end;
  }
  return out.join(' ');
}
