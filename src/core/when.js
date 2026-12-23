// When something happened, said the way a person would: the date ("22 Oct 2026"), the day it belongs
// to ("Today", "Yesterday", "Thu 22 Oct", with the year once it isn't this one) and how long ago
// ("just now", "12 min ago", "3 h ago", "5 days ago"). Months and days are in English, as the rest of
// STET is, whatever language the computer is in; the time of day follows the computer (12 or 24 hours).

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** The date of t: "22 Oct", or "22 Oct 2026" with its year. */
export function dateText(t, year = true) {
  const d = new Date(t);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${year ? ' ' + d.getFullYear() : ''}`;
}

/** The time of day of t. */
export const timeText = (t, seconds = false) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', ...(seconds ? { second: '2-digit' } : {}) });

const startOfDay = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };

/** Whole calendar days from t to now (0: today, 1: yesterday). */
export function daysAgo(t, now = Date.now()) {
  return Math.round((startOfDay(now) - startOfDay(t)) / 86400000); // (rounded: a day with a clock change is 23 or 25 hours)
}

/** The day t belongs to, for a heading. */
export function dayLabel(t, now = Date.now()) {
  const n = daysAgo(t, now);
  if (n === 0) return 'Today';
  if (n === 1) return 'Yesterday';
  const d = new Date(t);
  return `${DAYS[d.getDay()]} ${dateText(t, d.getFullYear() !== new Date(now).getFullYear())}`;
}

/** How long ago t was, short. */
export function ago(t, now = Date.now()) {
  const s = Math.max(0, (now - t) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const n = Math.max(1, daysAgo(t, now));
  return n === 1 ? '1 day ago' : `${n} days ago`;
}

/** The name a restored backup is offered under: the screenplay's, then when the backup was made
 *  ("Heist 2026-10-25 1430"), so it never takes the place of the one it came from. */
export function restoredName(name, t) {
  const d = new Date(t), p = (n) => String(n).padStart(2, '0');
  return `${name || 'Untitled'} ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}${p(d.getMinutes())}`;
}
