import { describe, it, expect } from 'vitest';
import { buildTelegramNotice, buildJoinNotice, buildNudgeText, escTg, dashboardFooter, SU_SITE_URL, describeChanges } from './telegramMessage';

describe('escTg', () => {
  it('escapes the three parse-mode-breaking characters', () => {
    expect(escTg('a & b < c > d')).toBe('a &amp; b &lt; c &gt; d');
  });
  it('leaves quotes and other characters alone', () => {
    expect(escTg('"O\'Brien" 100%')).toBe('"O\'Brien" 100%');
  });
  it('handles null/undefined', () => {
    expect(escTg(null)).toBe('');
    expect(escTg(undefined)).toBe('');
  });
});

describe('dashboardFooter', () => {
  it('deep-links to the collection route', () => {
    expect(dashboardFooter('meetings')).toContain(`${SU_SITE_URL}/app/meetings`);
  });
  it('falls back to the app home for an unknown collection', () => {
    expect(dashboardFooter('nope')).toContain(`${SU_SITE_URL}/app`);
    expect(dashboardFooter('nope')).not.toContain('/app/');
  });
  it('is a bare URL, never an anchor tag (the sanitiser strips <a>)', () => {
    expect(dashboardFooter('projects')).not.toContain('<a');
  });
});

describe('buildTelegramNotice', () => {
  it('returns null for collections we do not announce', () => {
    expect(buildTelegramNotice('members', { name: 'X' })).toBeNull();
    expect(buildTelegramNotice('departments', { name: 'X' })).toBeNull();
  });

  it('every announced notice ends with the dashboard link', () => {
    for (const col of ['projects', 'events', 'meetings', 'announcements', 'suggestions']) {
      const notice = buildTelegramNotice(col, { title: 'T', status: 'todo' }, 'created');
      expect(notice.text).toContain(SU_SITE_URL);
      expect(notice.text.trimEnd().endsWith(`${SU_SITE_URL}${col === 'suggestions' ? '/app/suggestions' : `/app/${col}`}`)).toBe(true);
    }
  });

  it('escapes a malicious title so it cannot break parse mode', () => {
    const notice = buildTelegramNotice('projects', { title: '<b>x</b> & <script>', status: 'todo' });
    expect(notice.text).toContain('&lt;b&gt;x&lt;/b&gt; &amp; &lt;script&gt;');
    expect(notice.text).not.toContain('<script>');
  });

  describe('projects', () => {
    it('includes status, priority, due date and assignee count', () => {
      const notice = buildTelegramNotice('projects', {
        title: 'Launch', status: 'in-progress', priority: 'High', dueDate: '2026-08-15',
        assignedMembers: ['a', 'b', 'c'],
      }, 'created');
      expect(notice.text).toContain('Launch');
      expect(notice.text).toContain('Status: in-progress');
      expect(notice.text).toContain('Priority: High');
      expect(notice.text).toContain('Due 2026-08-15');
      expect(notice.text).toContain('3 members assigned');
      expect(notice.audience).toBe('admins');
    });

    it('a proposal reads as awaiting approval, not "created"', () => {
      const notice = buildTelegramNotice('projects', { title: 'Idea', status: 'proposed', proposedBy: 'u1', proposedTo: 'mgr' }, 'created');
      expect(notice.text).toContain('Project proposal');
      expect(notice.text).toContain('Awaiting approval');
      expect(notice.text).not.toContain('created');
      expect(notice.recipientIds).toEqual(expect.arrayContaining(['u1', 'mgr']));
    });

    it('singular "member" for a single assignee', () => {
      const notice = buildTelegramNotice('projects', { title: 'X', assignedMembers: ['solo'] });
      expect(notice.text).toContain('1 member assigned');
      expect(notice.text).not.toContain('1 members');
    });
  });

  describe('events', () => {
    it('includes date/time and city · branch as the place', () => {
      const notice = buildTelegramNotice('events', {
        title: 'Quiz', status: 'upcoming', date: '2026-07-26', time: '14:00', endTime: '16:00',
        city: 'Tashkent', branch: 'Drujba',
      });
      expect(notice.text).toContain('Quiz');
      expect(notice.text).toContain('2026-07-26');
      expect(notice.text).toContain('14:00–16:00');
      expect(notice.text).toContain('Tashkent · Drujba');
    });

    it('falls back to legacy location only when city/branch are absent', () => {
      const notice = buildTelegramNotice('events', { title: 'X', location: 'Old Hall' });
      expect(notice.text).toContain('Old Hall');
    });
  });

  describe('meetings', () => {
    it('includes the time range, location and attendee count', () => {
      const notice = buildTelegramNotice('meetings', {
        title: 'One-to-one', date: '2026-07-20', startTime: '14:00', endTime: '14:30',
        location: 'Room 2', attendees: ['x', 'y'],
      });
      expect(notice.text).toContain('2026-07-20');
      expect(notice.text).toContain('14:00–14:30');
      expect(notice.text).toContain('Room 2');
      expect(notice.text).toContain('2 attending');
    });
  });

  describe('announcements', () => {
    it('a published announcement goes to everyone with a content preview', () => {
      const notice = buildTelegramNotice('announcements', { title: 'Notice', status: 'published', content: 'Body text here' });
      expect(notice.audience).toBe('all');
      expect(notice.text).toContain('New announcement');
      expect(notice.text).toContain('Body text here');
    });

    it('truncates a long preview with an ellipsis', () => {
      const long = 'x'.repeat(300);
      const notice = buildTelegramNotice('announcements', { title: 'N', status: 'published', content: long });
      expect(notice.text).toContain('…');
      expect(notice.text.length).toBeLessThan(long.length);
    });

    it('a proposal pings only admins/proposer, not everyone', () => {
      const notice = buildTelegramNotice('announcements', { title: 'Draft', status: 'proposed', proposedBy: 'u2', content: 'hi' });
      expect(notice.audience).toBe('admins');
      expect(notice.recipientIds).toEqual(['u2']);
      expect(notice.text).toContain('Announcement proposal');
    });
  });

  describe('suggestions', () => {
    it('previews the message body and goes to admins only', () => {
      const notice = buildTelegramNotice('suggestions', { title: 'Idea', message: 'We should do X' });
      expect(notice.audience).toBe('admins');
      expect(notice.recipientIds).toEqual([]);
      expect(notice.text).toContain('We should do X');
    });
  });
});

