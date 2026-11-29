import { describe, expect, it } from 'vitest';
import { amountProblems, noteAmounts } from './amount-grounding';
import type { Draft } from './draft';

const draft = (fields: Partial<Draft>): Draft => ({
  kind: 'sale',
  item: 'rice',
  quantity: null,
  unit: null,
  totalNaira: 0,
  paidNaira: null,
  customerName: null,
  confidence: 0.9,
  ...fields,
});

describe('number check', () => {
  it('reads amounts the way traders write them', () => {
    expect(noteAmounts('sold 3 bags of rice 45k, Mama Bisi owes 10k')).toEqual([3, 45000, 10000]);
    expect(noteAmounts('bought cement ₦12,500 and paid 1.5m rent')).toEqual([12500, 1500000]);
  });

  it('accepts amounts from the note, unit price × quantity, and owed = total − paid', () => {
    expect(amountProblems([draft({ kind: 'credit_sale', totalNaira: 45000, paidNaira: 35000, customerName: 'Bisi' })], 'sold rice 45k, Bisi owes 10k')).toEqual(
      [],
    );
    expect(amountProblems([draft({ totalNaira: 45000, quantity: 3 })], 'sold 3 bags of rice at 15k each')).toEqual([]);
    expect(amountProblems([draft({ item: 'milk', totalNaira: 2000 })], 'sold 2 tins of milk 2000')).toEqual([]);
  });

  it('flags a total that is not in the note', () => {
    const problems = amountProblems(
      [draft({ kind: 'credit_sale', totalNaira: 13500, paidNaira: 10000, customerName: 'Bisi' })],
      'sold 3 bags of rice 45k, Bisi owes 10k',
    );
    expect(problems[0]).toContain('totalNaira (13500)');
  });

  it('flags an amount the drafts drop, and an entry the note never mentions', () => {
    // What Gemini Nano returned on a test laptop: owes the full 45k, plus an invented garri sale.
    const nano = [
      draft({ kind: 'credit_sale', item: 'rice', quantity: 3, unit: 'bag', totalNaira: 45000, paidNaira: 0, customerName: 'Mama Bisi' }),
      draft({ kind: 'credit_sale', item: 'garri', totalNaira: 10000, paidNaira: 0, customerName: 'Mama Bisi' }),
    ];
    const problems = amountProblems(nano, 'sold 3 bags of rice 45k, Mama Bisi owes 10k');
    expect(problems.some((p) => p.includes('"garri" is not in the note'))).toBe(true);
    expect(amountProblems(nano.slice(0, 1), 'sold 3 bags of rice 45k, Mama Bisi owes 10k').some((p) => p.includes('no draft uses it'))).toBe(true);
  });

  it('accepts names and items the way the note writes them', () => {
    expect(amountProblems([draft({ item: 'tins of milk', quantity: 2, totalNaira: 2000 })], 'sold 2 tins of milk 2000')).toEqual([]);
    expect(amountProblems([draft({ kind: 'repayment', item: null, totalNaira: 5000, customerName: 'Mama Bisi' })], 'Mama Bisi don pay 5k')).toEqual([]);
  });

  it('leaves amounts written in words to the model', () => {
    expect(amountProblems([draft({ item: 'milk', totalNaira: 2000 })], 'sold two tins of milk for two thousand')).toEqual([]);
  });
});
