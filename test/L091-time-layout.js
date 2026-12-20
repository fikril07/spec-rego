import assert from 'node:assert/strict';
import test from 'node:test';

import { rego } from '../src/index.js';

const value = (query, options = {}) => JSON.parse(rego({ query, ...options }))[0].bindings.x;

test('parse_ns reads Go reference layouts and named layouts', () => {
  assert.equal(
    value('x := sprintf("%v", [time.parse_ns("2006-01-02T15:04:05Z07:00", "2017-06-02T19:00:00-07:00")])'),
    '1496455200000000000',
  );
  assert.equal(
    value('x := sprintf("%v", [time.parse_ns("RFC822Z", "02 Jun 17 19:00 -0700")])'),
    '1496455200000000000',
  );
  assert.equal(
    value('x := sprintf("%v", [time.parse_ns("01/02 03:04:05PM \'06 -0700", "06/02 07:00:00PM \'17 -0700")])'),
    '1496455200000000000',
  );
});

test('a fixed-width fraction rejects other widths, a trimming one does not', () => {
  assert.equal(
    value('x := sprintf("%v", [time.parse_ns("2006-01-02T15:04:05.000Z07:00", "2024-01-01T00:00:00.123Z")])'),
    '1704067200123000000',
  );
  assert.deepEqual(
    JSON.parse(rego({
      query: 'x := time.parse_ns("2006-01-02T15:04:05.000Z07:00", "2024-01-01T00:00:00.1Z")',
    })),
    [],
  );
  assert.equal(
    value('x := sprintf("%v", [time.parse_ns("2006-01-02T15:04:05.999Z07:00", "2024-01-01T00:00:00Z")])'),
    '1704067200000000000',
  );
});

test('format defaults to RFC3339Nano and reads a layout element', () => {
  assert.equal(value('x := time.format(0)'), '1970-01-01T00:00:00Z');
  assert.equal(
    value('x := time.format([1517832000123456789, "UTC", "Mon Jan _2 15:04:05 2006"])'),
    'Mon Feb  5 12:00:00 2018',
  );
  assert.equal(
    value('x := time.format([1517832000123456789, "UTC", "RFC1123"])'),
    'Mon, 05 Feb 2018 12:00:00 UTC',
  );
  assert.equal(value('x := time.format([0, "", "2006 002"])'), '1970 001');
});

test('refusals are builtin errors in Go and OPA words', () => {
  assert.throws(
    () => rego({ query: 'x := time.parse_ns("2006-01-02", "2018-13-05")', strict: true }),
    (err) => err.message
      === 'time.parse_ns: parsing time "2018-13-05": month out of range',
  );
  assert.throws(
    () => rego({ query: 'x := time.format(9223372036854775808)', strict: true }),
    (err) => err.message === 'time.format: timestamp too big',
  );
});
