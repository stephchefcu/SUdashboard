import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';
import { GROUP_POSTS, GROUP_LANGS, postOn } from './telegramGroups';

const require = createRequire(import.meta.url);
const server = require('../../functions/groups.js');
const i18n = require('../../functions/i18n.js');

describe('department group settings: the app and the bot agree', () => {
  it('the same post kinds, in the same order', () => {
    expect(GROUP_POSTS.map((p) => p.key)).toEqual(server.POSTS.map((p) => p.key));
  });
  it('the same languages', () => {
    expect(GROUP_LANGS.map((l) => l.value)).toEqual(i18n.LANGS);
  });
  it('missing means on, except the kinds that are off by default', () => {
    expect(postOn({}, 'events')).toBe(true);
    expect(postOn({ posts: { events: false } }, 'events')).toBe(false);
    expect(postOn({}, 'morning')).toBe(false);
    expect(postOn({ posts: { morning: true } }, 'morning')).toBe(true);
  });
  it('the same defaults as the bot', () => {
    GROUP_POSTS.forEach((p) => expect(postOn({}, p.key)).toBe(server.postOn({}, p.key)));
  });
});
