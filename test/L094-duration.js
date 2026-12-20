import assert from 'node:assert/strict';
import test from 'node:test';

import { rego } from '../src/index.js';

const value = (query) => JSON.parse(rego({ query }))[0]?.bindings.x;

test('units and compounds parse to nanoseconds', () => {
  assert.equal(value('x := time.parse_duration_ns("1h30m")'), 5400000000000);
  assert.equal(value('x := time.parse_duration_ns("1.5d")'), 129600000000000);
  assert.equal(value('x := time.parse_duration_ns("2w3d")'), 1468800000000000);
  assert.equal(value('x := time.parse_duration_ns("-1h")'), -3600000000000);
  assert.equal(value('x := time.parse_duration_ns("0")'), 0);
});

test('overflow and malformed input are undefined', () => {
  assert.equal(value('x := time.parse_duration_ns("9223372036854775808ns")'), undefined);
  assert.equal(value('x := time.parse_duration_ns("1")'), undefined);
  assert.equal(value('x := time.parse_duration_ns("1x")'), undefined);
});
