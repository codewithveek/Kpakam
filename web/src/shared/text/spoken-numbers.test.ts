import { describe, expect, it } from 'vitest';
import { spokenNumbersToDigits } from './spoken-numbers';

describe('spokenNumbersToDigits', () => {
  it.each([
    ['Mama Bisi paid five thousand', 'Mama Bisi paid 5,000'],
    ['I sell two bags of beans thirty thousand, no sorry, thirty-five thousand', 'I sell 2 bags of beans 30,000, no sorry, 35,000'],
    ['thirty five thousand naira', '35,000 naira'],
    ['one hundred and fifty thousand', '150,000'],
    ['a thousand five hundred', '1,500'],
    ['sold rice for 30 thousand', 'sold rice for 30,000'],
    ['one point five', '1 point 5'],
    ['two million', '2,000,000'],
    ['sold 3 bags of rice 180k, Mama Bisi owes 30k', 'sold 3 bags of rice 180k, Mama Bisi owes 30k'],
    ['I don sell eggs', 'I don sell eggs'],
    ['', ''],
  ])('%s → %s', (spoken, written) => {
    expect(spokenNumbersToDigits(spoken)).toBe(written);
  });
});
