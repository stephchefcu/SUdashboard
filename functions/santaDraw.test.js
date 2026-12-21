// Secret Santa's draw (functions/santaDraw.js): always valid, nobody draws
// themselves, every valid draw equally likely, and joins / leaves after the
// draw keep it valid while changing as little as possible.
import { createRequire } from 'node:module';
import { randomInt } from 'node:crypto';
import { describe, it, expect } from 'vitest';

const require = createRequire(import.meta.url);
const sd = require('./santaDraw.js');
const { draw, addToDraw, removeFromDraw, isValidDraw, cleanEntry, cleanSettings, publicEntry } = sd;
const rand = (n) => randomInt(n);
const ids = (n) => Array.from({ length: n }, (_, i) => `p${i}`);

describe('draw', () => {
  it('needs two people', () => {
    expect(() => draw([], rand)).toThrow('need-two');
    expect(() => draw(['a'], rand)).toThrow('need-two');
    expect(() => draw(['a', 'a'], rand)).toThrow('need-two'); // duplicates count once
  });

  it('two people draw each other', () => {
    expect(draw(['a', 'b'], rand)).toEqual({ a: 'b', b: 'a' });
  });

  it('is always a valid draw — everyone gives once, receives once, never to themselves', () => {
    for (const n of [2, 3, 4, 7, 50, 300]) {
      for (let k = 0; k < 20; k += 1) expect(isValidDraw(draw(ids(n), rand), ids(n))).toBe(true);
    }
  });

  it('is uniform: each of the 9 possible draws of 4 people comes up about equally often', () => {
    const counts = new Map();
    const N = 18000;
    for (let k = 0; k < N; k += 1) {
      const key = JSON.stringify(draw(['a', 'b', 'c', 'd'], rand));
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    expect(counts.size).toBe(9); // every derangement of 4 is reachable
    for (const c of counts.values()) expect(Math.abs(c - N / 9)).toBeLessThan(N / 9 * 0.12);
  });

  it('includes cycles of two (not just one big circle) — it is really random', () => {
    const seen = new Set();
    for (let k = 0; k < 500; k += 1) {
      const p = draw(['a', 'b', 'c', 'd'], rand);
      seen.add(p.a === 'b' && p.b === 'a' ? 'pair' : 'other');
    }
    expect(seen).toEqual(new Set(['pair', 'other']));
  });
});

describe('after the draw', () => {
  it('a newcomer slots in after one random giver; only that giver’s person changes', () => {
    for (let k = 0; k < 200; k += 1) {
      const before = draw(ids(6), rand);
      const after = addToDraw(before, 'new', rand);
      expect(isValidDraw(after, [...ids(6), 'new'])).toBe(true);
      const changed = Object.keys(before).filter((g) => before[g] !== after[g]);
      expect(changed).toHaveLength(1);
      expect(after[changed[0]]).toBe('new');
      expect(after.new).toBe(before[changed[0]]);
    }
  });

  it('adding someone already in, or to an empty draw, changes nothing', () => {
    const p = { a: 'b', b: 'a' };
    expect(addToDraw(p, 'a', rand)).toEqual(p);
    expect(addToDraw({}, 'x', rand)).toEqual({});
  });

  it('someone leaves: whoever had them gets their person', () => {
    const p = { a: 'b', b: 'c', c: 'd', d: 'a' };
    expect(removeFromDraw(p, 'c', rand)).toEqual({ a: 'b', b: 'd', d: 'a' });
  });

  it('someone leaves from a pair of two: the other is swapped in elsewhere, still valid', () => {
    for (let k = 0; k < 200; k += 1) {
      const p = { a: 'b', b: 'a', c: 'd', d: 'e', e: 'c' };
      const after = removeFromDraw(p, 'b', rand);
      expect(isValidDraw(after, ['a', 'c', 'd', 'e'])).toBe(true);
      expect(Object.keys(after).filter((g) => after[g] !== p[g])).toHaveLength(2); // a, and one other giver
    }
  });

  it('random joins and leaves keep it valid', () => {
    let people = ids(5);
    let pairs = draw(people, rand);
    for (let k = 0; k < 300; k += 1) {
      if (people.length > 2 && rand(2)) {
        const out = people[rand(people.length)];
        pairs = removeFromDraw(pairs, out, rand);
        people = people.filter((x) => x !== out);
      } else {
        const id = `n${k}`;
        pairs = addToDraw(pairs, id, rand);
        people = [...people, id];
      }
      expect(isValidDraw(pairs, people)).toBe(true);
    }
  });

  it('down to one person: no draw left', () => {
    expect(removeFromDraw({ a: 'b', b: 'a' }, 'a', rand)).toEqual({});
    expect(removeFromDraw({ a: 'b', b: 'a' }, 'zzz', rand)).toEqual({ a: 'b', b: 'a' });
  });
});

describe('isValidDraw', () => {
  it('catches the broken ones', () => {
    expect(isValidDraw({ a: 'a', b: 'b' }, ['a', 'b'])).toBe(false); // self
    expect(isValidDraw({ a: 'b', b: 'b' }, ['a', 'b'])).toBe(false); // b receives twice
    expect(isValidDraw({ a: 'b', b: 'a' }, ['a', 'b', 'c'])).toBe(false); // c left out
    expect(isValidDraw({ a: 'x', x: 'a' }, ['a', 'b'])).toBe(false); // a stranger
  });
});

describe('what people type', () => {
  it('needs a name; trims, drops control characters, caps the length', () => {
    expect(cleanEntry({ name: '   ' })).toEqual({ ok: false, error: 'Please write your name.' });
    expect(cleanEntry({ name: ' Aziza \u0007 K ', likes: 'books\n  tea\u0000', size: 'M', extra: 'x' })).toEqual({
      ok: true, entry: { name: 'Aziza K', likes: 'books\n tea', dislikes: '', size: 'M' },
    });
    expect(cleanEntry({ name: 'x'.repeat(100) }).entry.name).toHaveLength(60);
    expect(cleanEntry({ name: 5 })).toMatchObject({ ok: false });
  });

  it('settings: valid date / time only; open unless switched off', () => {
    expect(cleanSettings({ date: '2026-12-25', time: '18:30', budget: ' 100 000 so‘m ', place: 'Hall' })).toEqual({
      ok: true, settings: { open: true, budget: '100 000 so‘m', date: '2026-12-25', time: '18:30', place: 'Hall' },
    });
    expect(cleanSettings({ open: false }).settings.open).toBe(false);
    expect(cleanSettings({ date: '25/12' })).toMatchObject({ ok: false });
    expect(cleanSettings({ time: '25:00' })).toMatchObject({ ok: false });
  });

  it('a participant is shown without their link', () => {
    expect(publicEntry({ name: 'A', likes: 'l', tokenHash: 'secret', id: 'x' })).toEqual({ name: 'A', likes: 'l', dislikes: '', size: '' });
    expect(publicEntry(null)).toBeNull();
  });
});

describe("duplicate names", () => {
  it("ignores case, accents, punctuation, spacing and word order", () => {
    expect(sd.nameKey("Anvarova Shahnoza")).toBe(sd.nameKey("shahnoza  anvarova."));
    expect(sd.nameKey("Shahnóza Anvarova")).toBe(sd.nameKey("Shahnoza Anvarova"));
    expect(sd.nameKey("Ann")).not.toBe(sd.nameKey("Anna"));
    expect(sd.nameKey("Ярослав")).toBe(sd.nameKey("ярослав"));
    expect(sd.nameKey("  ")).toBe("");
  });
  it("lists each person's twins, and only people who have one", () => {
    const out = sd.sameNames([
      { id: "a", name: "Ann Lee" }, { id: "b", name: "Lee, ann" }, { id: "c", name: "Ben" }, { id: "d", name: "ANN LEE" },
    ]);
    expect(out).toEqual({ a: ["b", "d"], b: ["a", "d"], d: ["a", "b"] });
  });
});

describe('the organiser', () => {
  it('is the one email (any case), and nobody else; a list can name several', () => {
    expect(sd.isOrganiser('behruzbotirov04@icloud.com')).toBe(true);
    expect(sd.isOrganiser(' BehruzBotirov04@iCloud.com ')).toBe(true);
    expect(sd.isOrganiser('boss@x.com')).toBe(false);
    expect(sd.isOrganiser('')).toBe(false);
    expect(sd.isOrganiser(undefined)).toBe(false);
    expect(sd.isOrganiser('boss@x.com', 'boss@x.com, a@x.com')).toBe(true);
    expect(sd.isOrganiser('behruzbotirov04@icloud.com', 'boss@x.com')).toBe(false);
  });
});
