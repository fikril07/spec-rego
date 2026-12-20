// L090-time-rfc3339: `time.parse_rfc3339_ns` in UTC, and the shared
// `civilOf(ns)` conversion the later time leaves build on. The text is
// read with Go's layout `2006-01-02T15:04:05Z07:00`: fixed-width date
// and minute/second fields, an hour of one or two digits, an optional
// fractional second after a point or a comma (any width, truncated to
// nanoseconds), and a zone that is `Z` or a signed `hh:mm` offset. A
// refusal is a builtin error in Go's ParseError words; a time whose
// nanoseconds do not fit an int64 is `time outside of valid range`.

import { num } from '../core/number.js';
import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';

const DAY_NS = 86400000000000n;
const MIN_NS = -(2n ** 63n);
const MAX_NS = 2n ** 63n - 1n;
const LAYOUT = '2006-01-02T15:04:05Z07:00';

const isLeap = (y) => y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function daysInMonth(year, month) {
  return month === 2 && isLeap(year) ? 29 : MONTH_DAYS[month - 1];
}

// Days from 1970-01-01 to a proleptic Gregorian date (Howard Hinnant's
// algorithm, shifted so the epoch is day 0), as a bigint.
function daysFromCivil(year, month, day) {
  const y = BigInt(month <= 2 ? year - 1 : year);
  const era = (y >= 0n ? y : y - 399n) / 400n;
  const yoe = y - era * 400n;
  const mp = BigInt(month > 2 ? month - 3 : month + 9);
  const doy = (153n * mp + 2n) / 5n + BigInt(day - 1);
  const doe = yoe * 365n + yoe / 4n - yoe / 100n + doy;
  return era * 146097n + doe - 719468n;
}

// The inverse: the Gregorian date of a day count from the epoch. The
// counts a valid int64 nanosecond time reaches are small, so plain
// numbers are exact here.
function civilFromDays(days) {
  const z = days + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor(
    (doe - Math.floor(doe / 1460) + Math.floor(doe / 36524)
      - Math.floor(doe / 146096)) / 365,
  );
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const day = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const month = mp < 10 ? mp + 3 : mp - 9;
  return { year: yoe + era * 400 + (month <= 2 ? 1 : 0), month, day };
}

function floorDiv(a, b) {
  const q = a / b;
  return a % b !== 0n && (a < 0n) !== (b < 0n) ? q - 1n : q;
}

/**
 * The UTC civil time of the nanoseconds `ns` (a bigint):
 * {year, month, day, hour, minute, second, nanos, weekday, yday},
 * with weekday 0 for Sunday and yday 1 for 1 January.
 */
export function civilOf(ns) {
  const days = floorDiv(ns, DAY_NS);
  let rest = ns - days * DAY_NS;
  const { year, month, day } = civilFromDays(Number(days));
  const hour = Number(rest / 3600000000000n);
  rest -= BigInt(hour) * 3600000000000n;
  const minute = Number(rest / 60000000000n);
  rest -= BigInt(minute) * 60000000000n;
  const second = Number(rest / 1000000000n);
  const nanos = Number(rest - BigInt(second) * 1000000000n);
  const weekday = Number(((days % 7n) + 11n) % 7n);
  let yday = day;
  for (let m = 1; m < month; m += 1) yday += daysInMonth(year, m);
  return { year, month, day, hour, minute, second, nanos, weekday, yday };
}

// Go's ParseError quoting: printable ASCII as itself, `"` and `\`
// escaped, every other byte as \xNN.
function quote(text) {
  let out = '"';
  for (const ch of text) {
    const code = ch.codePointAt(0);
    if (ch === '"' || ch === '\\') out += `\\${ch}`;
    else if (code >= 0x20 && code <= 0x7e) out += ch;
    else {
      for (const byte of utf8(ch)) {
        out += `\\x${byte.toString(16).padStart(2, '0')}`;
      }
    }
  }
  return `${out}"`;
}

