import assert from 'node:assert/strict';
import test from 'node:test';

import { rego } from '../src/index.js';

const value = (query, options = {}) => JSON.parse(rego({ query, ...options }))[0].bindings.x;

test('strings, arrays, sets and objects give key pairs', () => {
  assert.deepEqual(
    value('x := net.cidr_contains_matches("1.1.1.0/24", "1.1.1.1")'),
    [['1.1.1.0/24', '1.1.1.1']],
  );
  assert.deepEqual(
    value('x := net.cidr_contains_matches(["1.1.2.0/24", "1.1.1.0/24"], ["1.1.1.1", "1.1.2.1"])'),
    [[0, 1], [1, 0]],
  );
  assert.deepEqual(
    value('x := net.cidr_contains_matches({"k1": "1.1.1.1/24"}, "1.1.1.128")'),
    [['k1', '1.1.1.128']],
  );
});

test('tuple elements carry their string first', () => {
  assert.deepEqual(
    value('x := net.cidr_contains_matches([["1.1.1.0/24", 1]], [["1.1.1.1", 2]])'),
    [[0, 0]],
  );
  assert.throws(
    () => rego({
      query: 'x := net.cidr_contains_matches(["1.1.1.0/24"], [[]])',
      strict: true,
    }),
    (err) => err.message
      === 'net.cidr_contains_matches: operand 2: element must be string or non-empty array',
  );
});

test('an empty first operand answers without reading the second', () => {
  assert.deepEqual(value('x := net.cidr_contains_matches([], ["bad"])'), []);
  assert.deepEqual(value('x := net.cidr_contains_matches(["bad"], [])'), []);
});

test('a non-string element head is refused as operand 1 on either side', () => {
  assert.throws(
    () => rego({
      query: 'x := net.cidr_contains_matches(["10.0.0.0/8"], [[null]])',
      strict: true,
    }),
    (err) => err.message
      === 'net.cidr_contains_matches: operand 1 must be string but got null',
  );
});
