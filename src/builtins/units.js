// L080-units: `units.parse` and `units.parse_bytes`. The string
// has its double quotes removed and may not contain a space; an
// amount (sign, digits, point, optional exponent) is followed by
// a unit. `units.parse` units are milli `m`, the decimal k/K, M,
// G, T, P, E and the binary Ki, Mi, Gi, Ti, Pi, Ei (the unit is
// read with its first byte kept and the rest lowered, so `KI` and
// `kI` both work and `m` stays milli against `M` mega).
// `units.parse_bytes` lowers the whole string and takes k/kb,
// ki/kib and so on, with `m` mega. An amount whose decimal
// exponent is outside -30103..30102 is `exponent too large`
// (a zero amount never is). Errors name themselves twice, as OPA
// wraps them: `units.parse: units.parse: no amount provided`.
//
// A result that is a whole number is exact, however large, except
// a milli result; any other result is the exact decimal product
// rounded half away from zero to ten decimal places and written
// with exactly those ten places. A milli amount is multiplied
// by the double nearest 0.001 exactly, as OPA's does, so large
// milli values carry that factor's tail. `units.parse_bytes`
// truncates toward zero a 64-bit-mantissa product of amount and
// unit, as Go's big.Float does.

import { num } from '../core/number.js';
import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';

const DECIMAL = {
  k: 3, K: 3, M: 6, g: 9, G: 9, t: 12, T: 12, p: 15, P: 15, e: 18, E: 18,
};
const BINARY = {
  ki: 1, Ki: 1, mi: 2, Mi: 2, gi: 3, Gi: 3, ti: 4, Ti: 4, pi: 5, Pi: 5,
  ei: 6, Ei: 6,
};
const BYTES_DECIMAL = {
  k: 3, kb: 3, m: 6, mb: 6, g: 9, gb: 9, t: 12, tb: 12, p: 15, pb: 15, e: 18, eb: 18,
};
const BYTES_BINARY = {
  ki: 1, kib: 1, mi: 2, mib: 2, gi: 3, gib: 3, ti: 4, tib: 4, pi: 5, pib: 5, ei: 6, eib: 6,
};

function utf8Bytes(s) {
  const bytes = [];
  for (const ch of s) {
    let cp = ch.codePointAt(0);
    if (cp >= 0xd800 && cp <= 0xdfff) cp = 0xfffd;
    if (cp < 128) bytes.push(cp);
    else if (cp < 2048) bytes.push(192 | (cp >> 6), 128 | (cp & 63));
    else if (cp < 65536) {
      bytes.push(224 | (cp >> 12), 128 | ((cp >> 6) & 63), 128 | (cp & 63));
    } else {
      bytes.push(
        240 | (cp >> 18), 128 | ((cp >> 12) & 63),
        128 | ((cp >> 6) & 63), 128 | (cp & 63),
      );
    }
  }
  return bytes;
}

// The unit as OPA reads it for units.parse: first byte kept, the
// remaining bytes lowered, invalid bytes becoming U+FFFD.
function normalizeUnit(unit) {
  if (unit === '') return '';
  const bytes = utf8Bytes(unit);
  const head = bytes[0] < 128 ? String.fromCharCode(bytes[0]) : '\ufffd';
  let rest = '';
  let i = 1;
  while (i < bytes.length) {
    const b = bytes[i];
    if (b < 128) {
      rest += String.fromCharCode(b);
      i += 1;
    } else if (b >= 194 && b <= 223 && i + 1 < bytes.length
      && bytes[i + 1] >= 128 && bytes[i + 1] <= 191) {
      rest += String.fromCodePoint((b & 31) * 64 + (bytes[i + 1] & 63));
      i += 2;
    } else if (b >= 224 && b <= 239 && i + 2 < bytes.length
      && bytes[i + 1] >= 128 && bytes[i + 1] <= 191
      && bytes[i + 2] >= 128 && bytes[i + 2] <= 191) {
      rest += String.fromCodePoint(
        (b & 15) * 4096 + (bytes[i + 1] & 63) * 64 + (bytes[i + 2] & 63),
      );
      i += 3;
    } else {
      rest += '\ufffd';
      i += 1;
    }
  }
  return head + rest.toLowerCase();
}

function splitAmount(s) {
  let i = 0;
  while (i < s.length && /[0-9.+\-]/.test(s[i])) i += 1;
  const mantissa = s.slice(0, i);
  let suffix = s.slice(i);
  let exponent = null;
  if (/^[eE][0-9+\-]/.test(suffix)) {
    const m = /^[eE]([+-]?[0-9]+)(.*)$/.exec(suffix);
    if (m === null) return { mantissa, exponent: 'bad', unit: '' };
    exponent = m[1];
    suffix = m[2];
    if (/^[0-9.+\-]/.test(suffix) || /^[eE][0-9+\-]/.test(suffix)) {
      return { mantissa, exponent: 'bad', unit: '' };
    }
  }
  return { mantissa, exponent, unit: suffix };
}

