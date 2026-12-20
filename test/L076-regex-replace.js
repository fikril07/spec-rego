import assert from 'node:assert/strict';
import test from 'node:test';

import { rego } from '../src/index.js';

const value = (query, options = {}) => JSON.parse(rego({ query, ...options }))[0].bindings.x;

test('replace rewrites every match, value first', () => {
  assert.equal(value('x := regex.replace("-wy-wxxy-", "w(x*)y", "0")'), '-0-0-');
  assert.equal(value('x := regex.replace("foo bar", "[a-z]", "_")'), '___ ___');
  assert.equal(value('x := regex.replace("baa", "a*", "-")'), '-b-');
  assert.equal(value('x := regex.replace("ab", "", "-")'), '-a-b-');
});

test('dollar references expand the way Go expands them', () => {
  assert.equal(value('x := regex.replace("foo", "(f)(o+)", "$2$1")'), 'oof');
  assert.equal(value('x := regex.replace("foo", "(?P<n>f)(o+)", "${n}x")'), 'fx');
  assert.equal(value('x := regex.replace("foo", "(f)", "$$1")'), '$1oo');
  assert.equal(value('x := regex.replace("foo", "(f)", "$0")'), 'foo');
  assert.equal(value('x := regex.replace("foo", "(f)", "$1x")'), 'oo');
  assert.equal(value('x := regex.replace("foo", "(f)", "${1}x")'), 'fxoo');
  assert.equal(value('x := regex.replace("foo", "(f)", "$01")'), 'oo');
  assert.equal(value('x := regex.replace("foo", "(f)", "${}")'), '${}oo');
  assert.equal(value('x := regex.replace("foo", "(f)(x)?", "[$2]")'), '[]oo');
});

test('a bad pattern is a builtin error in Go words', () => {
  assert.throws(
    () => rego({ query: 'x := regex.replace("foo", "[", "x")', strict: true }),
    (err) => err.message === 'regex.replace: error parsing regexp: missing closing ]: `[`',
  );
  assert.throws(
    () => rego({ query: 'x := regex.replace("foo", "f", input.a)', input: '{"a":10}', strict: true }),
    (err) => err.message === 'regex.replace: operand 3 must be string but got number',
  );
});
