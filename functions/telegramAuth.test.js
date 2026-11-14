// Unit tests for functions/telegramAuth.js (Mini App sign-in). Run by `npm test`.
import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';

const require = createRequire(import.meta.url);
const { verifyWebAppInitData, buildInitData } = require('./telegramAuth.js');

const TOKEN = '123:abc';
const now = 1_800_000_000;
const good = buildInitData({ auth_date: String(now - 30), query_id: 'q1', user: { id: 42, first_name: 'Bek' } }, TOKEN);

describe('verifyWebAppInitData', () => {
  it('accepts data signed with our bot token', () => {
    expect(verifyWebAppInitData(good, TOKEN, now)).toMatchObject({ user: { id: 42 }, authDate: now - 30 });
  });
  it('refuses another token, tampering, old data and junk', () => {
    expect(verifyWebAppInitData(good, '999:zzz', now)).toBeNull();
    expect(verifyWebAppInitData(good.replace('%22id%22%3A42', '%22id%22%3A43'), TOKEN, now)).toBeNull();
    expect(verifyWebAppInitData(good, TOKEN, now + 7200)).toBeNull();
    expect(verifyWebAppInitData('', TOKEN, now)).toBeNull();
    expect(verifyWebAppInitData('hash=xyz', TOKEN, now)).toBeNull();
    expect(verifyWebAppInitData(good, '', now)).toBeNull();
  });
  it('needs a real user id', () => {
    const noUser = buildInitData({ auth_date: String(now) }, TOKEN);
    expect(verifyWebAppInitData(noUser, TOKEN, now)).toBeNull();
    const badId = buildInitData({ auth_date: String(now), user: { id: -1 } }, TOKEN);
    expect(verifyWebAppInitData(badId, TOKEN, now)).toBeNull();
  });
});
