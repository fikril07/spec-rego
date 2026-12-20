// Go's time.Parse in UTC, for the layouts layout.js tokenises. Fields
// the layout does not mention default to year 0, January, day 1 and
// midnight; a zone abbreviation is read at offset zero, as Go reads an
// abbreviation it does not know in the UTC location. Month, hour,
// minute and second ranges are refused as soon as they are read, in
// Go's ParseError words; the day and day-of-year are judged at the
// end, after any extra text. A fractional second may follow the
// seconds even when the layout has no fraction chunk, unless the
// layout has one somewhere. The answer is nanoseconds as a bigint,
// refused outside the int64 range.

import { MONTHS, WEEKDAYS, hasFraction, nextChunk } from './layout.js';

const MIN_NS = -(2n ** 63n);
const MAX_NS = 2n ** 63n - 1n;
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

const isLeap = (y) => y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
const daysIn = (y, m) => (m === 2 && isLeap(y) ? 29 : MONTH_DAYS[m - 1]);

// Go's ParseError quoting: printable ASCII as itself, `"` and `\\`
// escaped, every other UTF-8 byte as \xNN.
function quote(text) {
  const pieces = [...text].map((ch) => {
    const code = ch.codePointAt(0);
    if (ch === '"' || ch === '\\') return `\\${ch}`;
    if (code >= 0x20 && code <= 0x7e) return ch;
    const shifts = code < 0x80 ? [0]
      : code < 0x800 ? [6, 0]
        : code < 0x10000 ? [12, 6, 0] : [18, 12, 6, 0];
    const heads = [0, 0xc0, 0xe0, 0xf0];
    return shifts.map((shift, i) => {
      const byte = i === 0 && shifts.length > 1
        ? heads[shifts.length - 1] | (code >> shift)
        : i === 0 ? code : 0x80 | ((code >> shift) & 0x3f);
      return `\\x${byte.toString(16).padStart(2, '0')}`;
    }).join('');
  });
  return `"${pieces.join('')}"`;
}

export class LayoutParseError extends Error {}

// Days from the epoch to a Gregorian date, as a bigint (the era
// arithmetic keeps negative years exact).
function epochDays(year, month, day) {
  const shifted = month <= 2 ? year - 1 : year;
  const era = Math.floor(shifted / 400);
  const yoe = shifted - era * 400;
  const mp = month > 2 ? month - 3 : month + 9;
  const doy = Math.floor((153 * mp + 2) / 5) + day - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return BigInt(era) * 146097n + BigInt(doe) - 719468n;
}

