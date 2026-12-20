import assert from 'node:assert/strict';
import test from 'node:test';

import { rego } from '../src/index.js';

const value = (query, options = {}) => JSON.parse(rego({ query, ...options }))[0].bindings.x;

test('split cuts at every match', () => {
  assert.deepEqual(value('x := regex.split("a", "banana")'), ['b', 'n', 'n', '']);
  assert.deepEqual(value('x := regex.split("z+", "pizza")'), ['pi', 'a']);
  assert.deepEqual(value('x := regex.split("z", "abc")'), ['abc']);
  assert.deepEqual(value('x := regex.split("(a)", "banana")'), ['b', 'n', 'n', '']);
});

test('empty matches cut the way Go cuts', () => {
  assert.deepEqual(value('x := regex.split("", "ab")'), ['a', 'b']);
  assert.deepEqual(value('x := regex.split("", "")'), []);
  assert.deepEqual(value('x := regex.split("^", "ab")'), ['ab']);
  assert.deepEqual(value('x := regex.split("$", "ab")'), ['ab']);
  assert.deepEqual(value('x := regex.split("a*", "baa")'), ['b', '']);
  assert.deepEqual(value('x := regex.split("z", "")'), ['']);
});

test('a bad pattern is a builtin error in Go words', () => {
  assert.throws(
    () => rego({ query: 'x := regex.split("[", "abc")', strict: true }),
    (err) => err.message === 'regex.split: error parsing regexp: missing closing ]: `[`',
  );
  assert.throws(
    () => rego({ query: 'x := regex.split("a", input.a)', input: '{"a":10}', strict: true }),
    (err) => err.message === 'regex.split: operand 2 must be string but got number',
  );
});