function utf8(ch) {
  const code = ch.codePointAt(0);
  if (code < 0x80) return [code];
  if (code < 0x800) return [0xc0 | (code >> 6), 0x80 | (code & 0x3f)];
  if (code < 0x10000) {
    return [0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f)];
  }
  return [
    0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f),
    0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f),
  ];
}

class ParseFailure extends Error {}

// The field ranges Go checks once the whole text has been read, in
// Go's order; `range` throws the refusal for the first one broken.
function checkRanges(range, { year, month, day, hour, minute, second }) {
  if (month < 1 || month > 12) range('month');
  if (hour > 23) range('hour');
  if (minute > 59) range('minute');
  if (second > 59) range('second');
  if (day < 1 || day > daysInMonth(year, month)) range('day');
}

function parseRfc3339(value) {
  let rest = value;
  const fail = (chunk) => {
    throw new ParseFailure(
      `parsing time ${quote(value)} as ${quote(LAYOUT)}: `
      + `cannot parse ${quote(rest)} as ${quote(chunk)}`,
    );
  };
  const range = (field) => {
    throw new ParseFailure(`parsing time ${quote(value)}: ${field} out of range`);
  };
  const digits = (width, chunk) => {
    const text = rest.slice(0, width);
    if (text.length < width || !/^[0-9]+$/.test(text)) fail(chunk);
    rest = rest.slice(width);
    return Number(text);
  };
  const literal = (text) => {
    if (!rest.startsWith(text)) fail(text);
    rest = rest.slice(text.length);
  };

  const year = digits(4, '2006');
  literal('-');
  const month = digits(2, '01');
  literal('-');
  const day = digits(2, '02');
  literal('T');
  const hourText = /^[0-9]{1,2}/.exec(rest);
  if (hourText === null) fail('15');
  const hour = Number(hourText[0]);
  rest = rest.slice(hourText[0].length);
  literal(':');
  const minute = digits(2, '04');
  literal(':');
  const second = digits(2, '05');

  let nanos = 0;
  if ((rest[0] === '.' || rest[0] === ',') && /[0-9]/.test(rest[1] ?? '')) {
    const frac = /^[.,]([0-9]+)/.exec(rest)[1];
    nanos = Number(frac.slice(0, 9).padEnd(9, '0'));
    rest = rest.slice(frac.length + 1);
  }

  let offset = 0;
  if (rest.startsWith('Z')) {
    rest = rest.slice(1);
  } else {
    const zone = /^([+-])([0-9]{2}):([0-9]{2})/.exec(rest);
    if (zone === null) fail('Z07:00');
    if (Number(zone[3]) > 60) range('time zone offset minute');
    if (Number(zone[2]) > 24) range('time zone offset hour');
    offset = (Number(zone[2]) * 60 + Number(zone[3])) * 60;
    if (zone[1] === '-') offset = -offset;
    rest = rest.slice(6);
  }
  if (rest !== '') {
    throw new ParseFailure(
      `parsing time ${quote(value)}: extra text: ${quote(rest)}`,
    );
  }

  checkRanges(range, { year, month, day, hour, minute, second });

  const ns = daysFromCivil(year, month, day) * DAY_NS
    + BigInt(hour * 3600 + minute * 60 + second - offset) * 1000000000n
    + BigInt(nanos);
  if (ns < MIN_NS || ns > MAX_NS) {
    throw new ParseFailure('time outside of valid range');
  }
  return ns;
}

defineBuiltin('time.parse_rfc3339_ns', {
  fn: ([value]) => {
    operandOf('time.parse_rfc3339_ns', 1, value, 'string');
    try {
      return num(parseRfc3339(value));
    } catch (err) {
      if (err instanceof ParseFailure) {
        throw builtinError('time.parse_rfc3339_ns', err.message);
      }
      throw err;
    }
  },
});
