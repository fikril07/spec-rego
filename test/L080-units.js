import assert from 'node:assert/strict';
import test from 'node:test';

import { rego } from '../src/index.js';

const value = (query, options = {}) => JSON.parse(rego({ query, ...options }))[0].bindings.x;

test('decimal and binary units, milli against mega', () => {
  assert.equal(value('x := units.parse("500m")'), 0.5);
  assert.equal(value('x := units.parse("1K")'), 1000);
  assert.equal(value('x := units.parse("1Ki")'), 1024);
  assert.equal(value('x := units.parse("1M")'), 1000000);
  assert.equal(value('x := units.parse("1.1Ki")'), 1126.4);
  assert.equal(value('x := units.parse_bytes("1KB")'), 1000);
  assert.equal(value('x := units.parse_bytes("1KiB")'), 1024);
  assert.equal(value('x := units.parse_bytes("1m")'), 1000000);
});

test('parse_bytes truncates toward zero', () => {
  assert.equal(value('x := units.parse_bytes("1.9")'), 1);
  assert.equal(value('x := units.parse_bytes("-1.9")'), -1);
  assert.equal(value('x := units.parse_bytes("1.1KiB")'), 1126);
});

test('exponent notation and quoted strings', () => {
  assert.equal(value('x := units.parse("1e3K")'), 1000000);
  assert.equal(value('x := units.parse("5E")'), 5000000000000000000);
  assert.equal(value('x := units.parse("\\"100TI\\"")'), 109951162777600);
});

test('a refused amount is a builtin error naming itself twice', () => {
  assert.throws(
    () => rego({ query: 'x := units.parse("foo")', strict: true }),
    (err) => err.message === 'units.parse: units.parse: no amount provided',
  );
  assert.throws(
    () => rego({ query: 'x := units.parse_bytes("100 kb")', strict: true }),
    (err) => err.message
      === 'units.parse_bytes: units.parse_bytes: spaces not allowed in resource strings',
  );
  assert.throws(
    () => rego({ query: 'x := units.parse("1e999999")', strict: true }),
    (err) => err.message === 'units.parse: units.parse: exponent too large',
  );
});
