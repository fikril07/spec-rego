import assert from 'node:assert/strict';
import test from 'node:test';

import { rego } from '../src/index.js';

const value = (query, options = {}) => JSON.parse(rego({ query, ...options }))[0].bindings.x;

test('the four HMACs answer lowercase hex of the keyed digest', () => {
  assert.equal(value('x := crypto.hmac.md5("foo", "bar")'), '31b6db9e5eb4addb42f1a6ca07367adc');
  assert.equal(
    value('x := crypto.hmac.sha1("foo", "bar")'),
    '85d155c55ed286a300bd1cf124de08d87e914f3a',
  );
  assert.equal(
    value('x := crypto.hmac.sha256("foo", "bar")'),
    '147933218aaabc0b8b10a2b3a5c34684c8d94341bcf10a4736dc7270f7741851',
  );
  assert.equal(
    value('x := crypto.hmac.sha512("", "")'),
    'b936cee86c9f87aa5d3c6f2e84cb5a4239a5fe50480a6ec66b70ab5b1f4ac6730c6c515421b327ec1d69402e53dfb49ad7381eb067b338fd7b0cb22247225d47',
  );
});

test('a key longer than the block is hashed first', () => {
  const key = 'k'.repeat(200);
  assert.equal(
    value(`x := crypto.hmac.sha256("msg", "${key}")`),
    'e2adadca233bc31c6e6126c865132c3e945f9dedd44797a1e5acc3c037bc21fc',
  );
  assert.equal(
    value(`x := crypto.hmac.sha512("msg", "${key}")`),
    'b5245971beb52a5a986812c4666a05c735bf5bb7aba32eae2192adad605df4112d6c285d1c46cf81ccb7ab8c2c3b7b3c6793216909b5add05223ed21f24cdb1e',
  );
});

test('crypto.hmac.equal compares the two MAC strings', () => {
  assert.equal(value('x := crypto.hmac.equal("31b6", "31b6")'), true);
  assert.equal(value('x := crypto.hmac.equal("31b6", "31b")'), false);
  assert.equal(value('x := crypto.hmac.equal("", "")'), true);
});

test('a non-string operand is an operand error', () => {
  assert.throws(
    () => rego({ query: 'x := crypto.hmac.md5(input.a, "k")', input: '{"a":1}', strict: true }),
    (err) => err.message === 'crypto.hmac.md5: operand 1 must be string but got number',
  );
  assert.throws(
    () => rego({ query: 'x := crypto.hmac.equal("a", input.a)', input: '{"a":true}', strict: true }),
    (err) => err.message === 'crypto.hmac.equal: operand 2 must be string but got boolean',
  );
});
