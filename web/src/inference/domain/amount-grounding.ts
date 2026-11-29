import type { Draft } from './draft';

/**
 * The note check (routing.md, "Escalation"): a phone draft must stay true to the trader's own words.
 * A small model can return valid JSON that is still wrong: amounts misread ("45k" as 13,500), an
 * amount dropped ("owes 10k" ignored), or an entry that was never said. Such drafts are retried on
 * the phone with the problems listed, then sent to the cloud.
 */

const AMOUNT = /(?:₦|n|ngn)?\s*(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(k|m|thousand|million)?\b/gi;
const QUANTITY =
  /\b(\d{1,4})\s*(?:x\s*)?(?:bags?|tins?|cartons?|crates?|pieces?|pcs|packs?|tubers?|baskets?|bottles?|kg|kilos?|litres?|liters?|cups?|paint|derica|mudu|yards?|dozens?)\b/gi;
/** Numbers below this are counts, not naira (a quantity, "2 tins"). */
const MIN_NAIRA = 50;

/** Naira amounts written in the note: "45k" → 45000, "₦1.5m" → 1500000, "10,000" → 10000. */
export function noteAmounts(note: string): number[] {
  const amounts = new Set<number>();
  for (const match of note.matchAll(AMOUNT)) {
    const base = Number((match[1] ?? '').replace(/,/g, ''));
    const unit = (match[2] ?? '').toLowerCase();
    const value = unit === 'k' || unit === 'thousand' ? base * 1000 : unit === 'm' || unit === 'million' ? base * 1_000_000 : base;
    if (Number.isFinite(value) && value > 0) amounts.add(value);
  }
  return [...amounts];
}

function noteQuantities(note: string, drafts: readonly Draft[]): number[] {
  const quantities = new Set<number>();
  for (const match of note.matchAll(QUANTITY)) quantities.add(Number(match[1]));
  for (const draft of drafts) if (draft.quantity !== null && Number.isInteger(draft.quantity)) quantities.add(draft.quantity);
  return [...quantities].filter((q) => q > 1);
}

const near = (a: number, b: number) => Math.abs(a - b) < 0.5;

interface Found {
  readonly amounts: readonly number[];
  readonly quantities: readonly number[];
}

/** True when `value` is an amount from the note, or a quantity times one ("3 bags at 15k each"). */
function grounded(value: number, found: Found): boolean {
  return found.amounts.some((a) => near(a, value) || found.quantities.some((q) => near(q * a, value)));
}

/** Every amount a draft accounts for: total, paid, owed, and a unit price that explains the total. */
function usedAmounts(drafts: readonly Draft[], found: Found): number[] {
  const used: number[] = [];
  for (const draft of drafts) {
    used.push(draft.totalNaira);
    if (draft.kind === 'credit_sale' && draft.paidNaira !== null) used.push(draft.paidNaira, draft.totalNaira - draft.paidNaira);
    for (const a of found.amounts) if (found.quantities.some((q) => near(q * a, draft.totalNaira))) used.push(a);
  }
  return used;
}

const words = (text: string) => text.toLowerCase().match(/[a-zÀ-ɏ]{3,}/g) ?? [];

/** True when some word of `phrase` appears in the note (a 4-letter prefix match, so "bag" finds "bags"). */
function said(phrase: string, noteWords: readonly string[]): boolean {
  const own = words(phrase);
  if (own.length === 0) return true;
  return own.some((w) => noteWords.some((n) => n.slice(0, 4) === w.slice(0, 4)));
}

interface Context {
  readonly found: Found;
  readonly noteWords: readonly string[];
  readonly listed: string;
}

function amountRules(draft: Draft, context: Context & { readonly at: string }): string[] {
  const { found, listed, at } = context;
  if (found.amounts.length === 0) return [];
  const problems: string[] = [];
  if (!grounded(draft.totalNaira, found))
    problems.push(`${at}.totalNaira (${draft.totalNaira}) is not an amount in the note (${listed}). Copy amounts from the note: "45k" means 45000.`);
  if (draft.kind === 'credit_sale' && draft.paidNaira !== null && draft.paidNaira > 0) {
    const owed = draft.totalNaira - draft.paidNaira;
    if (!grounded(owed, found) && !grounded(draft.paidNaira, found))
      problems.push(`${at}: neither paidNaira (${draft.paidNaira}) nor the amount still owed (${owed}) is an amount in the note (${listed}).`);
  }
  return problems;
}

function wordRules(draft: Draft, context: { readonly at: string; readonly noteWords: readonly string[] }): string[] {
  const { at, noteWords } = context;
  const problems: string[] = [];
  if (draft.item !== null && !said(draft.item, noteWords)) problems.push(`${at}.item "${draft.item}" is not in the note. Only record what the note says.`);
  if (draft.customerName !== null && !said(draft.customerName, noteWords)) problems.push(`${at}.customerName "${draft.customerName}" is not in the note.`);
  return problems;
}

/**
 * Problems with `drafts`, given the note they came from. Empty when every draft stays true to the
 * note. Notes with no digits (amounts in words) skip the amount rules.
 */
export function amountProblems(drafts: readonly Draft[], note: string): string[] {
  const noteWords = words(note);
  const amounts = noteAmounts(note);
  const found: Found = { amounts, quantities: noteQuantities(note, drafts) };
  const listed = amounts.join(', ');
  const context: Context = { found, noteWords, listed };
  const problems = drafts.flatMap((draft, index) => [
    ...amountRules(draft, { ...context, at: `drafts[${index}]` }),
    ...wordRules(draft, { at: `drafts[${index}]`, noteWords }),
  ]);
  const used = usedAmounts(drafts, found);
  for (const a of amounts) {
    if (a >= MIN_NAIRA && !used.some((u) => near(u, a)))
      problems.push(`The note says ${a}, but no draft uses it. If someone still owes ${a}, record a credit sale whose total minus paidNaira is ${a}.`);
  }
  return problems;
}
