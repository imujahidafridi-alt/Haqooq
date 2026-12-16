export const toChatDate = (value: unknown): Date | null => {
  let date: Date | null = null;

  if (value instanceof Date) {
    date = value;
  } else if (typeof value === 'string' || typeof value === 'number') {
    date = new Date(value);
  } else if (value && typeof value === 'object') {
    const timestamp = value as { toDate?: unknown; seconds?: unknown; _seconds?: unknown };
    if (typeof timestamp.toDate === 'function') {
      date = timestamp.toDate() as Date;
    } else {
      const seconds = typeof timestamp.seconds === 'number'
        ? timestamp.seconds
        : timestamp._seconds;
      if (typeof seconds === 'number') date = new Date(seconds * 1000);
    }
  }

  return date && !Number.isNaN(date.getTime()) ? date : null;
};

export const formatInboxTimestamp = (value: unknown, now = new Date()): string => {
  const date = toChatDate(value);
  if (!date) return '';

  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';

  return date.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });
};

export const formatMessageTimestamp = (value: unknown): string => {
  const date = toChatDate(value);
  return date ? date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
};
