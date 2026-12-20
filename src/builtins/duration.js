// L094-duration: `time.parse_duration_ns`, Go's time.ParseDuration
// extended with OPA's d (24h), w (7d) and y (365d) units. A signed
// sequence of decimal numbers (fraction allowed) each followed by a
// unit; the plain string "0" is zero. The result is exact nanoseconds
// as an int64: overflow, a missing or unknown unit, or any other
// malformed input is a builtin error in Go's words.
//
// OPA's extension is not a plain extra unit table: a string mentioning
// d/w/y must match OPA's segment pattern (units ns/us/µs/ms/s/m/h/d/w/y
// or one lowercase letter) or it is an invalid duration in Go %q
// quoting, and each d/w/y segment is rewritten to float64 hours
// (shortest decimal) before Go parsing, so fractional d/w/y values
// round like that rewrite, not like exact scaling.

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
]);
const HOURS = new Map([['d', 24], ['w', 168], ['y', 8760]]);
const MAX = 9223372036854775807n;
const MIN = -9223372036854775808n;
const EXTENDED = /^[-+]?(?:[0-9.]+(?:ns|us|µs|ms|s|m|h|d|w|y|[a-z]))+$/;
const SEGMENT = /([0-9.]+)(ns|us|µs|ms|s|m|h|d|w|y|[a-z])/g;
const AMOUNT = /^(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)$/;

function utf8Bytes(cp) {
  if (cp < 0x80) return [cp];
  if (cp < 0x800) return [0xc0 | (cp >> 6), 0x80 | (cp & 0x3f)];
  if (cp < 0x10000) return [0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f)];
  return [0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f)];
}

// Go time.ParseDuration's own quoting: UTF-8 bytes below space or at
// least 0x80 become \xNN; quote and backslash are escaped; DEL is raw.
function quoteTime(s) {
  let out = '"';
  for (const ch of s) {
    const cp = ch.codePointAt(0);
    if (cp === 0x22 || cp === 0x5c) out += `\\${ch}`;
    else if (cp >= 0x20 && cp < 0x80) out += ch;
    else if (cp === 0x7f) out += ch;
    else for (const b of utf8Bytes(cp)) out += `\\x${b.toString(16).padStart(2, '0')}`;
  }
  return `${out}"`;
}

// Go %q quoting for OPA's invalid-duration error on the extended path.
function quoteQ(s) {
  const escapes = { '\x07': '\\a', '\b': '\\b', '\f': '\\f', '\n': '\\n', '\r': '\\r', '\t': '\\t', '\x0b': '\\v' };
  let out = '"';
  for (const ch of s) {
    const cp = ch.codePointAt(0);
    if (escapes[ch]) out += escapes[ch];
    else if (ch === '"' || ch === '\\') out += `\\${ch}`;
    else if (cp < 0x20 || cp === 0x7f) out += `\\x${cp.toString(16).padStart(2, '0')}`;
    else if (/[\p{L}\p{M}\p{N}\p{P}\p{S} ]/u.test(ch)) out += ch;
    else if (cp < 0x10000) out += `\\u${cp.toString(16).padStart(4, '0')}`;
    else out += `\\U${cp.toString(16).padStart(8, '0')}`;
  }
  return `${out}"`;
}

// Go strconv.FormatFloat(v, 'f', -1, 64): shortest digits, never an
// exponent. JS String gives the same shortest digits; expand any
// exponent form to plain decimal.
function formatHours(v) {
  if (!Number.isFinite(v)) return '+Inf';
  const text = String(v);
  if (!text.includes('e')) return text;
  const [mantissa, expText] = text.split('e');
  const exp = Number(expText);
  const digits = mantissa.replace('.', '');
  const point = (mantissa.split('.')[0].length) + exp;
  if (point <= 0) return `0.${'0'.repeat(-point)}${digits}`;
  if (point >= digits.length) return digits + '0'.repeat(point - digits.length);
  return `${digits.slice(0, point)}.${digits.slice(point)}`;
}

function parseGo(s, orig, quote = quoteTime) {
  const invalid = () => {
    throw builtinError(NAME, `time: invalid duration ${quote(orig)}`);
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
      throw builtinError(NAME, `time: missing unit in duration ${quote(orig)}`);
    }
    const unit = tail.slice(0, i);
    tail = tail.slice(i);
    const scale = UNITS.get(unit);
    if (scale === undefined) {
      throw builtinError(NAME, `time: unknown unit ${quoteTime(unit)} in duration ${quote(orig)}`);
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

function parseDuration(s) {
  if (!/[dwy]/.test(s)) return parseGo(s, s);
  if (!EXTENDED.test(s)) {
    throw builtinError(NAME, `time: invalid duration ${quoteQ(s)}`);
  }
  let badAmount = false;
  const rewritten = s.replace(SEGMENT, (whole, amount, unit) => {
    if (!HOURS.has(unit)) return whole;
    if (!AMOUNT.test(amount)) badAmount = true;
    return `${formatHours(Number(amount) * HOURS.get(unit))}h`;
  });
  if (badAmount) {
    throw builtinError(NAME, `time: invalid duration ${quoteQ(s)}`);
  }
  return parseGo(rewritten, s, quoteQ);
}

defineBuiltin(NAME, {
  fn: ([value]) => num(parseDuration(operandOf(NAME, 1, value, 'string'))),
});