function parseAmount(name, raw, bytes) {
  const fail = (message) => {
    throw builtinError(name, `${name}: ${message}`);
  };
  const noAmount = bytes ? 'no byte amount provided' : 'no amount provided';
  const badAmount = bytes
    ? 'could not parse byte amount to a number'
    : 'could not parse amount to a number';
  let s = raw.replaceAll('"', '');
  if (s.includes(' ')) fail('spaces not allowed in resource strings');
  if (bytes) s = s.toLowerCase();
  const { mantissa, exponent, unit } = splitAmount(s);
  if (mantissa === '' && exponent === null) fail(noAmount);
  const unitName = bytes ? unit : normalizeUnit(unit);
  const factor = bytes
    ? (unitName === '' ? { decimal: 0 }
      : BYTES_DECIMAL[unitName] !== undefined ? { decimal: BYTES_DECIMAL[unitName] }
        : BYTES_BINARY[unitName] !== undefined ? { binary: BYTES_BINARY[unitName] }
          : null)
    : (unitName === '' ? { decimal: 0 }
      : unitName === 'm' ? { milli: true }
        : DECIMAL[unitName] !== undefined ? { decimal: DECIMAL[unitName] }
          : BINARY[unitName] !== undefined ? { binary: BINARY[unitName] }
            : null);
  const digitsOnly = mantissa.replace(/^[+-]/, '').replace('.', '');
  const significant = digitsOnly.replace(/^0+/, '');
  const fracLen = mantissa.includes('.')
    ? mantissa.length - mantissa.indexOf('.') - 1 : 0;
  let exp = 0n;
  if (exponent !== null && exponent !== 'bad') exp = BigInt(exponent);
  if (significant !== '' && exponent !== 'bad') {
    const floorLog = BigInt(significant.length - 1 - fracLen) + exp;
    if (floorLog > 30102n || floorLog < -30103n) fail('exponent too large');
  }
  if (factor === null) {
    fail(bytes
      ? `byte unit ${unitName} not recognized`
      : `unit ${unitName} not recognized`);
  }
  if (exponent === 'bad'
    || !/^[+-]?([0-9]+\.?[0-9]*|\.[0-9]+)$/.test(mantissa)) fail(badAmount);
  return {
    sign: mantissa.startsWith('-') ? -1 : 1,
    significant,
    exp10: exp - BigInt(fracLen),
    factor,
  };
}

// Round a positive rational to a 64-bit mantissa, nearest even,
// as Go's big.Float with prec 64: returns [mantissa, exponent]
// with the value mantissa * 2^exponent.
function round64(numerator, denominator) {
  const bits = (x) => x.toString(2).length;
  let e = bits(numerator) - bits(denominator);
  const below = e >= 0
    ? numerator < denominator << BigInt(e)
    : numerator << BigInt(-e) < denominator;
  if (below) e -= 1;
  const scale = 63 - e;
  const scaledNum = scale >= 0 ? numerator << BigInt(scale) : numerator;
  const scaledDen = scale >= 0 ? denominator : denominator << BigInt(-scale);
  let mantissa = scaledNum / scaledDen;
  const remainder = scaledNum % scaledDen;
  if (remainder * 2n > scaledDen
    || (remainder * 2n === scaledDen && mantissa % 2n === 1n)) {
    mantissa += 1n;
  }
  if (mantissa >= 2n ** 64n) {
    mantissa >>= 1n;
    e += 1;
  }
  return [mantissa, e - 63];
}

// Exact rational written with ten decimal places, rounded half
// away from zero (the sign is applied outside).
function formatFixed10(sign, numerator, denominator) {
  const scaledNum = numerator * 10000000000n;
  let scaled = scaledNum / denominator;
  const remainder = scaledNum % denominator;
  if (remainder * 2n >= denominator) scaled += 1n;
  const digits = scaled.toString().padStart(11, '0');
  const whole = digits.slice(0, -10);
  const frac = digits.slice(-10);
  const text = frac === '0000000000' && whole.length > 21
    ? whole : `${whole}.${frac}`;
  return num(sign < 0 ? `-${text}` : text);
}

function parseValue(parsed) {
  const { sign, significant, exp10, factor } = parsed;
  if (significant === '') return num(0);
  if (factor.milli) {
    // The double nearest 0.001 is 1152921504606847 / 2^60.
    let numerator = BigInt(significant) * 1152921504606847n;
    let denominator = 1n << 60n;
    if (exp10 >= 0n) numerator *= 10n ** exp10;
    else denominator *= 10n ** (-exp10);
    return formatFixed10(sign, numerator, denominator);
  }
  let numerator = BigInt(significant);
  let denominator = 1n;
  if (factor.binary !== undefined) numerator *= 1024n ** BigInt(factor.binary);
  const shift = exp10 + BigInt(factor.decimal ?? 0);
  if (shift >= 0n) numerator *= 10n ** shift;
  else denominator = 10n ** (-shift);
  if (numerator % denominator === 0n) {
    return num(BigInt(sign) * (numerator / denominator));
  }
  return formatFixed10(sign, numerator, denominator);
}

defineBuiltin('units.parse', {
  fn: ([a]) => {
    operandOf('units.parse', 1, a, 'string');
    return parseValue(parseAmount('units.parse', a, false));
  },
});

defineBuiltin('units.parse_bytes', {
  fn: ([a]) => {
    operandOf('units.parse_bytes', 1, a, 'string');
    const parsed = parseAmount('units.parse_bytes', a, true);
    const { sign, significant, exp10, factor } = parsed;
    if (significant === '') return num(0);
    let numerator = BigInt(significant);
    let denominator = 1n;
    if (exp10 >= 0n) numerator *= 10n ** exp10;
    else denominator = 10n ** (-exp10);
    const [amountMantissa, amountExp] = round64(numerator, denominator);
    const factorValue = factor.binary !== undefined
      ? 1024n ** BigInt(factor.binary) : 10n ** BigInt(factor.decimal);
    const [mantissa, productExp] = round64(amountMantissa * factorValue, 1n);
    const binaryExp = amountExp + productExp;
    const integer = binaryExp >= 0
      ? mantissa << BigInt(binaryExp)
      : mantissa >> BigInt(-binaryExp);
    return num(BigInt(sign) * integer);
  },
});
