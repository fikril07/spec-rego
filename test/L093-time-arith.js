import assert from 'node:assert/strict';
import test from 'node:test';

import { rego } from '../src/index.js';

const value = (query, options = {}) => JSON.parse(rego({ query, ...options }))[0].bindings.x;

test('add_date normalises month and day overflow like Go', () => {
  assert.equal(
    value('x := sprintf("%v", [time.add_date(1585852421593912000, 3, 9, 12)])'),
    '1705257221593912000',
  );
  assert.deepEqual(
    value('x := time.date(time.add_date(time.parse_rfc3339_ns("2023-01-31T00:00:00Z"), 0, 1, 0))'),
    [2023, 3, 3],
  );
  assert.deepEqual(
    value('x := time.date(time.add_date(time.parse_rfc3339_ns("2024-02-29T00:00:00Z"), 1, 0, 0))'),
    [2025, 3, 1],
  );
  assert.equal(value('x := sprintf("%v", [time.add_date(0, 1.0, 0, 0)])'), '31536000000000000');
});

test('add_date refuses fractional counts and out-of-range results', () => {
  assert.throws(
    () => rego({ query: 'x := time.add_date(0, 1.5, 0, 0)', strict: true }),
    (err) => err.message === 'time.add_date: operand 2 must be integer number '
      + 'but got floating-point number',
  );
  assert.throws(
    () => rego({ query: 'x := time.add_date(0, 2262, 1, 1)', strict: true }),
    (err) => err.message === 'time.add_date: time outside of valid range',
  );
});

test('diff borrows from the earlier month and ignores order', () => {
  assert.deepEqual(value('x := time.diff(0, 0)'), [0, 0, 0, 0, 0, 0]);
  assert.deepEqual(value('x := time.diff(0, 86400000000000)'), [0, 0, 1, 0, 0, 0]);
  assert.deepEqual(
    value('x := time.diff(time.parse_rfc3339_ns("2023-03-01T00:00:00Z"), '
      + 'time.parse_rfc3339_ns("2023-01-31T00:00:00Z"))'),
    [0, 1, 1, 0, 0, 0],
  );
});
