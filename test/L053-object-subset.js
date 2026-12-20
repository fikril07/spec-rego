// L053-object-subset: object.subset through the public API. Each query binds
// x to the builtin's answer; the canonical result text is parsed back and
// the binding compared as JSON.

import assert from 'node:assert/strict';
import test from 'node:test';
import { rego } from '../src/index.js';

function answer(query, extra = {}) {
  const rows = JSON.parse(rego({ modules: [], query, ...extra }));
  return rows.length === 0 ? undefined : rows[0].bindings.x;
}

test('an object is contained entry by entry, recursively', () => {
  assert.equal(answer('x := object.subset({"a": 5, "b": 7}, {"a": 5})'), true);
  assert.equal(answer('x := object.subset({"a": 5}, {"a": 5, "b": 7})'), false);
  assert.equal(answer('x := object.subset({"a": 5, "b": 7}, {"b": 10})'), false);
  assert.equal(
    answer('x := object.subset({"n": {"x": 10, "y": 15, "z": 20}}, {"n": {"x": 10, "y": 15}})'),
    true,
  );
  assert.equal(
    answer('x := object.subset({"n": {"s": {1, 2, 3, 4}, "r": [6, 7, 8, 9]}}, {"n": {"s": {4, 1}, "r": [6, 7]}})'),
    true,
  );
  assert.equal(answer('x := object.subset({"a": 1}, {})'), true);
  assert.equal(answer('x := object.subset({}, {"a": null})'), false);
  assert.equal(answer('x := object.subset({1: "a"}, {1.0: "a"})'), true);
});

test('an array is contained as one contiguous run of equal elements', () => {
  assert.equal(answer('x := object.subset([1, 2, 3, 4, 5, 6], [3, 4, 5])'), true);
  assert.equal(answer('x := object.subset([1, 2, 3, 4, 5, 6], [4, 5, 6, 8])'), false);
  assert.equal(answer('x := object.subset([1, 2, 1], [1, 1])'), false);
  assert.equal(answer('x := object.subset([1, 1, 2], [1, 1])'), true);
  assert.equal(answer('x := object.subset([1, 2], [])'), true);
  assert.equal(answer('x := object.subset([], [])'), true);
  // Elements match exactly: a smaller object inside an array matches nothing.
  assert.equal(answer('x := object.subset([{"a": 1, "b": 2}], [{"a": 1}])'), false);
  assert.equal(answer('x := object.subset([[1, 2, 3]], [[2, 3]])'), false);
});

test('a set is contained element by element, in a set or in an array', () => {
  assert.equal(answer('x := object.subset({1, 2, 3}, {3, 2})'), true);
  assert.equal(answer('x := object.subset({3, 2}, {1, 2, 3})'), false);
  assert.equal(answer('x := object.subset([1, 2, 3, 4], {4, 2})'), true);
  assert.equal(answer('x := object.subset([1, 2, 3, 4], {9, 8})'), false);
  assert.equal(answer('x := object.subset([1], set())'), true);
  assert.equal(answer('x := object.subset([], set())'), false);
  // OPA counts array elements belonging to the set, repeats included, and
  // answers true once the count reaches the set's size.
  assert.equal(answer('x := object.subset([1, 1], {1, 2})'), true);
  assert.equal(answer('x := object.subset([1, 1], {1, 3})'), true);
  assert.equal(answer('x := object.subset([1, 5, 1], {1, 2})'), true);
  assert.equal(answer('x := object.subset([1, 2], {1, 3})'), false);
  assert.equal(answer('x := object.subset([1, 2, 5], {1, 2, 3})'), false);
  // A nested set matches only the identical set, never a smaller one.
  assert.equal(answer('x := object.subset({1, {"a", "b", "c"}}, {{"a", "b"}})'), false);
  assert.equal(answer('x := object.subset({1, {"a", "b", "c"}}, {{"c", "b", "a"}})'), true);
});

test('mismatched shapes nested under a key are false, not an error', () => {
  assert.equal(answer('x := object.subset({"a": [1, 2, 3]}, {"a": {2, 3}})'), false);
  assert.equal(answer('x := object.subset({"a": {1, 2, 3}}, {"a": [2, 3]})'), false);
  assert.equal(answer('x := object.subset({"a": [1]}, {"a": set()})'), false);
  assert.equal(answer('x := object.subset({"a": 1}, {"a": {}})'), false);
  assert.equal(answer('x := object.subset({"a": {"x": 1}}, {"a": 1})'), false);
  assert.equal(answer('x := object.subset({"a": {"x": 1}}, {"a": {}})'), true);
});

test('equality is by value, number spelling included', () => {
  assert.equal(answer('x := object.subset({"a": 1e2}, {"a": 100.0})'), true);
  assert.equal(answer('x := object.subset([1.0, 2], [1])'), true);
  assert.equal(answer('x := object.subset({1, 2}, {1.0})'), true);
  assert.equal(answer('x := object.subset({"a": "1"}, {"a": 1})'), false);
  assert.equal(answer('x := object.subset([false], [0])'), false);
});

test('other top-level pairings are undefined, or OPA errors when strict', () => {
  assert.equal(answer('x := object.subset({1, 2}, [1])'), undefined);
  assert.equal(answer('x := object.subset({"a": 1}, {1})'), undefined);
  assert.equal(answer('x := object.subset(input.a, input.b)', { input: '{"a": 1, "b": 1}' }), undefined);
  assert.throws(
    () => rego({ modules: [], query: 'x := object.subset({}, set())', strict: true }),
    (err) => err.code === 'eval_type_error'
      && err.message === 'object.subset: both arguments object.subset must be of the same type or array and set',
  );
  assert.throws(
    () => rego({
      modules: [],
      query: 'x := object.subset(input.a, input.b)',
      input: '{"a": "s", "b": [1]}',
      strict: true,
    }),
    (err) => err.code === 'eval_type_error',
  );
});
