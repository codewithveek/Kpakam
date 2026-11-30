import { describe, expect, it } from 'vitest';
import { describeGoods } from './goods';

describe('describeGoods', () => {
  it.each([
    [{ quantity: 3, unit: 'bag', item: 'rice' }, '3 bags of rice'],
    [{ quantity: 1, unit: 'bags', item: 'rice' }, '1 bag of rice'],
    [{ quantity: 2, unit: 'crate', item: 'egg' }, '2 crates of egg'],
    [{ quantity: 2.5, unit: 'litre', item: 'palm oil' }, '2.5 litres of palm oil'],
    [{ quantity: 2, unit: 'tins', item: 'milk' }, '2 tins of milk'],
    [{ quantity: 3, unit: 'box', item: 'indomie' }, '3 boxes of indomie'],
    [{ quantity: 2, unit: 'paint', item: 'garri' }, '2 paint of garri'],
    [{ quantity: 5, unit: 'kg', item: 'beans' }, '5 kg of beans'],
    [{ quantity: 1, unit: 'tubers', item: 'yam' }, '1 tuber of yam'],
    [{ quantity: null, unit: 'bag', item: 'rice' }, 'bag of rice'],
    [{ quantity: 1, unit: null, item: 'transport' }, 'transport'],
    [{ quantity: 4, unit: null, item: 'loaves of bread' }, '4 loaves of bread'],
    [{ quantity: 2, unit: null, item: 'crate of egg' }, '2 crates of egg'],
    [{ quantity: 1, unit: null, item: 'bags of rice' }, '1 bag of rice'],
    [{ quantity: null, unit: null, item: 'milk' }, 'milk'],
    [{ quantity: null, unit: null, item: null }, null],
  ])('%o → %s', (goods, phrase) => {
    expect(describeGoods(goods)).toBe(phrase);
  });
});
