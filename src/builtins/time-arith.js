// L093-time-arith: `time.add_date` and `time.diff`, the other half of
// G04-calendar. add_date adds years, months and days to a nanosecond
// time the way Go's AddDate does: the month count is normalised into
// years first, then a day past the end of its month rolls into the
// next month (31 January plus a month is 3 March), and a result
// outside the int64 nanosecond range is refused. diff answers the
// [years, months, days, hours, minutes, seconds] between two times,
// borrowing from the earlier time's month when the days run short;
// the order of the two times does not matter and nanoseconds do not
// take part.

import { num, toBigInt } from '../core/number.js';
import { builtinError, operandError } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { arrayOf, isNumber, typeName } from '../core/value.js';
import { civilOf } from './time-rfc3339.js';
import {
  DAY_NS, MAX_NS, MIN_NS, daysInMonth, epochDays, timeOperand,
} from './time-parts.js';

const MIN_I64 = -(2n ** 63n);
const MAX_I64 = 2n ** 63n - 1n;

// A year/month/day count: an integer within int64, in OPA's words for
// anything else.
function countOperand(pos, value) {
  const name = 'time.add_date';
  if (!isNumber(value)) {
    throw operandError(name, pos, `must be number but got ${typeName(value)}`);
  }
  const count = toBigInt(value);
  if (count === null || count < MIN_I64 || count > MAX_I64) {
    throw operandError(
      name, pos, 'must be integer number but got floating-point number',
    );
  }
  return count;
}

function floorDiv(a, b) {
  const q = a / b;
  return a % b !== 0n && (a < 0n) !== (b < 0n) ? q - 1n : q;
}

function addDate(ns, years, months, days) {
  const civil = civilOf(ns);
  const monthIndex = BigInt(civil.month - 1) + months;
  const year = BigInt(civil.year) + years + floorDiv(monthIndex, 12n);
  const month = Number(monthIndex - floorDiv(monthIndex, 12n) * 12n) + 1;
  const tod = ns - epochDays(civil.year, civil.month, civil.day) * DAY_NS;
  const result = epochDays(year, month, 1) * DAY_NS
    + (BigInt(civil.day - 1) + days) * DAY_NS + tod;
  if (result < MIN_NS || result > MAX_NS) {
    throw builtinError('time.add_date', 'time outside of valid range');
  }
  return num(result);
}

function diff(a, b) {
  const [early, late] = a <= b ? [a, b] : [b, a];
  const from = civilOf(early);
  const to = civilOf(late);
  let years = to.year - from.year;
  let months = to.month - from.month;
  let days = to.day - from.day;
  let hours = to.hour - from.hour;
  let minutes = to.minute - from.minute;
  let seconds = to.second - from.second;
  if (seconds < 0) { seconds += 60; minutes -= 1; }
  if (minutes < 0) { minutes += 60; hours -= 1; }
  if (hours < 0) { hours += 24; days -= 1; }
  if (days < 0) {
    days += daysInMonth(from.year, from.month);
    months -= 1;
  }
  if (months < 0) { months += 12; years -= 1; }
  return arrayOf([years, months, days, hours, minutes, seconds].map(num));
}

defineBuiltin('time.add_date', {
  fn: ([value, years, months, days]) => addDate(
    timeOperand('time.add_date', value),
    countOperand(2, years),
    countOperand(3, months),
    countOperand(4, days),
  ),
});

defineBuiltin('time.diff', {
  fn: ([a, b]) => diff(
    timeOperand('time.diff', a),
    timeOperand('time.diff', b),
  ),
});
