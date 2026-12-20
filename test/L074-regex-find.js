import assert from 'node:assert/strict';
import test from 'node:test';

import { rego } from '../src/index.js';

const value = (query, options = {}) => JSON.parse(rego({ query, ...options }))[0].bindings.x;

test('find_n walks leftmost-first matches, empty ones included', () => {
  assert.deepEqual(value('x := regex.find_n("a.", "paranormal", -1)'), ['ar', 'an', 'al']);
  assert.deepEqual(value('x := regex.find_n("a*", "baa", -1)'), ['', 'aa']);
  assert.deepEqual(value('x := regex.find_n("", "ab", -1)'), ['', '', '']);
  assert.deepEqual(value('x := regex.find_n("z", "abc", -1)'), []);
});

test('the count caps, zero is none, any negative is all', () => {
  assert.deepEqual(value('x := regex.find_n("a", "aaa", 2)'), ['a', 'a']);
  assert.deepEqual(value('x := regex.find_n("a", "aaa", 0)'), []);
  assert.deepEqual(value('x := regex.find_n("a", "aaa", -5)'), ['a', 'a', 'a']);
  assert.deepEqual(value('x := regex.find_n("a", "aaa", 1.0)'), ['a']);
});

test('submatches carry every group, an absent one empty', () => {
  assert.deepEqual(
    value('x := regex.find_all_string_submatch_n("(a)(b)?", "a ab", -1)'),
    [['a', 'a', ''], ['ab', 'a', 'b']],
  );
  assert.deepEqual(
    value('x := regex.find_all_string_submatch_n("(?P<n>a)(.)", "abac", 1)'),
    [['ab', 'a', 'b']],
  );
});

test('a bad pattern or count is an error in OPA words', () => {
  assert.throws(
    () => rego({ query: 'x := regex.find_n("[", "a", 0)', strict: true }),
    (err) => err.message === 'regex.find_n: error parsing regexp: missing closing ]: `[`',
  );
  assert.throws(
    () => rego({ query: 'x := regex.find_n("a", "aaa", 1e2)', strict: true }),
    (err) => err.message
      === 'regex.find_n: operand 3 must be integer number but got floating-point number',
  );
  assert.throws(
    () => rego({ query: 'x := regex.find_n("a", input.a, -1)', input: '{"a":10}', strict: true }),
    (err) => err.message === 'regex.find_n: operand 2 must be string but got number',
  );
});
