// Go's time.Format for a UTC civil time (the shape civilOf returns):
// literal text passes through, each chunk renders its field, a fixed
// fraction (.000) always prints its width up to nanoseconds, and a
// trimming fraction (.999) drops trailing zeros and, when nothing is
// left, its separator too. The zone is UTC, so MST prints UTC, an ISO
// chunk prints Z and a numeric chunk prints a zero offset.

import { MONTHS, WEEKDAYS, nextChunk } from './layout.js';

const pad = (n, width) => String(n).padStart(width, '0');
const spacePad = (n, width) => String(n).padStart(width, ' ');

function weekdayIndex(civil) {
  if (typeof civil.weekday === 'number') return civil.weekday;
  const index = WEEKDAYS.indexOf(civil.weekday);
  return index === -1 ? 0 : index;
}

function zoneText(form) {
  if (form === '07') return '+00';
  if (form === '0700') return '+0000';
  if (form === '07:00') return '+00:00';
  if (form === '070000') return '+000000';
  return '+00:00:00';
}

function fractionText(chunk, nanos) {
  const digits = pad(nanos, 9);
  const width = Math.min(chunk.form.width, 9);
  if (chunk.std === 'frac0') return chunk.form.sep + digits.slice(0, width);
  const trimmed = digits.slice(0, width).replace(/0+$/, '');
  return trimmed === '' ? '' : chunk.form.sep + trimmed;
}

export function formatWithLayout(layout, civil) {
  const hour12 = civil.hour % 12 === 0 ? 12 : civil.hour % 12;
  const weekday = weekdayIndex(civil);
  const render = {
    longYear: () => pad(civil.year, 4),
    year: () => pad(civil.year % 100, 2),
    longMonth: () => MONTHS[civil.month - 1],
    month: () => MONTHS[civil.month - 1].slice(0, 3),
    numMonth: () => String(civil.month),
    zeroMonth: () => pad(civil.month, 2),
    longWeekday: () => WEEKDAYS[weekday],
    weekday: () => WEEKDAYS[weekday].slice(0, 3),
    day: () => String(civil.day),
    zeroDay: () => pad(civil.day, 2),
    underDay: () => spacePad(civil.day, 2),
    zeroYearDay: () => pad(civil.yday, 3),
    yearDay: () => spacePad(civil.yday, 3),
    hour: () => pad(civil.hour, 2),
    hour12: () => String(hour12),
    zeroHour12: () => pad(hour12, 2),
    minute: () => String(civil.minute),
    zeroMinute: () => pad(civil.minute, 2),
    second: () => String(civil.second),
    zeroSecond: () => pad(civil.second, 2),
    PM: () => (civil.hour < 12 ? 'AM' : 'PM'),
    pm: () => (civil.hour < 12 ? 'am' : 'pm'),
    tzName: () => 'UTC',
    numTZ: (chunk) => zoneText(chunk.form),
    isoTZ: () => 'Z',
    frac0: (chunk) => fractionText(chunk, Number(civil.nanos)),
    frac9: (chunk) => fractionText(chunk, Number(civil.nanos)),
  };

  let out = '';
  let rest = layout;
  for (;;) {
    const { prefix, chunk, suffix } = nextChunk(rest);
    out += prefix;
    if (chunk === null) return out;
    out += render[chunk.std](chunk);
    rest = suffix;
  }
}
