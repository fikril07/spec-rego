import assert from 'node:assert/strict';
import test from 'node:test';

import { rego } from '../src/index.js';

const value = (query, options = {}) => JSON.parse(rego({ query, ...options }))[0].bindings.x;

test('verify_hs256, verify_hs384 and verify_hs512 check the signature', () => {
  const hs256 = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9'
    + '.eyJ1c2VyIjoiYWxpY2UiLCJhenAiOiJhbGljZSIsInN1Ym9yZGluYXRlcyI6W10sImhyIjpmYWxzZX0'
    + '.rz3jTY033z-NrKfwrK89_dcLF7TN4gwCMj-fVBDyLoM';
  assert.equal(value(`x := io.jwt.verify_hs256("${hs256}", "secret")`), true);
  assert.equal(value(`x := io.jwt.verify_hs256("${hs256}", "wrong")`), false);
  const hs384 = 'eyJhbGciOiJIUzM4NCJ9.eyJTY29wZXMiOlsiZm9vIiwiYmFyIl0sIm5iZiI6MTQ1MTYwNjQwMH0'
    + '.g98lHYzuqINVppLMoEZT7jlpX0IBSo9zKGoN9DhQg7Ua3YjLXbJMjzESjIHXOGLB';
  assert.equal(value(`x := io.jwt.verify_hs384("${hs384}", "secret")`), true);
  const hs512 = 'eyJhbGciOiJIUzUxMiJ9.eyJTY29wZXMiOlsiZm9vIiwiYmFyIl0sIm5iZiI6MTQ1MTYwNjQwMH0'
    + '.F6-xviRhK2OLcJJHFivhQqMN_dgX5boDrwbVKkdo9flQQNk-AaKpH3uYycFvBEd_erVefcsri_PkL4fjLSZ7ZA';
  assert.equal(value(`x := io.jwt.verify_hs512("${hs512}", "secret")`), true);
  assert.equal(value(`x := io.jwt.verify_hs512("${hs512}", "secret")`), true);
});

test('a malformed token is a builtin error in OPA words', () => {
  assert.throws(
    () => rego({ query: 'x := io.jwt.verify_hs256("a.b", "k")', strict: true }),
    (err) => err.message
      === 'io.jwt.verify_hs256: encoded JWT must have 3 sections, found 2',
  );
  assert.throws(
    () => rego({ query: 'x := io.jwt.verify_hs384("e30.e30.@@@", "k")', strict: true }),
    (err) => err.message === 'io.jwt.verify_hs384: illegal base64 data at input byte 0',
  );
});

test('a non-string operand is an operand error', () => {
  assert.throws(
    () => rego({ query: 'x := io.jwt.verify_hs256("e30.e30.AQI", input.a)', input: '{"a":1}', strict: true }),
    (err) => err.message === 'io.jwt.verify_hs256: operand 2 must be string but got number',
  );
});
