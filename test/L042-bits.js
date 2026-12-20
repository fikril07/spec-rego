import assert from 'node:assert/strict';
import test from 'node:test';

import { rego } from '../src/index.js';

const value = (query, options = {}) => JSON.parse(rego({ query, ...options }))[0].bindings.x;

test('and, or, xor and negate over plain integers', () => {
  assert.equal(value('x := bits.and(7, 9)'), 1);
  assert.equal(value('x := bits.or(7, 9)'), 15);
  assert.equal(value('x := bits.xor(42, 3)'), 41);
  assert.equal(value('x := bits.negate(42)'), -43);
  assert.equal(value('x := bits.negate(-1)'), 0);
});

test('integer spellings are integers: 7.0 and 1e3', () => {
  assert.equal(value('x := bits.and(7.0, 9)'), 1);
  assert.equal(value('x := bits.or(1e3, 7)'), 1007);
});

test('shifts do not overflow at int32 or int64 width', () => {
  assert.equal(value('x := bits.lsh(2147483647, 1)'), 4294967294);
  assert.ok(rego({ query: 'x := bits.lsh(9223372036854775807, 1)' })
    .includes('"x":18446744073709551614'));
  assert.equal(value('x := bits.rsh(-8, 2)'), -2);
  assert.equal(value('x := bits.rsh(-1, 100)'), -1);
  assert.equal(value('x := bits.rsh(5, 100)'), 0);
});

test('a fractional operand is a floating-point error, naming its place', () => {
  assert.throws(
    () => rego({ query: 'x := bits.and(7, 1.5)', strict: true }),
    (err) => err.code === 'eval_type_error'
      && err.message === 'bits.and: operand 2 must be integer number but got floating-point number',
  );
});

test('a non-number operand is not an integer at all', () => {
  assert.throws(
    () => rego({ query: 'x := bits.negate(input.a)', input: '{"a":null}', strict: true }),
    (err) => err.message === 'bits.negate: operand 1 must be integer but got null',
  );
});

test('a negative shift count is refused as unsigned', () => {
  assert.throws(
    () => rego({ query: 'x := bits.lsh(1, -1)', strict: true }),
    (err) => err.message
      === 'bits.lsh: operand 2 must be an unsigned integer number but got a negative integer',
  );
});
