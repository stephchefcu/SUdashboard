import { describe, it, expect } from 'vitest';
import { settingsOptions, isArchivedMember, getInitials, formatDate, generateId, toList, snapToOption, buildApprovedMemberData, groupMeetingsByDay, isValidEmail, getMissingFields, safeUrl, socialLink, photoFileProblem, photoAttempts, MAX_PHOTO_BYTES } from './helpers';

describe('safeUrl', () => {
  it('passes through http and https URLs', () => {
    expect(safeUrl('https://linkedin.com/in/x')).toBe('https://linkedin.com/in/x');
    expect(safeUrl('http://example.com')).toBe('http://example.com');
    expect(safeUrl('HTTPS://Example.com')).toBe('HTTPS://Example.com');
  });
  it('assumes https for a scheme-less value', () => {
    expect(safeUrl('linkedin.com/in/x')).toBe('https://linkedin.com/in/x');
    expect(safeUrl('  instagram.com/y  ')).toBe('https://instagram.com/y');
  });
  it('drops dangerous schemes (javascript:, data:, vbscript:)', () => {
    expect(safeUrl('javascript:alert(1)')).toBeUndefined();
    expect(safeUrl('JavaScript:alert(1)')).toBeUndefined();
    expect(safeUrl('data:text/html,<script>')).toBeUndefined();
    expect(safeUrl('vbscript:msgbox')).toBeUndefined();
    expect(safeUrl('mailto:x@y.com')).toBeUndefined();
  });
  it('returns undefined for empty / nullish input', () => {
    expect(safeUrl('')).toBeUndefined();
    expect(safeUrl(null)).toBeUndefined();
    expect(safeUrl(undefined)).toBeUndefined();
    expect(safeUrl('   ')).toBeUndefined();
  });
});

describe('getInitials', () => {
  it('returns ?? for empty/nullish', () => {
    expect(getInitials('')).toBe('??');
    expect(getInitials(null)).toBe('??');
  });
  it('uses first two letters of a single name', () => {
    expect(getInitials('Zaid')).toBe('ZA');
  });
  it('uses first + last initials for a full name', () => {
    expect(getInitials('Test Member')).toBe('TM');
  });
  it('ignores extra whitespace', () => {
    expect(getInitials('  Behruz   Botirov ')).toBe('BB');
  });
});

describe('formatDate', () => {
  it('returns empty string for empty input', () => {
    expect(formatDate('')).toBe('');
  });
  it('passes through unparseable strings', () => {
    expect(formatDate('not-a-date')).toBe('not-a-date');
  });
  it('formats a valid ISO date', () => {
    expect(formatDate('2026-07-07')).toMatch(/2026/);
  });
});

describe('generateId', () => {
  it('applies the given prefix', () => {
    expect(generateId('proj')).toMatch(/^proj-/);
  });
  it('produces distinct ids on successive calls', () => {
    expect(generateId('x')).not.toBe(generateId('x'));
  });
});

describe('toList', () => {
  it('returns [] for empty/nullish/blank', () => {
    expect(toList(null)).toEqual([]);
    expect(toList(undefined)).toEqual([]);
    expect(toList('')).toEqual([]);
    expect(toList('   ')).toEqual([]);
  });
  it('splits and trims a comma string, dropping blanks', () => {
    expect(toList('a, b ,, c ')).toEqual(['a', 'b', 'c']);
  });
  it('passes through an array, dropping falsy entries', () => {
    expect(toList(['x', '', 'y', null])).toEqual(['x', 'y']);
  });
});

describe('snapToOption', () => {
  it('keeps the value when it is a valid option', () => {
    expect(snapToOption('Events', ['Executive', 'Events', 'Finance'])).toBe('Events');
  });
  it('falls back to the first option when the value is absent (the select trap)', () => {
    // Regression: registration defaulted department to "Events" but the options
    // were ["Operations"], so "Events" got silently saved. Now it snaps.
    expect(snapToOption('Events', ['Operations'])).toBe('Operations');
    expect(snapToOption('Main Campus', ['Drujba', 'Shahriston'])).toBe('Drujba');
  });
  it('leaves the value untouched when there are no options yet', () => {
    expect(snapToOption('Tashkent', [])).toBe('Tashkent');
    expect(snapToOption('Tashkent', undefined)).toBe('Tashkent');
  });
});

