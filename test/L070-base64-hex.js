import assert from 'node:assert/strict';
import test from 'node:test';

import { rego } from '../src/index.js';

const value = (query, options = {}) => JSON.parse(rego({ query, ...options }))[0].bindings.x;

test('base64 encodes and decodes with padding', () => {
  assert.equal(value('x := base64.encode("hello")'), 'aGVsbG8=');
  assert.equal(value('x := base64.decode("aGVsbG8=")'), 'hello');
  assert.equal(value('x := base64.encode("subjects?_d")'), 'c3ViamVjdHM/X2Q=');
  assert.equal(value('x := base64.is_valid("aGVsbG8=")'), true);
  assert.equal(value('x := base64.is_valid("abc")'), false);
});

test('base64url uses the url alphabet and decodes with or without padding', () => {
  assert.equal(value('x := base64url.encode("hello")'), 'aGVsbG8=');
  assert.equal(value('x := base64url.encode_no_pad("hello")'), 'aGVsbG8');
  assert.equal(value('x := base64url.decode("aGVsbG8")'), 'hello');
  assert.equal(value('x := base64url.decode("aGk_")'), 'hi?');
});

test('hex encodes lowercase and decodes either case', () => {
  assert.equal(value('x := hex.encode("lorem ipsum")'), '6c6f72656d20697073756d');
  assert.equal(value('x := hex.decode("6C6F72656D")'), 'lorem');
  assert.equal(value('x := hex.encode("é")'), 'c3a9');
});

test('a refused decode is a builtin error in Go words', () => {
  assert.throws(
    () => rego({ query: 'x := base64.decode("aGk")', strict: true }),
    (err) => err.message === 'base64.decode: illegal base64 data at input byte 0',
  );
  assert.throws(
    () => rego({ query: 'x := hex.decode("fghijkl")', strict: true }),
    (err) => err.message === "hex.decode: encoding/hex: invalid byte: U+0067 'g'",
  );
  assert.throws(
    () => rego({ query: 'x := hex.decode("686")', strict: true }),
    (err) => err.message === 'hex.decode: encoding/hex: odd length hex string',
  );
});

test('decode errors name the byte Go names, url decode pads as OPA does', () => {
  assert.throws(
    () => rego({ query: 'x := base64.decode("Zg=")', strict: true }),
    (err) => err.message === 'base64.decode: illegal base64 data at input byte 3',
  );
  assert.throws(
    () => rego({ query: 'x := base64url.decode("Zm9v!")', strict: true }),
    (err) => err.message === 'base64url.decode: illegal base64url string: Zm9v!',
  );
  assert.equal(value('x := base64url.decode("Zg")'), 'f');
});
