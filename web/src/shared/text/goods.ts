/**
 * Writes goods the way people say them (ledger.md "Description"): "3 bags of rice", "1 bag of rice",
 * "2.5 litres of palm oil", "transport". The unit follows the quantity (singular for 1, plural
 * otherwise); "of" joins a unit to its item.
 */

/** Units that read the same for one or many. */
const INVARIANT = new Set(['kg', 'g', 'mg', 'l', 'ml', 'cl', 'paint', 'derica', 'mudu', 'dozen']);

function plural(unit: string): string {
  const lower = unit.toLowerCase();
  if (INVARIANT.has(lower) || lower.endsWith('s')) return unit;
  if (/(x|z|ch|sh)$/.test(lower)) return `${unit}es`;
  if (/[^aeiou]y$/.test(lower)) return `${unit.slice(0, -1)}ies`;
  return `${unit}s`;
}

function singular(unit: string): string {
  const lower = unit.toLowerCase();
  if (INVARIANT.has(lower)) return unit;
  if (lower.endsWith('ies')) return `${unit.slice(0, -3)}y`;
  if (/(x|z|ch|sh)es$/.test(lower)) return unit.slice(0, -2);
  if (lower.endsWith('s') && !lower.endsWith('ss')) return unit.slice(0, -1);
  return unit;
}

/** Formats a quantity without trailing zeros: 3, 2.5. */
export function formatQuantity(quantity: number): string {
  return String(Number(quantity.toFixed(4)));
}

const clean = (value: string | null) => (value === null || value.trim() === '' ? null : value.trim());

/** "3 bags of rice": the unit follows the quantity; "of" joins it to the item. */
function withUnit(parts: { quantity: number | null; count: string | null; unit: string; item: string | null }): string {
  const { quantity, count, unit, item } = parts;
  const unitWord = quantity === null || quantity === 1 ? singular(unit) : plural(unit);
  const tail = item === null ? '' : /^of\s/i.test(item) ? ` ${item}` : ` of ${item}`;
  return `${count === null ? '' : `${count} `}${unitWord}${tail}`;
}

/** "crate of egg" as the item, with no unit: the first word is the unit. */
function unitInItem(item: string | null): { unit: string; item: string } | null {
  const match = item === null ? null : /^([a-z]+)\s+of\s+(.+)$/i.exec(item);
  return match?.[1] === undefined || match[2] === undefined ? null : { unit: match[1], item: match[2] };
}

/** The goods phrase, or null when there is nothing to say. */
export function describeGoods(goods: { readonly quantity: number | null; readonly unit: string | null; readonly item: string | null }): string | null {
  const unit = clean(goods.unit);
  const item = clean(goods.item);
  const { quantity } = goods;
  const count = quantity === null ? null : formatQuantity(quantity);
  if (unit !== null) return withUnit({ quantity, count, unit, item });
  const measured = quantity === null ? null : unitInItem(item);
  if (measured !== null) return withUnit({ quantity, count, ...measured });
  if (item === null) return count;
  return count === null || quantity === 1 ? item : `${count} ${item}`;
}
