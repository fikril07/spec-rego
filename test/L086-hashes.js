import assert from 'node:assert/strict';
import test from 'node:test';

import { rego } from '../src/index.js';

const value = (query, options = {}) => JSON.parse(rego({ query, ...options }))[0].bindings.x;

test('crypto.md5, crypto.sha1 and crypto.sha256 digest the UTF-8 bytes', () => {
  assert.equal(
    value('x := crypto.md5("lorem ipsum")'),
    '80a751fde577028640c419000e33eba6',
  );
  assert.equal(
    value('x := crypto.sha1("lorem ipsum")'),
    'bfb7759a67daeb65410490b4d98bb9da7d1ea2ce',
  );
  assert.equal(
    value('x := crypto.sha256("lorem ipsum")'),
    '5e2bf57d3f40c4b6df69daf1936cb766f832374b4fc0259a7cbff06e2f70f269',
  );
  assert.equal(value('x := crypto.md5("")'), 'd41d8cd98f00b204e9800998ecf8427e');
  assert.equal(
    value('x := crypto.sha256("")'),
    'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  );
});

test('a non-string operand is an operand error', () => {
  assert.throws(
    () => rego({ query: 'x := crypto.md5(input.a)', input: '{"a":1}', strict: true }),
    (err) => err.message === 'crypto.md5: operand 1 must be string but got number',
  );
});
