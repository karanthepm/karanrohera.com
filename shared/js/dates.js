export function todayInIndia(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const part = (type) => parts.find((p) => p.type === type).value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function addDays(isoDate, days) {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

// True only for a real calendar date written YYYY-MM-DD (rejects 2026-13-01, 2026-02-30).
export function isIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.toISOString().slice(0, 10) === value;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function ordinal(n) {
  if (n % 100 >= 11 && n % 100 <= 13) return `${n}th`;
  return `${n}${{ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th'}`;
}

const parse = (iso) => iso.split('-').map(Number);

export function datesText(first, last) {
  const [fy, fm, fd] = parse(first);
  const [ly, lm, ld] = parse(last);
  if (first === last) return `${ordinal(fd)} ${MONTHS[fm - 1]} ${fy}`;
  if (fy !== ly) return `${ordinal(fd)} ${MONTHS[fm - 1]} ${fy} to ${ordinal(ld)} ${MONTHS[lm - 1]} ${ly}`;
  if (fm !== lm) return `${ordinal(fd)} ${MONTHS[fm - 1]} to ${ordinal(ld)} ${MONTHS[lm - 1]} ${ly}`;
  return `${ordinal(fd)} to ${ordinal(ld)} ${MONTHS[lm - 1]} ${ly}`;
}

const weekday = (iso) => {
  const [y, m, d] = parse(iso);
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
};

export function daysText(first, last) {
  return first === last ? weekday(first) : `${weekday(first)} to ${weekday(last)}`;
}
