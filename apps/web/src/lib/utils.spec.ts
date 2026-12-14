import { describe, expect, it } from 'vitest';
import { cn, initials } from './utils.ts';

describe('cn', () => {
  it('joins classes and drops the falsy ones', () => {
    const hidden = false as boolean;
    expect(cn('a', hidden && 'b', undefined, 'c')).toBe('a c');
  });
  it('the last Tailwind class wins over a conflicting one', () => {
    expect(cn('px-3 text-sm', 'px-4')).toBe('text-sm px-4');
  });
});

describe('initials', () => {
  it.each([
    ['Luis Mendoza', 'LM'],
    ['marta ríos', 'MR'],
    ['Ana María Torres López', 'AM'],
    ['  Ángel  ', 'Á'],
    ['', ''],
  ])('%j -> %j', (name, expected) => {
    expect(initials(name)).toBe(expected);
  });
});