describe('buildApprovedMemberData', () => {
  const app = {
    id: 'uid-1',
    name: 'Azamat Kasimov',
    email: 'azamat@uni.edu',
    role: 'Data analyst',
    department: 'Events',
    city: 'Samarkand',
    branch: 'North Campus',
    telegram: '@azyk',
    skills: ['Researching', 'Analyzing'],
    interests: ['Football'],
    status: 'pending',
    isAdmin: true,
    createdAt: '2026-07-01T00:00:00Z',
    emailLowerCase: 'azamat@uni.edu',
  };

  it('keeps the applicant-submitted role (was hardcoded to "Officer")', () => {
    const form = { name: 'Azamat Kasimov', email: 'azamat@uni.edu', username: 'azyk', department: 'Operations', role: 'Data analyst', phone: '', faculty: '', skills: '' };
    expect(buildApprovedMemberData(app, form).role).toBe('Data analyst');
  });

  it('defaults role to "Officer" only when none is provided', () => {
    const form = { name: 'X', email: 'x@x.co', username: 'x', department: 'Operations', role: '', skills: '' };
    expect(buildApprovedMemberData({}, form).role).toBe('Officer');
  });

  it('does not crash and preserves array skills (the .split regression)', () => {
    const form = { name: 'Azamat', email: 'a@a.co', username: 'a', department: 'Operations', role: 'x', skills: '' };
    expect(buildApprovedMemberData(app, form).skills).toEqual(['Researching', 'Analyzing']);
  });

  it('parses admin-edited comma skills over the applicant array', () => {
    const form = { name: 'A', email: 'a@a.co', username: 'a', department: 'Operations', role: 'x', skills: 'leadership, comms' };
    expect(buildApprovedMemberData(app, form).skills).toEqual(['leadership', 'comms']);
  });

  it('strips server-managed / privilege fields', () => {
    const form = { name: 'A', email: 'a@a.co', username: 'a', department: 'Operations', role: 'x', skills: '' };
    const out = buildApprovedMemberData(app, form);
    expect(out.status).toBeUndefined();
    expect(out.isAdmin).toBeUndefined();
    expect(out.createdAt).toBeUndefined();
    expect(out.emailLowerCase).toBeUndefined();
  });

  it('does not copy arbitrary applicant-written fields onto the member doc', () => {
    const form = { name: 'A', email: 'a@a.co', username: 'a', department: 'Operations', role: 'x', skills: '' };
    const out = buildApprovedMemberData({ ...app, telegramChatId: '999', archivedAt: 'x', notifiedAt: 'y', anything: 1 }, form);
    expect(out.telegramChatId).toBeUndefined();
    expect(out.archivedAt).toBeUndefined();
    expect(out.notifiedAt).toBeUndefined();
    expect(out.anything).toBeUndefined();
    expect(out.id).toBeUndefined(); // approveMember sets id/uid from the call's uid
  });

  it('carries city/branch from the application', () => {
    const form = { name: 'A', email: 'a@a.co', username: 'a', department: 'Operations', role: 'x', skills: '' };
    const out = buildApprovedMemberData(app, form);
    expect(out.city).toBe('Samarkand');
    expect(out.branch).toBe('North Campus');
  });

  it('leaves city/branch empty when the application lacks them (no invented defaults)', () => {
    const form = { name: 'A', email: 'a@a.co', username: 'a', department: 'Operations', role: 'x', skills: '' };
    const out = buildApprovedMemberData({ id: 'u2' }, form);
    expect(out.city).toBe('');
    expect(out.branch).toBe('');
    expect(out.interests).toEqual([]);
  });

  it('trims admin-entered name/email and applies the edited department', () => {
    const form = { name: '  Azamat  ', email: ' a@a.co ', username: 'a', department: 'Operations', role: 'x', skills: '' };
    const out = buildApprovedMemberData(app, form);
    expect(out.name).toBe('Azamat');
    expect(out.email).toBe('a@a.co');
    expect(out.department).toBe('Operations');
  });
});

