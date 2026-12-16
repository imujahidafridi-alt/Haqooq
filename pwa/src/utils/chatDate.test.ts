import { describe, expect, it } from 'vitest';
import { formatInboxTimestamp, formatMessageTimestamp, toChatDate } from './chatDate';

describe('chat timestamp formatting', () => {
  it('converts Firestore Timestamp-like values', () => {
    const expected = new Date(2026, 11, 16, 10, 30);

    expect(toChatDate({ toDate: () => expected })?.getTime()).toBe(expected.getTime());
  });

  it('formats numeric message timestamps', () => {
    const timestamp = new Date(2026, 11, 16, 10, 30).getTime();

    expect(formatMessageTimestamp(timestamp)).not.toBe('');
  });

  it('does not display invalid or missing timestamps as Invalid Date', () => {
    expect(formatInboxTimestamp('not-a-date')).toBe('');
    expect(formatInboxTimestamp(undefined)).toBe('');
  });

  it('uses a relative label for yesterday', () => {
    const now = new Date(2026, 11, 16, 10, 30);
    const yesterday = new Date(2026, 11, 15, 23, 45);

    expect(formatInboxTimestamp(yesterday, now)).toBe('Yesterday');
  });
});
