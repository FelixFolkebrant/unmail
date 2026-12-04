import type { Case, Mail } from '../../shared/types';

const dateFormat = (value: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Stockholm', ...options }).format(new Date(value));
export const time = (value: string) => dateFormat(value, { hour: '2-digit', minute: '2-digit' });
export const shortDate = (value: string) => dateFormat(value, { day: 'numeric', month: 'short' });
export const dayKey = (value: string | number) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Stockholm',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(value));
export function conversationDay(value: string) {
  const day = dayKey(value);
  const today = dayKey(Date.now());
  if (day === today) return 'Today';
  return dateFormat(value, {
    day: 'numeric',
    month: 'long',
    year: day.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric',
  });
}
export const senderName = (message: Pick<Mail, 'from' | 'fromEmail'>) =>
  message.from.trim().replace(/^"|"$/g, '') || message.fromEmail;
export function relative(value: string) {
  if (dayKey(value) === dayKey(Date.now())) return time(value);
  if (dayKey(value) === dayKey(Date.now() - 86400000)) return 'Yesterday';
  if (Date.now() - new Date(value).getTime() < 7 * 86400000) return dateFormat(value, { weekday: 'short' });
  return shortDate(value);
}
export function fullTime(value: string) {
  return `${dayKey(value) === dayKey(Date.now()) ? 'Today' : shortDate(value)} · ${time(value)}`;
}
export function due(value?: string) {
  if (!value) return 'No deadline found';
  if (dayKey(value) === dayKey(Date.now())) return `Today · ${time(value)}`;
  if (dayKey(value) === dayKey(Date.now() + 86400000)) return 'Tomorrow';
  return dateFormat(value, { weekday: 'short', day: 'numeric', month: 'short' });
}
export const overdue = (value?: string) => Boolean(value && new Date(value).getTime() < Date.now());
export const needsAttention = (item: Case) =>
  Boolean(item.dueAt && (overdue(item.dueAt) || dayKey(item.dueAt) === dayKey(Date.now())));
export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();
export const todayLabel = () =>
  dateFormat(new Date().toISOString(), { weekday: 'long', day: 'numeric', month: 'short' });
export type Sort = 'priority' | 'latest' | 'oldest' | 'name';
export function sortCases(items: Case[], sort: Sort) {
  const deadline = (item: Case) => {
    const value = item.dueAt || item.tracking?.deadline;
    return value ? new Date(value).getTime() : Number.MAX_SAFE_INTEGER;
  };
  return [...items].sort((a, b) => {
    const latest = new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    if (sort === 'name') return a.title.localeCompare(b.title);
    if (sort === 'latest') return latest;
    if (sort === 'oldest') return -latest;
    if (a.category === 'tracking' && b.category === 'tracking') {
      const aPickup = a.tracking?.stage.toLowerCase() === 'ready for pickup';
      const bPickup = b.tracking?.stage.toLowerCase() === 'ready for pickup';
      return (
        Number(bPickup) - Number(aPickup) || (aPickup && bPickup ? deadline(a) - deadline(b) : 0) || latest
      );
    }
    return deadline(a) - deadline(b) || latest;
  });
}