describe('isValidEmail', () => {
  it('accepts a normal address (and trims surrounding space)', () => {
    expect(isValidEmail('a@b.co')).toBe(true);
    expect(isValidEmail('  behruz@uni.edu  ')).toBe(true);
  });
  it('rejects malformed or empty values', () => {
    expect(isValidEmail('')).toBe(false);
    expect(isValidEmail('no-at-sign')).toBe(false);
    expect(isValidEmail('missing@domain')).toBe(false);
    expect(isValidEmail('a b@c.co')).toBe(false);
    expect(isValidEmail(null)).toBe(false);
    expect(isValidEmail(undefined)).toBe(false);
  });
});

describe('getMissingFields', () => {
  const fields = [
    { key: 'name', label: 'Name' },
    { key: 'email', label: 'Email' },
    { key: 'skills', label: 'Skills' },
  ];
  it('returns [] when every required field is filled', () => {
    expect(getMissingFields({ name: 'A', email: 'a@a.co', skills: ['x'] }, fields)).toEqual([]);
  });
  it('flags blank strings, whitespace-only strings and empty arrays', () => {
    expect(getMissingFields({ name: '', email: '   ', skills: [] }, fields))
      .toEqual(['Name', 'Email', 'Skills']);
  });
  it('flags missing/nullish keys', () => {
    expect(getMissingFields({ name: 'A' }, fields)).toEqual(['Email', 'Skills']);
  });
  it('treats a non-empty array as present', () => {
    expect(getMissingFields({ name: 'A', email: 'a@a.co', skills: ['leadership'] }, fields)).toEqual([]);
  });
});

describe('groupMeetingsByDay', () => {
  const now = new Date('2026-07-08T09:00:00'); // "today" reference

  it('labels today, tomorrow and yesterday relatively', () => {
    const groups = groupMeetingsByDay([
      { id: 'a', date: '2026-07-08', startTime: '10:00' },
      { id: 'b', date: '2026-07-09', startTime: '10:00' },
      { id: 'c', date: '2026-07-07', startTime: '10:00' },
    ], now);
    const rel = Object.fromEntries(groups.map(g => [g.key, g.relative]));
    expect(rel['2026-07-08']).toBe('Today');
    expect(rel['2026-07-09']).toBe('Tomorrow');
    expect(rel['2026-07-07']).toBe('Yesterday');
  });

  it('orders upcoming days first (ascending), past days last (descending)', () => {
    const groups = groupMeetingsByDay([
      { id: 'past1', date: '2026-07-01', startTime: '10:00' },
      { id: 'future', date: '2026-07-20', startTime: '10:00' },
      { id: 'today', date: '2026-07-08', startTime: '10:00' },
      { id: 'past2', date: '2026-07-05', startTime: '10:00' },
    ], now);
    expect(groups.map(g => g.key)).toEqual(['2026-07-08', '2026-07-20', '2026-07-05', '2026-07-01']);
    expect(groups.find(g => g.key === '2026-07-01').isPast).toBe(true);
    expect(groups.find(g => g.key === '2026-07-08').isPast).toBe(false);
  });

  it('sorts meetings within a day by start time', () => {
    const [group] = groupMeetingsByDay([
      { id: 'late', date: '2026-07-08', startTime: '15:00' },
      { id: 'early', date: '2026-07-08', startTime: '09:00' },
    ], now);
    expect(group.list.map(m => m.id)).toEqual(['early', 'late']);
  });

  it('handles missing dates and empty input gracefully', () => {
    expect(groupMeetingsByDay([], now)).toEqual([]);
    expect(groupMeetingsByDay(null, now)).toEqual([]);
    const [g] = groupMeetingsByDay([{ id: 'x' }], now);
    expect(g.key).toBe('undated');
    expect(g.label).toBe('No date set');
  });
});

