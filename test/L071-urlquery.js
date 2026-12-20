import assert from 'node:assert/strict';
import test from 'node:test';

import { rego } from '../src/index.js';

const value = (query, options = {}) => JSON.parse(rego({ query, ...options }))[0].bindings.x;

test('encode and decode are Go query escaping', () => {
  assert.equal(value('x := urlquery.encode("a b+c=d")'), 'a+b%2Bc%3Dd');
  assert.equal(value('x := urlquery.encode("~-_.!")'), '~-_.%21');
  assert.equal(value('x := urlquery.decode("a+b%20c%2Bd")'), 'a b c+d');
  assert.equal(value('x := urlquery.decode("%C3%A9")'), 'é');
});

test('objects encode sorted and decode to value arrays', () => {
  assert.equal(value('x := urlquery.encode_object({"b": "2", "a": ["1", "3"]})'), 'a=1&a=3&b=2');
  assert.deepEqual(
    value('x := urlquery.decode_object("a=1&a=2&b")'),
    { a: ['1', '2'], b: [''] },
  );
  assert.deepEqual(value('x := urlquery.decode_object("")'), {});
});

test('bad escapes and semicolons are builtin errors in Go words', () => {
  assert.throws(
    () => rego({ query: 'x := urlquery.decode("%zz")', strict: true }),
    (err) => err.message === 'urlquery.decode: invalid URL escape "%zz"',
  );
  assert.throws(
    () => rego({ query: 'x := urlquery.decode_object("a=1;b=2")', strict: true }),
    (err) => err.message
      === 'urlquery.decode_object: invalid semicolon separator in query',
  );
});
