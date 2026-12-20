// L094-duration: `time.parse_duration_ns`, Go's time.ParseDuration
// extended with OPA's d (24h), w (7d) and y (365d) units. A signed
// sequence of decimal numbers (fraction allowed) each followed by a
// unit; the plain string "0" is zero. The result is exact nanoseconds
// as an int64: overflow, a missing or unknown unit, or any other
// malformed input is a builtin error in Go's words.

import { num } from '../core/number.js';
import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';

const NAME = 'time.parse_duration_ns';
const UNITS = new Map([
  ['ns', 1n],
  ['us', 1000n],
  ['µs', 1000n],
  ['μs', 1000n],
  ['ms', 1000000n],
  ['s', 1000000000n],
  ['m', 60000000000n],
  ['h', 3600000000000n],
  ['d', 86400000000000n],
  ['w', 604800000000000n],
  ['y', 31536000000000000n],
]);
const MAX = 9223372036854775807n;
const MIN = -9223372036854775808n;

function parseDuration(s) {
  const invalid = () => {
    throw builtinError(NAME, `time: invalid duration ${JSON.stringify(s)}`);
  };
  let rest = s;
  let neg = false;
  if (rest.startsWith('-') || rest.startsWith('+')) {
    neg = rest[0] === '-';
    rest = rest.slice(1);
  }
  if (rest === '') invalid();
  if (rest === '0') return 0n;
  let total = 0n;
  const segment = (text) => {
    const m = /^([0-9]*)(?:\.([0-9]*))?/.exec(text);
    const intPart = m[1];
    const fracPart = m[2] ?? '';
    if (intPart === '' && fracPart === '') invalid();
    let tail = text.slice(m[0].length);
    let i = 0;
    while (i < tail.length && !/[0-9.]/.test(tail[i])) i += 1;
    if (i === 0) {
      throw builtinError(NAME, `time: missing unit in duration ${JSON.stringify(s)}`);
    }
    const unit = tail.slice(0, i);
    tail = tail.slice(i);
    const scale = UNITS.get(unit);
    if (scale === undefined) {
      throw builtinError(NAME, `time: unknown unit ${JSON.stringify(unit)} in duration ${JSON.stringify(s)}`);
    }
    let v = BigInt(intPart === '' ? '0' : intPart);
    if (v > (MAX + 1n) / scale) invalid();
    v *= scale;
    if (fracPart !== '') {
      const f = Number(fracPart) / (10 ** fracPart.length);
      v += BigInt(Math.trunc(Number(scale) * f));
    }
    return [v, tail];
  };
  while (rest !== '') {
    const [v, tail] = segment(rest);
    rest = tail;
    total += v;
    if (total > MAX + (neg ? 1n : 0n)) invalid();
  }
  const signed = neg ? -total : total;
  if (signed > MAX || signed < MIN) invalid();
  return signed;
}

defineBuiltin(NAME, {
  fn: ([value]) => num(parseDuration(operandOf(NAME, 1, value, 'string'))),
});