describe('socialLink', () => {
  it('turns a handle into a profile link', () => {
    expect(socialLink('instagram', '@nina')).toBe('https://instagram.com/nina');
    expect(socialLink('instagram', 'nina.uz')).toBe('https://instagram.com/nina.uz');
    expect(socialLink('linkedin', 'nina-tester')).toBe('https://linkedin.com/in/nina-tester');
  });
  it('keeps links as typed (safeUrl adds https:// on display)', () => {
    expect(socialLink('linkedin', ' linkedin.com/in/nina ')).toBe('linkedin.com/in/nina');
    expect(socialLink('instagram', 'instagram.com/nina')).toBe('instagram.com/nina');
    expect(socialLink('instagram', 'https://www.instagram.com/nina/')).toBe('https://www.instagram.com/nina/');
  });
  it('leaves empty and unsafe values for safeUrl to handle', () => {
    expect(socialLink('linkedin', '')).toBe('');
    expect(socialLink('linkedin', undefined)).toBe('');
    expect(safeUrl(socialLink('instagram', 'javascript:alert(1)'))).toBeUndefined();
  });
});

describe('photoFileProblem', () => {
  const file = (type, size) => ({ type, size });
  it('accepts ordinary phone photos, which are often over 5MB', () => {
    expect(photoFileProblem(file('image/jpeg', 12 * 1024 * 1024))).toBe('');
    expect(photoFileProblem(file('image/heic', 3 * 1024 * 1024))).toBe('');
  });
  it('lets the decoder judge a file with no reported type', () => {
    expect(photoFileProblem(file('', 1024))).toBe('');
  });
  it('rejects non-images and huge files with a readable reason', () => {
    expect(photoFileProblem(file('application/pdf', 1024))).toMatch(/photo/);
    expect(photoFileProblem(file('image/png', MAX_PHOTO_BYTES + 1))).toMatch(/too large/);
    expect(photoFileProblem(null)).toBeTruthy();
  });
});

describe('isArchivedMember', () => {
  it('matches archived status case-insensitively', () => {
    expect(isArchivedMember({ status: 'archived' })).toBe(true);
    expect(isArchivedMember({ status: 'Archived' })).toBe(true);
  });
  it('treats missing or other statuses as active', () => {
    expect(isArchivedMember({ status: 'active' })).toBe(false);
    expect(isArchivedMember({})).toBe(false);
    expect(isArchivedMember(null)).toBe(false);
  });
});

describe('settingsOptions', () => {
  it('uses the Settings list plus values already in use, de-duplicated', () => {
    const settings = { registration: { branches: ['Drujba', 'Chilanzar'] } };
    expect(settingsOptions(settings, 'branches', ['Chilanzar', 'Yunusabad', '', null])).toEqual(['Drujba', 'Chilanzar', 'Yunusabad']);
  });
  it('reads a legacy top-level list', () => {
    expect(settingsOptions({ cities: ['Tashkent'] }, 'cities')).toEqual(['Tashkent']);
  });
  it('never invents choices when Settings has none', () => {
    expect(settingsOptions({}, 'branches')).toEqual([]);
    expect(settingsOptions(undefined, 'cities')).toEqual([]);
  });
});

describe('photoAttempts', () => {
  it('starts at the requested size and steps quality, then size, down', () => {
    const a = photoAttempts(1000, 0.75);
    expect(a[0]).toEqual([1000, 0.75]);
    expect(a[1]).toEqual([1000, 0.6]);
    expect(a.at(-1)).toEqual([500, 0.52]);
    for (let i = 1; i < a.length; i += 1) {
      expect(a[i][0] <= a[i - 1][0] && a[i][1] <= a[i - 1][1]).toBe(true);
    }
  });
});
