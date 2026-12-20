// L042-bits: bits.and, bits.or, bits.xor, bits.negate, bits.lsh and
// bits.rsh over arbitrary-precision integers, as OPA computes them with
// Go's math/big. Every operand must be an integer number: a fractional
// number is refused as floating-point, any other type as not an integer
// at all, and a shift count must in addition be unsigned. The checks run
// left to right, so the first bad operand is the one named.

import { decimalOf, isInteger, num } from '../core/number.js';
import { operandError } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { isNumber, typeName } from '../core/value.js';

// The exact bigint of an integer RegoNumber, however many digits it has:
// decimalOf gives sign, significant digits and the power of ten they sit
// at, so the value is those digits padded with the zeros between them
// and the units place.
function bigintOf(n) {
  const d = decimalOf(n);
  if (d.sign === 0) return 0n;
  const zeros = d.exp - BigInt(d.digits.length);
  return BigInt(d.sign) * BigInt(d.digits) * 10n ** zeros;
}

function integerOperand(name, pos, value) {
  if (!isNumber(value)) {
    throw operandError(name, pos, `must be integer but got ${typeName(value)}`);
  }
  if (!isInteger(value)) {
    throw operandError(name, pos, 'must be integer number but got floating-point number');
  }
  return bigintOf(value);
}

function shiftCount(name, value) {
  const count = integerOperand(name, 2, value);
  if (count < 0n) {
    throw operandError(name, 2, 'must be an unsigned integer number but got a negative integer');
  }
  return count;
}

function binary(name, op) {
  return ([a, b]) => num(op(integerOperand(name, 1, a), integerOperand(name, 2, b)));
}

defineBuiltin('bits.and', { fn: binary('bits.and', (a, b) => a & b) });
defineBuiltin('bits.or', { fn: binary('bits.or', (a, b) => a | b) });
defineBuiltin('bits.xor', { fn: binary('bits.xor', (a, b) => a ^ b) });

defineBuiltin('bits.negate', {
  fn: ([a]) => num(~integerOperand('bits.negate', 1, a)),
});

// A right shift past the value's own width settles at 0, or at -1 for a
// negative value, however large the count; a left shift of zero is zero.
// Answering those without materialising the shift keeps an astronomical
// count from allocating an astronomical integer for a small answer.
defineBuiltin('bits.lsh', {
  fn: ([a, b]) => {
    const value = integerOperand('bits.lsh', 1, a);
    const count = shiftCount('bits.lsh', b);
    return num(value === 0n ? 0n : value << count);
  },
});

defineBuiltin('bits.rsh', {
  fn: ([a, b]) => {
    const value = integerOperand('bits.rsh', 1, a);
    const count = shiftCount('bits.rsh', b);
    if (value >= 0n && count > BigInt(value.toString(2).length)) return num(0n);
    if (value < 0n && count > BigInt((-value).toString(2).length)) return num(-1n);
    return num(value >> count);
  },
});
