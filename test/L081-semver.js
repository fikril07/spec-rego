import assert from 'node:assert/strict';
import test from 'node:test';

import { rego } from '../src/index.js';

const value = (query, options = {}) => JSON.parse(rego({ query, ...options }))[0].bindings.x;

test('strict SemVer validity', () => {
  assert.equal(value('x := semver.is_valid("1.0.0")'), true);
  assert.equal(value('x := semver.is_valid("1")'), false);
  assert.equal(value('x := semver.is_valid("01.2.3")'), false);
  assert.equal(value('x := semver.is_valid("1.2.3-alpha.01")'), false);
  assert.equal(value('x := semver.is_valid("1.2.3+01")'), true);
  assert.equal(value('x := semver.is_valid(input.a)', { input: '{"a":1}' }), false);
});

test('comparison order, build metadata ignored', () => {
  assert.equal(value('x := semver.compare("1.0.0-alpha", "1.0.0")'), -1);
  assert.equal(value('x := semver.compare("1.0.0-beta.2", "1.0.0-beta.11")'), -1);
  assert.equal(value('x := semver.compare("2.0.0", "1.0.0")'), 1);
  assert.equal(value('x := semver.compare("1.2.3+01", "1.2.3+2")'), 0);
});

test('a refused operand names its position', () => {
  assert.throws(
    () => rego({ query: 'x := semver.compare("1", "1.0.0")', strict: true }),
    (err) => err.message
      === 'semver.compare: operand 1: string "1" is not a valid SemVer',
  );
});

test('a refused operand is quoted the Go way', () => {
  assert.throws(
    () => rego({ query: 'x := semver.compare("a\\u0001b", "1.0.0")', strict: true }),
    (err) => err.message
      === 'semver.compare: operand 1: string "a\\x01b" is not a valid SemVer',
  );
  assert.throws(
    () => rego({ query: 'x := semver.compare("a\\ufeffb", "1.0.0")', strict: true }),
    (err) => err.message
      === 'semver.compare: operand 1: string "a\\ufeffb" is not a valid SemVer',
  );
});
