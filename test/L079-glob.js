import assert from 'node:assert/strict';
import test from 'node:test';

import { rego } from '../src/index.js';

const value = (query, options = {}) => JSON.parse(rego({ query, ...options }))[0].bindings.x;

test('a single star does not cross a delimiter, a double star does', () => {
  assert.equal(value('x := glob.match("*.github.com", ["."], "api.github.com")'), true);
  assert.equal(value('x := glob.match("*.github.com", ["."], "api.not-github.com")'), false);
  assert.equal(value('x := glob.match("api.**.com", ["."], "api.cdn.github.com")'), true);
  assert.equal(value('x := glob.match("*", [], "foo.bar")'), false);
  assert.equal(value('x := glob.match("*", null, "foo.bar")'), true);
  assert.equal(value('x := glob.match("a/**/b", null, "a/b")'), false);
  assert.equal(value('x := glob.match("a/**/b", null, "a//b")'), true);
});

test('question mark, classes and alternation match one character or branch', () => {
  assert.equal(value('x := glob.match("?at", ["f"], "bat")'), true);
  assert.equal(value('x := glob.match("?at", ["f"], "fat")'), false);
  assert.equal(value('x := glob.match("[a-c]at", [], "bat")'), true);
  assert.equal(value('x := glob.match("[!a-c]at", [], "bat")'), false);
  assert.equal(value('x := glob.match("{cat,bat,[fr]at}", [], "rat")'), true);
  assert.equal(value('x := glob.match("{cat,bat}", [], "at")'), false);
});

test('a backslash quotes a metacharacter, quote_meta escapes them all', () => {
  assert.equal(value('x := glob.match("\\\\*", null, "*")'), true);
  assert.equal(value('x := glob.match("\\\\*", null, "a")'), false);
  assert.equal(value('x := glob.quote_meta("*.github.com")'), '\\*.github.com');
});

test('a malformed pattern is a builtin error in gobwas words', () => {
  assert.throws(
    () => rego({ query: 'x := glob.match("[", [], "[")', strict: true }),
    (err) => err.message === 'glob.match: glob: syntax error at 1: unexpected end of input',
  );
  assert.throws(
    () => rego({ query: 'x := glob.match("*", input.a, "x")', input: '{"a":1}', strict: true }),
    (err) => err.message
      === 'glob.match: operand 2 must be one of {array, null} but got number',
  );
});

test('a class is a range only as its first three characters', () => {
  assert.equal(value('x := glob.match("[xa-c]", null, "-")'), true);
  assert.equal(value('x := glob.match("[xa-c]", null, "b")'), false);
  assert.throws(
    () => rego({ query: 'x := glob.match("[a-cx]", null, "b")', strict: true }),
    (err) => err.message
      === 'glob.match: glob: syntax error at 5: expected close range character',
  );
  assert.throws(
    () => rego({ query: 'x := glob.match("{", null, "a")', strict: true }),
    (err) => err.message === 'glob.match: glob: syntax error at 1: unclosed `{`',
  );
});
