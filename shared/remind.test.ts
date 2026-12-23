import { test } from 'node:test';
import assert from 'node:assert/strict';
import { googleCalendarUrl, remindAt, reminderIcs } from './remind.ts';

test('the reminder rings a day later, on the next quarter hour', () => {
  const now = Date.UTC(2026, 11, 11, 14, 7); // 16:07 in UTC+2
  assert.equal(remindAt(now, 120), Date.UTC(2026, 11, 12, 14, 15));
});

test('a reminder that would ring at night moves to 9 AM', () => {
  const late = Date.UTC(2026, 11, 11, 23, 30); // 01:30 on Dec 12 in UTC+2
  assert.equal(remindAt(late, 120), Date.UTC(2026, 11, 13, 7, 0)); // 9:00 on Dec 13 in UTC+2
  const early = Date.UTC(2026, 11, 11, 10, 0); // 05:00 in UTC-5
  assert.equal(remindAt(early, -300), Date.UTC(2026, 11, 12, 14, 0)); // 9:00 in UTC-5
});

test('the calendar file is valid iCalendar text', () => {
  const at = Date.UTC(2026, 11, 12, 14, 15);
  const ics = reminderIcs({ at, now: Date.UTC(2026, 11, 11, 14, 7), site: 'https://example.app/#free', uid: 'abc@example.app' });
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n') && ics.endsWith('END:VCALENDAR\r\n'));
  assert.ok(!/[^\r]\n/.test(ics), 'every line ends in CRLF');
  for (const line of ics.split('\r\n')) assert.ok(line.length <= 75, line);
  const flat = ics.replace(/\r\n /g, '');
  assert.match(flat, /\r\nDTSTART:20261212T141500Z\r\nDTEND:20261212T143000Z\r\n/);
  assert.match(flat, /\r\nDESCRIPTION:Your X archive has probably arrived by email\\, so download the zip without unpacking it and drop it here: https:\/\/example\.app\/#free\r\n/);
  assert.match(flat, /\r\nURL:https:\/\/example\.app\/#free\r\n/);
  assert.match(flat, /\r\nBEGIN:VALARM\r\nACTION:DISPLAY\r\n/);
});

test('Google Calendar gets the same time and the link back', () => {
  const u = new URL(googleCalendarUrl(Date.UTC(2026, 11, 12, 14, 15), 'https://example.app/#free'));
  assert.equal(u.host, 'calendar.google.com');
  assert.equal(u.searchParams.get('action'), 'TEMPLATE');
  assert.equal(u.searchParams.get('dates'), '20261212T141500Z/20261212T143000Z');
  assert.match(u.searchParams.get('details')!, /drop it here: https:\/\/example\.app\/#free$/);
});
