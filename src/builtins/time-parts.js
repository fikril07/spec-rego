// L092-time-parts: `time.date`, `time.clock` and `time.weekday` over
// a nanosecond time in UTC, given as a number or [ns, tz]. Only UTC
// (or the empty zone) is read here; another zone name is refused as
// unknown, and a timestamp that is not an int64 count of nanoseconds
// is `timestamp too big`. The operand reader and the civil-calendar
// helpers are shared with L093-time-arith, the other half of the
// G04-calendar group.

import { num, toBigInt } from '../core/number.js';
import { builtinError, operandError } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { arrayOf, isNumber, typeName } from '../core/value.js';
import { civilOf } from './time-rfc3339.js';

export const MIN_NS = -(2n ** 63n);
export const MAX_NS = 2n ** 63n - 1n;
export const DAY_NS = 86400000000000n;

const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const WEEKDAYS = [
  'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday',
  'Saturday',
];

export const isLeapYear = (year) => year % 4 === 0
  && (year % 100 !== 0 || year % 400 === 0);

export function daysInMonth(year, month) {
  return month === 2 && isLeapYear(year) ? 29 : MONTH_DAYS[month - 1];
}

/**
 * The nanoseconds of a time operand (a number, or [ns, tz] with any
 * further elements ignored), with OPA's checks in OPA's order: shape
 * and element types, then the zone, then the timestamp's range.
 */
export function timeOperand(name, value) {
  let nsValue = value;
  let tz = '';
  if (Array.isArray(value) && value.length > 0) {
    [nsValue] = value;
    if (!isNumber(nsValue)) {
      throw operandError(name, 1, `must be number but got ${typeName(nsValue)}`);
    }
    if (value.length > 1) {
      tz = value[1];
      if (typeof tz !== 'string') {
        throw operandError(name, 1, `must be string but got ${typeName(tz)}`);
      }
    }
  } else if (!isNumber(value)) {
    throw operandError(
      name, 1,
      'must be either number (ns) or [number (ns), string (tz)] '
      + `but got ${typeName(value)}`,
    );
  }
  if (tz !== '' && tz !== 'UTC' && tz !== 'Local') {
    throw builtinError(name, `unknown time zone ${tz}`);
  }
  const ns = toBigInt(nsValue);
  if (ns === null || ns < MIN_NS || ns > MAX_NS) {
    throw builtinError(name, 'timestamp too big');
  }
  return ns;
}

/** Days from the epoch to a Gregorian date; year may be a bigint. */
export function epochDays(year, month, day) {
  const y = BigInt(year);
  const leapsBefore = (n) => {
    const q = (d) => (n >= 0n ? n / d : (n - d + 1n) / d);
    return q(4n) - q(100n) + q(400n);
  };
  let days = (y - 1970n) * 365n + leapsBefore(y - 1n) - leapsBefore(1969n);
  for (let m = 1; m < month; m += 1) days += BigInt(m === 2 && isLeapYear(Number(y % 400n)) ? 29 : MONTH_DAYS[m - 1]);
  return days + BigInt(day - 1);
}

function parts(name, value, fields) {
  const civil = civilOf(timeOperand(name, value));
  return arrayOf(fields.map((field) => num(civil[field])));
}

defineBuiltin('time.date', {
  fn: ([value]) => parts('time.date', value, ['year', 'month', 'day']),
});

defineBuiltin('time.clock', {
  fn: ([value]) => parts('time.clock', value, ['hour', 'minute', 'second']),
});

defineBuiltin('time.weekday', {
  fn: ([value]) => {
    const { weekday } = civilOf(timeOperand('time.weekday', value));
    return typeof weekday === 'number' ? WEEKDAYS[weekday] : weekday;
  },
});
