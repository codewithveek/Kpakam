import { scoreLanguage } from '../domain/language-score';
import { createScriptedInferenceClient, type ScriptedReply } from './scripted-inference-client';
import type { InferenceClient, InferenceRequest, InferenceTarget } from './inference-client';

const AMOUNT = /(\d[\d,]*(?:\.\d+)?)\s*(k|m)?\b/gi;

function naira(match: RegExpMatchArray): number {
  const base = Number((match[1] ?? '0').replace(/,/g, ''));
  const unit = (match[2] ?? '').toLowerCase();
  return unit === 'k' ? base * 1000 : unit === 'm' ? base * 1_000_000 : base;
}

function noteOf(request: InferenceRequest): string {
  return /<<<\n([\s\S]*?)\n>>>/.exec(request.prompt)?.[1] ?? '';
}

function mediaReply(request: InferenceRequest): ScriptedReply {
  const receipt = { kind: 'expense', item: 'receipt items', totalNaira: 12500, confidence: 0.9 };
  const transcript = request.media?.mimeType.startsWith('audio') === true ? 'I sell rice 5k' : null;
  return { text: JSON.stringify({ drafts: [receipt], needsClarification: null, transcript }) };
}

const GOODS =
  /\b(?:sold|sell|bought|buy|for)\s+(?:(\d+|a|one|two|three|four|five)\s+)?(?:(bags?|tins?|cartons?|crates?|pieces?|packs?|tubers?|baskets?|bottles?|kg)\s+of\s+)?([a-z][a-z ]{1,40}?)(?=\s+(?:for\s+|at\s+)?[₦\d]|,|$)/i;
const WORD_NUMBERS: Readonly<Record<string, number>> = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5 };

/** "sold 3 bags of rice 45k" → quantity 3, unit "bags", item "rice". */
function countOf(word: string | undefined): number | null {
  if (word === undefined) return null;
  return WORD_NUMBERS[word.toLowerCase()] ?? Number(word);
}

function goodsOf(note: string): { item: string; quantity: number | null; unit: string | null } {
  const [, count, unit, item] = GOODS.exec(note) ?? [];
  if (item === undefined) return { item: 'goods', quantity: null, unit: null };
  return { item: item.trim().toLowerCase(), quantity: countOf(count), unit: unit?.toLowerCase() ?? null };
}

function draftFor(note: string, amounts: readonly number[]): object | null {
  const total = amounts[0];
  if (total === undefined) return null;
  const goods = goodsOf(note);
  const owes = /(\b[A-Z][a-z]+(?: [A-Z][a-z]+)?) owes/.exec(note)?.[1];
  if (owes !== undefined)
    return { kind: 'credit_sale', ...goods, totalNaira: total, paidNaira: total - (amounts[1] ?? 0), customerName: owes, confidence: 0.9 };
  const expense = /\b(bought|paid|spent|transport|rent)\b/i.test(note);
  return { kind: expense ? 'expense' : 'sale', ...goods, totalNaira: total, confidence: scoreLanguage(note) > 0.35 ? 0.6 : 0.9 };
}

/** Text tasks: a reminder that passes the app's check, or a one-line day summary. */
function textReply(prompt: string): ScriptedReply {
  const owed = /amount owed exactly as given: (\S+?)\.\s/.exec(prompt)?.[1];
  if (owed === undefined) return { text: 'A steady day of sales.' };
  return prompt.includes('Nigerian Pidgin')
    ? { text: `Good afternoon {name}! Hope business dey move well. Abeg, remember say ${owed} still dey my book. Anytime e easy for you, I go appreciate am.` }
    : {
        text: `Good afternoon {name}! I hope business is going well. Just a gentle reminder that ${owed} is still on your account with me. Whenever it is easy for you, I will appreciate it.`,
      };
}

/** A tiny deterministic "model" for Playwright runs, where no real model exists. */
function reply(_target: InferenceTarget, request: InferenceRequest): ScriptedReply {
  if (request.output === 'text') return textReply(request.prompt);
  if (request.media !== undefined) return mediaReply(request);
  const note = noteOf(request);
  const draft = draftFor(
    note,
    [...note.matchAll(AMOUNT)].map(naira).filter((n) => n >= 50),
  );
  if (draft === null) return { text: JSON.stringify({ drafts: [], needsClarification: 'How much was it?' }) };
  return { text: JSON.stringify({ drafts: [draft], needsClarification: null }) };
}

/** `InferenceClient` for the e2e build (`VITE_FAKE_INFERENCE=true`). Never bundled otherwise. */
export function createE2eInferenceClient(): InferenceClient {
  return createScriptedInferenceClient({ deviceModel: 'available', fallback: reply }).client;
}
