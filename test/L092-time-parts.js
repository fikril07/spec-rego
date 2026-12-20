import assert from 'node:assert/strict';
import test from 'node:test';

import { rego } from '../src/index.js';

const value = (query, options = {}) => JSON.parse(rego({ query, ...options }))[0].bindings.x;

test('date, clock and weekday read a nanosecond time in UTC', () => {
  assert.deepEqual(value('x := time.date(0)'), [1970, 1, 1]);
  assert.deepEqual(value('x := time.date(1582977600000000000)'), [2020, 2, 29]);
  assert.deepEqual(value('x := time.clock(1517832000000000000)'), [12, 0, 0]);
  assert.deepEqual(value('x := time.clock(-1)'), [23, 59, 59]);
  assert.equal(value('x := time.weekday(0)'), 'Thursday');
  assert.equal(value('x := time.weekday(1518350400000000000)'), 'Sunday');
});

test('the [ns, tz] form reads UTC and the empty zone', () => {
  assert.deepEqual(value('x := time.date([1517832000000000000, ""])'), [2018, 2, 5]);
  assert.deepEqual(value('x := time.date([1517832000000000000, "UTC"])'), [2018, 2, 5]);
  assert.throws(
    () => rego({ query: 'x := time.date([0, "Nope/Zone"])', strict: true }),
    (err) => err.message === 'time.date: unknown time zone Nope/Zone',
  );
});

test('a timestamp outside int64 nanoseconds is too big', () => {
  assert.throws(
    () => rego({ query: 'x := time.clock(9223372036854775808)', strict: true }),
    (err) => err.message === 'time.clock: timestamp too big',
  );
});
