import { describe, it, expect } from 'vitest';
import { calendarEntry, googleCalendarUrl, icsText, icsFileName } from './calendar';

const event = { id: 'e1', title: 'Autumn Gala, part 2', date: '2026-12-10', time: '18:00', endTime: '21:30', location: 'Main Hall', city: 'Tashkent', description: 'Dress code; smart.' };

describe('calendarEntry', () => {
  it('turns Tashkent times into UTC', () => {
    const e = calendarEntry('events', event, 'https://x/app/events?open=e1');
    expect(e.start.toISOString()).toBe('2026-12-10T13:00:00.000Z');
    expect(e.end.toISOString()).toBe('2026-12-10T16:30:00.000Z');
    expect(e.allDay).toBe(false);
    expect(e.location).toBe('Main Hall, Tashkent');
    expect(e.details).toContain('Open in the SU dashboard: https://x/app/events?open=e1');
  });
  it('meetings use startTime; no end means an hour', () => {
    const e = calendarEntry('meetings', { id: 'm1', title: 'Sync', date: '2026-12-09', startTime: '15:00' });
    expect(e.start.toISOString()).toBe('2026-12-09T10:00:00.000Z');
    expect(e.end.toISOString()).toBe('2026-12-09T11:00:00.000Z');
  });
  it('no time is an all-day entry', () => {
    const e = calendarEntry('events', { id: 'e2', title: 'Fair', date: '2026-12-31' });
    expect(e.allDay).toBe(true);
    expect(googleCalendarUrl(e)).toContain('dates=20261231%2F20270101');
  });
  it('nothing for an undated, cancelled or denied item', () => {
    expect(calendarEntry('events', { id: 'x', title: 'T' })).toBe(null);
    expect(calendarEntry('meetings', { id: 'x', date: '2026-12-01', status: 'cancelled' })).toBe(null);
    expect(calendarEntry('events', { id: 'x', date: '2026-12-01', status: 'denied' })).toBe(null);
  });
});

describe('googleCalendarUrl', () => {
  it('is a Google Calendar template link with UTC times', () => {
    const url = new URL(googleCalendarUrl(calendarEntry('events', event)));
    expect(url.origin).toBe('https://calendar.google.com');
    expect(url.searchParams.get('action')).toBe('TEMPLATE');
    expect(url.searchParams.get('text')).toBe('Autumn Gala, part 2');
    expect(url.searchParams.get('dates')).toBe('20261210T130000Z/20261210T163000Z');
  });
});

describe('icsText', () => {
  it('is a valid single-event calendar with escaped text', () => {
    const ics = icsText(calendarEntry('events', event, 'https://x/e'), new Date('2026-12-01T00:00:00Z'));
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics).toContain('DTSTART:20261210T130000Z');
    expect(ics).toContain('SUMMARY:Autumn Gala\\, part 2');
    expect(ics).toContain('UID:events-e1@su-dashboard');
    expect(ics.trimEnd().endsWith('END:VCALENDAR')).toBe(true);
    expect(ics.split('\r\n').every((l) => l.length <= 75)).toBe(true);
  });
  it('file names keep letters and digits only', () => {
    expect(icsFileName({ title: 'Autumn Gala / 2026!' })).toBe('Autumn Gala  2026.ics');
    expect(icsFileName({ title: '///' })).toBe('event.ics');
  });
});
