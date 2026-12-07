import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';
import { givenName } from './names';

const require = createRequire(import.meta.url);
const server = require('../../functions/names.js');

const CASES = [
  ['Anvarova Shahnoza', 'Shahnoza'],
  ['Shahnoza Anvarova', 'Shahnoza'],
  ['Bek Tursunov', 'Bek'],
  ['Tursunov Bek', 'Bek'],
  ['Karimova Aziza Bahodirovna', 'Aziza'],
  ['Aliyev Valiyev', 'Aliyev'], // nothing else to go on: first word
  ['Eva Smith', 'Eva'], // short names are never surnames
  ['Yusupova', 'Yusupova'],
  ['  Davron   Aliyev ', 'Davron'],
  ['Madina', 'Madina'],
  ['', ''],
];

describe('givenName', () => {
  it.each(CASES)('%s → %s', (name, expected) => {
    expect(givenName(name)).toBe(expected);
  });
  it('falls back when there is no name', () => {
    expect(givenName(null, 'them')).toBe('them');
    expect(server.givenName(undefined, 'there')).toBe('there');
  });
  it('the Cloud Functions copy gives the same answers', () => {
    for (const [name] of CASES) expect(server.givenName(name)).toBe(givenName(name));
  });
});
