// L054-types: is_array, is_boolean, is_null, is_number, is_object, is_set, is_string and
// type_name (DESIGN.md "Leaves"). Expected outcomes are OPA v1.23.0's: every predicate
// answers a boolean for every value and type_name its name, in strict mode too.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const bound = (query, strict = false) =>
  JSON.parse(rego({ query, strict })).map((row) => row.bindings?.x);

const VALUES = [
  ['null', 'null'],
  ['true', 'boolean'],
  ['false', 'boolean'],
  ['0', 'number'],
  ['-42.0', 'number'],
  ['1e100', 'number'],
  ['"hello"', 'string'],
  ['""', 'string'],
  ['[]', 'array'],
  ['[1, "a", null]', 'array'],
  ['{}', 'object'],
  ['{"a": 1}', 'object'],
  ['{1: "a", [2]: "b", {3}: "c"}', 'object'],
  ['set()', 'set'],
  ['{1, 2, 3}', 'set'],
  ['{{1}, [2], {"a": 3}}', 'set'],
];

test('type_name names every type', () => {
  for (const [value, name] of VALUES) {
    assert.deepEqual(bound(`x := type_name(${value})`), [name], value);
    assert.deepEqual(bound(`x := type_name(${value})`, true), [name], value);
  }
});

test('each predicate is true exactly for its own type', () => {
  const predicates = ['array', 'boolean', 'null', 'number', 'object', 'set', 'string'];
  for (const [value, name] of VALUES) {
    for (const pred of predicates) {
      assert.deepEqual(bound(`x := is_${pred}(${value})`), [pred === name], `is_${pred}(${value})`);
      assert.deepEqual(bound(`x := is_${pred}(${value})`, true), [pred === name], `is_${pred}(${value}) strict`);
    }
  }
});

test('set and array are told apart, as are object and set', () => {
  assert.deepEqual(bound('x := is_array({1, 2})'), [false]);
  assert.deepEqual(bound('x := is_set([1, 2])'), [false]);
  assert.deepEqual(bound('x := is_object(set())'), [false]);
  assert.deepEqual(bound('x := is_set({})'), [false]);
});

test('the output-argument form binds the same answer', () => {
  assert.deepEqual(bound('is_number(3, x)'), [true]);
  assert.deepEqual(bound('is_number("a", x)'), [false]);
  assert.deepEqual(bound('type_name({1}, x)'), ['set']);
});

test('a false predicate still binds, so a guard can branch on it', () => {
  assert.deepEqual(bound('x := 1; is_array(x)'), []);
  assert.deepEqual(bound('x := [1]; is_array(x)'), [[1]]);
});
