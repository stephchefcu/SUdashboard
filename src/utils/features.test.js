import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';
import { EXTERNAL_CALENDARS, externalCalendarsOn } from './features';

const server = createRequire(import.meta.url)('../../functions/features.js');

describe('features switched in code', () => {
  it('outside calendars: the app and the server agree', () => {
    expect(EXTERNAL_CALENDARS).toBe(server.EXTERNAL_CALENDARS);
  });
  it('outside calendars are off (internal calendar only), and the test hook needs an emulator build', async () => {
    expect(EXTERNAL_CALENDARS).toBe(false);
    globalThis.window = { __SU_EXTERNAL_CALENDARS__: true };
    try { expect(externalCalendarsOn()).toBe(false); } finally { delete globalThis.window; }
    expect(await server.externalCalendarsOn(null)).toBe(false);
  });
});
