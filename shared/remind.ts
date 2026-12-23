// "Remind me tomorrow" on the archive way. X takes about a day to send the archive, so the visitor gets a
// calendar entry for the same time tomorrow, never before 9 AM their time, with the link back here. The page
// works the time out; Apple and Outlook calendars take it as a file from /api/remind.ics, Google Calendar
// from a link of its own.

const MIN = 60_000;
const DAY = 1440 * MIN;

export const REMIND_TITLE = 'Postmortem: your X archive should be ready';
export const remindText = (site: string) =>
  `Your X archive has probably arrived by email, so download the zip without unpacking it and drop it here: ${site}`;

// now: unix ms. tz: minutes to add to UTC to get the visitor's clock (e.g. +180 for UTC+3).
export function remindAt(now: number, tz: number): number {
  const q = 15 * MIN;
  let local = Math.ceil((now + DAY + tz * MIN) / q) * q; // the next quarter hour, a day on
  const mins = (((local % DAY) + DAY) % DAY) / MIN;
  if (mins < 9 * 60) local += (9 * 60 - mins) * MIN; // one that rings at night gets missed
  return local - tz * MIN;
}

// 20261212T141500Z
const icsTime = (t: number) => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

// iCalendar text (RFC 5545): backslash, semicolon and comma are escaped, line breaks become \n, and long
// lines fold at 75 characters (all of it is ASCII, so characters are octets).
const esc = (s: string) => s.replace(/[\\;,]/g, (c) => '\\' + c).replace(/\r?\n/g, '\\n');
function fold(line: string): string {
  const parts = [line.slice(0, 75)];
  for (let i = 75; i < line.length; i += 74) parts.push(' ' + line.slice(i, i + 74));
  return parts.join('\r\n');
}

export function reminderIcs(o: { at: number; now: number; site: string; uid: string }): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Postmortem//Reminder//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${o.uid}`,
    `DTSTAMP:${icsTime(o.now)}`,
    `DTSTART:${icsTime(o.at)}`,
    `DTEND:${icsTime(o.at + 15 * MIN)}`,
    `SUMMARY:${esc(REMIND_TITLE)}`,
    `DESCRIPTION:${esc(remindText(o.site))}`,
    `URL:${o.site}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${esc(REMIND_TITLE)}`,
    'TRIGGER:PT0M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(fold).join('\r\n') + '\r\n';
}

export function googleCalendarUrl(at: number, site: string): string {
  const q = new URLSearchParams({ action: 'TEMPLATE', text: REMIND_TITLE, dates: `${icsTime(at)}/${icsTime(at + 15 * MIN)}`, details: remindText(site) });
  return `https://calendar.google.com/calendar/render?${q}`;
}
