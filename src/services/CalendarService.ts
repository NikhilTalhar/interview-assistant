export interface CalendarEventInput {
  title: string;
  description?: string;
  location?: string;
  startIso: string;
  durationMinutes?: number;
}

function formatIcsDate(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function escapeIcsText(text: string): string {
  return (text || '')
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

/**
 * Generates a standard RFC-5545 .ics calendar invite compatible with Outlook, Google Calendar, and Apple Calendar.
 */
export function buildIcsContent(event: CalendarEventInput): string {
  const start = new Date(event.startIso);
  if (Number.isNaN(start.getTime())) {
    throw new Error('Invalid start date/time for calendar event.');
  }
  const durationMs = Math.max(5, event.durationMinutes ?? 30) * 60_000;
  const end = new Date(start.getTime() + durationMs);
  const uid = `ia-${Date.now()}@personal-assistant.local`;

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//AI Personal Assistant//EN',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${formatIcsDate(new Date())}`,
    `DTSTART:${formatIcsDate(start)}`,
    `DTEND:${formatIcsDate(end)}`,
    `SUMMARY:${escapeIcsText(event.title || 'Follow-Up Meeting')}`,
  ];

  if (event.description) lines.push(`DESCRIPTION:${escapeIcsText(event.description)}`);
  if (event.location) lines.push(`LOCATION:${escapeIcsText(event.location)}`);

  lines.push('END:VEVENT', 'END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

/**
 * Builds a safe mailto: URI for opening a pre-filled draft in the user's default email client.
 */
export function buildMailtoUrl(to: string, subject: string, body: string): string {
  const params = new URLSearchParams();
  if (subject) params.set('subject', subject);
  if (body) params.set('body', body);
  const recipient = (to || '').trim();
  const qs = params.toString().replace(/\+/g, '%20');
  return `mailto:${encodeURIComponent(recipient)}${qs ? '?' + qs : ''}`;
}
