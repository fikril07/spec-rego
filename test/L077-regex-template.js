import assert from 'node:assert/strict';
import test from 'node:test';

import { rego } from '../src/index.js';

const value = (query, options = {}) => JSON.parse(rego({ query, ...options }))[0].bindings.x;

test('literal stretches are literal, embedded stretches are regex', () => {
  assert.equal(value('x := regex.template_match("urn:foo:{.*}", "urn:foo:bar:baz", "{", "}")'), true);
  assert.equal(value('x := regex.template_match("a.c", "abc", "{", "}")'), false);
  assert.equal(value('x := regex.template_match("a.c", "a.c", "{", "}")'), true);
  assert.equal(value('x := regex.template_match("a{b+}c", "abbbc", "{", "}")'), true);
  assert.equal(value('x := regex.template_match("x{a|b}y", "xby", "{", "}")'), true);
  assert.equal(value('x := regex.template_match("", "", "{", "}")'), true);
  assert.equal(value('x := regex.template_match("", "a", "{", "}")'), false);
});

test('delimiters nest, and other delimiter pairs work', () => {
  assert.equal(value('x := regex.template_match("{{a}}", "{a}", "{", "}")'), true);
  assert.equal(value('x := regex.template_match("urn:foo:<.*>", "urn:foo:bar", "<", ">")'), true);
  assert.equal(value('x := regex.template_match("<<a>>", "<a>", "<", ">")'), true);
});

test('unbalanced delimiters and bad lengths are builtin errors', () => {
  assert.throws(
    () => rego({ query: 'x := regex.template_match("a{b", "ab", "{", "}")', strict: true }),
    (err) => err.message === 'regex.template_match: unbalanced braces in "a{b"',
  );
  assert.throws(
    () => rego({ query: 'x := regex.template_match("abc", "abc", "<<", ">")', strict: true }),
    (err) => err.message
      === 'regex.template_match: start delimiter has to be exactly one character long but is 2 long',
  );
  assert.throws(
    () => rego({ query: 'x := regex.template_match("abc", "abc", "{", "")', strict: true }),
    (err) => err.message
      === 'regex.template_match: end delimiter has to be exactly one character long but is 1 long',
  );
  assert.throws(
    () => rego({ query: 'x := regex.template_match("{[}", "a", "{", "}")', strict: true }),
    (err) => err.message === 'regex.template_match: error parsing regexp: missing closing ]: `[$`',
  );
});
