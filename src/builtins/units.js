// L080-units: `units.parse` and `units.parse_bytes`. The amount
// and unit are read in units/parse.js; this half turns them into
// a number. A result that is a whole number is exact, however
// large, except a milli result; any other result is the exact
// decimal product rounded half away from zero to ten decimal
// places and written with exactly those ten places. A milli
// amount is multiplied by the double nearest 0.001 exactly, as
// OPA's does, so large milli values carry that factor's tail.
// `units.parse_bytes` truncates toward zero a 64-bit-mantissa
// product of amount and unit, as Go's big.Float does.

import { num } from '../core/number.js';
import { operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { parseAmount } from './units/parse.js';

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