describe('buildJoinNotice', () => {
  it('names the member and project (escaped) and links to Projects', () => {
    const n = buildJoinNotice({ title: 'Run & <Fun>', assignedMembers: ['lead'] }, 'Mia <3');
    expect(n.text).toContain('<b>Mia &lt;3</b> joined project <b>Run &amp; &lt;Fun&gt;</b>');
    expect(n.text).toContain(`${SU_SITE_URL}/app/projects`);
  });
  it('goes to the project\'s people, de-duplicated — not to admins', () => {
    const n = buildJoinNotice({ assignedMembers: ['a', 'b'], createdBy: 'a', proposedBy: 'c' }, 'Mia');
    expect(n.recipientIds).toEqual(['a', 'b', 'c']);
    expect(n.audience).toBeUndefined();
  });
});

describe('buildNudgeText', () => {
  it('greets by first name (escaped) and links to the dashboard', () => {
    const t = buildNudgeText('Mia <Rahimova>');
    expect(t).toContain('Hi <b>Mia</b>!');
    expect(t).toContain(`${SU_SITE_URL}/app`);
    expect(buildNudgeText('<b>x').split('\n')[0]).toContain('&lt;b&gt;x');
  });
  it('works without a name', () => {
    expect(buildNudgeText('')).toMatch(/^👋 Hi! /);
  });
});

describe('deep links to the exact item', () => {
  it('itemRoute', async () => {
    const { itemRoute } = await import('./telegramMessage');
    expect(itemRoute('projects', 'p 1')).toBe('/app/projects/p%201');
    expect(itemRoute('events', 'e1')).toBe('/app/events?open=e1');
    expect(itemRoute('meetings', 'm1')).toBe('/app/meetings?open=m1');
    expect(itemRoute('announcements', 'a1')).toBe('/app/announcements?open=a1');
    expect(itemRoute('suggestions', 's1')).toBe('/app/suggestions');
    expect(itemRoute('events')).toBe('/app/events');
  });
  it('notices link to the item, deletions to the section', async () => {
    const { buildTelegramNotice, SU_SITE_URL: url } = await import('./telegramMessage');
    expect(buildTelegramNotice('events', { id: 'e1', title: 'Gala' }, 'created').text).toContain(`${url}/app/events?open=e1`);
    expect(buildTelegramNotice('events', { id: 'e1', title: 'Gala' }, 'deleted').text).not.toContain('?open=');
  });
});

describe('describeChanges (what an edit changed, for the bot)', () => {
  it('lists the fields that are news, with raw values', () => {
    expect(describeChanges('projects', { title: 'A', dueDate: '2026-11-16', description: 'x', progress: 10 }, { title: 'A', dueDate: '2026-11-18', description: 'y', progress: 50 }))
      .toEqual([{ field: 'dueDate', from: '2026-11-16', to: '2026-11-18' }]);
  });
  it('a description, notes or progress edit is not news', () => {
    expect(describeChanges('meetings', { notes: 'a' }, { notes: 'b' })).toEqual([]);
    expect(describeChanges('announcements', { content: 'typo' }, { content: 'fixed' })).toEqual([]);
  });
  it('people added and removed, by id', () => {
    expect(describeChanges('meetings', { attendees: ['a', 'b'] }, { attendees: ['b', 'c'] }))
      .toEqual([{ field: 'people', added: ['c'], removed: ['a'] }]);
    expect(describeChanges('suggestions', { title: 'a' }, { title: 'b' })).toEqual([]);
  });
});