export function parseWithLayout(layout, value) {
  const state = {
    year: 0, month: 1, day: 1, hour: 0, minute: 0, second: 0,
    nanos: 0, offset: 0, meridiem: null, yday: null,
    monthSet: false, daySet: false,
  };
  let rest = value;
  const implicitFraction = !hasFraction(layout);

  const cannot = (chunkText, at = rest) => {
    throw new LayoutParseError(
      `parsing time ${quote(value)} as ${quote(layout)}: `
      + `cannot parse ${quote(at)} as ${quote(chunkText)}`,
    );
  };
  const outOfRange = (field) => {
    throw new LayoutParseError(`parsing time ${quote(value)}: ${field} out of range`);
  };
  const check = (field, n, lo, hi) => {
    if (n < lo || n > hi) outOfRange(field);
    return n;
  };

  // A literal prefix: a run of spaces in the layout matches one or
  // more spaces in the value, every other character matches itself.
  const literal = (prefix) => {
    let i = 0;
    while (i < prefix.length) {
      if (prefix[i] === ' ') {
        if (rest !== '' && !rest.startsWith(' ')) cannot(prefix);
        while (prefix[i] === ' ') i += 1;
        while (rest.startsWith(' ')) rest = rest.slice(1);
      } else {
        if (rest[0] !== prefix[i]) cannot(prefix);
        rest = rest.slice(1);
        i += 1;
      }
    }
  };

  const number = (chunk, width) => {
    const pattern = width === null ? /^[0-9]{1,2}/ : new RegExp(`^[0-9]{${width}}`);
    const found = pattern.exec(rest);
    if (found === null) cannot(chunk.text);
    rest = rest.slice(found[0].length);
    return Number(found[0]);
  };

  const name = (chunk, names, shorten) => {
    const lower = rest.toLowerCase();
    for (let i = 0; i < names.length; i += 1) {
      const wanted = shorten ? names[i].slice(0, 3) : names[i];
      if (lower.startsWith(wanted.toLowerCase())) {
        rest = rest.slice(wanted.length);
        return i;
      }
    }
    return cannot(chunk.text);
  };

  const fraction = (digits) => {
    state.nanos = Number(digits.slice(0, 9).padEnd(9, '0'));
  };

  const zoneOffset = (chunk) => {
    if (chunk.std === 'isoTZ' && rest.startsWith('Z')) {
      rest = rest.slice(1);
      state.offset = 0;
      return;
    }
    const shapes = {
      '07': /^.([0-9]{2})/,
      '0700': /^.([0-9]{2})([0-9]{2})/,
      '07:00': /^.([0-9]{2}):([0-9]{2})/,
      '070000': /^.([0-9]{2})([0-9]{2})([0-9]{2})/,
      '07:00:00': /^.([0-9]{2}):([0-9]{2}):([0-9]{2})/,
    };
    const found = shapes[chunk.form].exec(rest);
    if (found === null) cannot(chunk.text);
    const parts = found.slice(1).map(Number);
    if ((parts[2] ?? 0) > 60) outOfRange('time zone offset second');
    if ((parts[1] ?? 0) > 60) outOfRange('time zone offset minute');
    if (parts[0] > 24) outOfRange('time zone offset hour');
    if (rest[0] !== '+' && rest[0] !== '-') cannot(chunk.text);
    const seconds = (parts[0] * 60 + (parts[1] ?? 0)) * 60 + (parts[2] ?? 0);
    state.offset = rest[0] === '-' ? -seconds : seconds;
    rest = rest.slice(found[0].length);
  };

  const readers = {
    longYear: (chunk) => { state.year = number(chunk, 4); },
    year: (chunk) => {
      const yy = number(chunk, 2);
      state.year = yy >= 69 ? 1900 + yy : 2000 + yy;
    },
    longMonth: (chunk) => {
      state.month = name(chunk, MONTHS, false) + 1;
      state.monthSet = true;
    },
    month: (chunk) => {
      state.month = name(chunk, MONTHS, true) + 1;
      state.monthSet = true;
    },
    numMonth: (chunk) => {
      state.month = check('month', number(chunk, null), 1, 12);
      state.monthSet = true;
    },
    zeroMonth: (chunk) => {
      state.month = check('month', number(chunk, 2), 1, 12);
      state.monthSet = true;
    },
    longWeekday: (chunk) => { name(chunk, WEEKDAYS, false); },
    weekday: (chunk) => { name(chunk, WEEKDAYS, true); },
    day: (chunk) => { state.day = number(chunk, null); state.daySet = true; },
    zeroDay: (chunk) => { state.day = number(chunk, 2); state.daySet = true; },
    underDay: (chunk) => {
      if (rest.startsWith(' ')) rest = rest.slice(1);
      state.day = number(chunk, null);
      state.daySet = true;
    },
    zeroYearDay: (chunk) => { state.yday = number(chunk, 3); },
    yearDay: (chunk) => {
      const at = rest;
      while (rest.startsWith(' ')) rest = rest.slice(1);
      const found = /^[0-9]{1,3}/.exec(rest);
      if (found === null) cannot(chunk.text, at);
      state.yday = Number(found[0]);
      rest = rest.slice(found[0].length);
    },
    hour: (chunk) => { state.hour = check('hour', number(chunk, null), 0, 23); },
    hour12: (chunk) => { state.hour = check('hour', number(chunk, null), 0, 12); },
    zeroHour12: (chunk) => { state.hour = check('hour', number(chunk, 2), 0, 12); },
    minute: (chunk) => { state.minute = check('minute', number(chunk, null), 0, 59); },
    zeroMinute: (chunk) => { state.minute = check('minute', number(chunk, 2), 0, 59); },
    second: (chunk) => { readSecond(chunk, null); },
    zeroSecond: (chunk) => { readSecond(chunk, 2); },
    PM: (chunk) => { readMeridiem(chunk, 'AM', 'PM'); },
    pm: (chunk) => { readMeridiem(chunk, 'am', 'pm'); },
    tzName: (chunk) => {
      const numeric = /^[+-]([0-9]+)/.exec(rest);
      if (numeric !== null && Number(numeric[1]) <= 23) {
        rest = rest.slice(numeric[0].length);
      } else if (/^[A-Z]{3}(?![A-Z])/.test(rest)) {
        rest = rest.slice(3);
      } else cannot(chunk.text);
      state.offset = 0;
    },
    numTZ: zoneOffset,
    isoTZ: zoneOffset,
    frac0: (chunk) => {
      const pattern = new RegExp(`^[.,]([0-9]{${chunk.form.width}})`);
      const found = pattern.exec(rest);
      if (found === null) cannot(chunk.text);
      fraction(found[1]);
      rest = rest.slice(found[0].length);
    },
    frac9: (chunk) => {
      const found = /^[.,]([0-9]+)/.exec(rest);
      if (found !== null) {
        fraction(found[1]);
        rest = rest.slice(found[0].length);
      }
    },
  };

  function readSecond(chunk, width) {
    state.second = check('second', number(chunk, width), 0, 59);
    if (implicitFraction) {
      const found = /^[.,]([0-9]+)/.exec(rest);
      if (found !== null) {
        fraction(found[1]);
        rest = rest.slice(found[0].length);
      }
    }
  }

  function readMeridiem(chunk, am, pm) {
    if (rest.startsWith(pm)) state.meridiem = 'pm';
    else if (rest.startsWith(am)) state.meridiem = 'am';
    else cannot(chunk.text);
    rest = rest.slice(2);
  }

  let layoutRest = layout;
  for (;;) {
    const { prefix, chunk, suffix } = nextChunk(layoutRest);
    literal(prefix);
    if (chunk === null) break;
    readers[chunk.std](chunk);
    layoutRest = suffix;
  }

  if (rest !== '') {
    throw new LayoutParseError(`parsing time ${quote(value)}: extra text: ${quote(rest)}`);
  }

  if (state.meridiem === 'pm' && state.hour < 12) state.hour += 12;
  if (state.meridiem === 'am' && state.hour === 12) state.hour = 0;

  if (state.yday !== null) settleYearDay(state, value);
  if (state.day < 1 || state.day > daysIn(state.year, state.month)) {
    outOfRange('day');
  }

  const seconds = epochDays(state.year, state.month, state.day) * 86400n
    + BigInt(state.hour * 3600 + state.minute * 60 + state.second - state.offset);
  const ns = seconds * 1000000000n + BigInt(state.nanos);
  if (ns < MIN_NS || ns > MAX_NS) {
    throw new LayoutParseError('time outside of valid range');
  }
  return ns;
}

// A day-of-year fixes the month and day; a month or day the layout
// also gave must agree with it, in Go's words.
function settleYearDay(state, value) {
  const fail = (message) => {
    throw new LayoutParseError(`parsing time ${quote(value)}: ${message}`);
  };
  const yearDays = isLeap(state.year) ? 366 : 365;
  if (state.yday < 1 || state.yday > yearDays) fail('day-of-year out of range');
  let month = 1;
  let day = state.yday;
  while (day > daysIn(state.year, month)) {
    day -= daysIn(state.year, month);
    month += 1;
  }
  if (state.monthSet && state.month !== month) fail('day-of-year does not match month');
  if (state.daySet && state.day !== day) fail('day-of-year does not match day');
  state.month = month;
  state.day = day;
}
