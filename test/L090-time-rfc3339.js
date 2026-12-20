import assert from 'node:assert/strict';
import test from 'node:test';

import { rego } from '../src/index.js';

const value = (query, options = {}) => JSON.parse(rego({ query, ...options }))[0].bindings.x;

test('parse_rfc3339_ns reads offsets and fractions', () => {
  assert.equal(value('x := time.parse_rfc3339_ns("1970-01-01T00:00:00Z")'), 0);
  assert.equal(
    value('x := sprintf("%v", [time.parse_rfc3339_ns("2017-06-02T19:00:00-07:00")])'),
    '1496455200000000000',
  );
  assert.equal(
    value('x := sprintf("%v", [time.parse_rfc3339_ns("2024-01-01T00:00:00,5Z")])'),
    '1704067200500000000',
  );
});

test('the int64 nanosecond bounds are inclusive', () => {
  assert.equal(
    value('x := sprintf("%v", [time.parse_rfc3339_ns("1677-09-21T00:12:43.145224192Z")])'),
    '-9223372036854775808',
  );
  assert.equal(
    value('x := sprintf("%v", [time.parse_rfc3339_ns("2262-04-11T23:47:16.854775807Z")])'),
    '9223372036854775807',
  );
  assert.throws(
    () => rego({
      query: 'x := time.parse_rfc3339_ns("2262-04-11T23:47:16.854775808Z")',
      strict: true,
    }),
    (err) => err.message === 'time.parse_rfc3339_ns: time outside of valid range',
  );
});

test('a refused text is a builtin error in Go words', () => {
  assert.throws(
    () => rego({ query: 'x := time.parse_rfc3339_ns("2017-02-29T00:00:00Z")', strict: true }),
    (err) => err.message
      === 'time.parse_rfc3339_ns: parsing time "2017-02-29T00:00:00Z": day out of range',
  );
  assert.throws(
    () => rego({ query: 'x := time.parse_rfc3339_ns("garbage")', strict: true }),
    (err) => err.message === 'time.parse_rfc3339_ns: parsing time "garbage" '
      + 'as "2006-01-02T15:04:05Z07:00": cannot parse "garbage" as "2006"',
  );
});
