import assert from 'node:assert/strict';
import test from 'node:test';

import { rego } from '../src/index.js';

const value = (query, options = {}) => JSON.parse(rego({ query, ...options }))[0].bindings.x;

test('regex.match is unanchored and leftmost-first', () => {
  assert.equal(value('x := regex.match("b+", "abbba")'), true);
  assert.equal(value('x := regex.match("^b+", "abbba")'), false);
  assert.equal(value('x := regex.match("a|ab", "ab")'), true);
  assert.equal(value('x := regex.match("(a+)+$", "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaab")'), false);
  assert.equal(value('x := regex.match("^[a-z]+\\\\[[0-9]+\\\\]$", "foo[1]")'), true);
});

test('flags, classes and Unicode groups follow Go', () => {
  assert.equal(value('x := regex.match("(?i)^k$", "K")'), true);
  assert.equal(value('x := regex.match("(?m)^b", "a\\nb")'), true);
  assert.equal(value('x := regex.match("^.$", "\\n")'), false);
  assert.equal(value('x := regex.match("(?s)^.$", "\\n")'), true);
  assert.equal(value('x := regex.match("^[[:alpha:]\\\\p{Greek}]+$", "abαβ")'), true);
  assert.equal(value('x := regex.match("^\\\\d+$", "١٢٣")'), false);
  assert.equal(value('x := regex.match("^\\\\Qa+b\\\\E$", "a+b")'), true);
});

test('regex.is_valid answers false, never an error', () => {
  assert.equal(value('x := regex.is_valid(".+")'), true);
  assert.equal(value('x := regex.is_valid("++")'), false);
  assert.equal(value('x := regex.is_valid(input.a)', { input: '{"a":10}' }), false);
  assert.equal(value('x := regex.is_valid("(?=a)a")'), false);
});

test('a bad pattern is a builtin error in Go words', () => {
  assert.throws(
    () => rego({ query: 'x := regex.match("[a-", "a")', strict: true }),
    (err) => err.message === 'regex.match: error parsing regexp: missing closing ]: `[a-`',
  );
  assert.throws(
    () => rego({ query: 'x := regex.match(input.a, "a")', input: '{"a":10}', strict: true }),
    (err) => err.message === 'regex.match: operand 1 must be string but got number',
  );
});

test('nesting past Go height limit is refused, transparent nesting is not', () => {
  const deep = '('.repeat(1000) + 'a' + ')'.repeat(1000);
  assert.equal(value('x := regex.is_valid(input.p)', { input: JSON.stringify({ p: deep }) }), false);
  const transparent = '(?:'.repeat(10000) + 'a' + ')'.repeat(10000);
  assert.equal(value('x := regex.match(input.p, "a")', { input: JSON.stringify({ p: transparent }) }), true);
});
