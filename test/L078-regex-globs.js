import assert from 'node:assert/strict';
import test from 'node:test';

import { rego } from '../src/index.js';

const value = (query, options = {}) => JSON.parse(rego({ query, ...options }))[0].bindings.x;

test('sets, classes and repetition intersect', () => {
  assert.equal(value('x := regex.globs_match("a.a.[0-9]+z", ".b.b2359825792*594823z")'), true);
  assert.equal(value('x := regex.globs_match("[a-z]+", "[0-9]*")'), false);
  assert.equal(value('x := regex.globs_match("[a-z]+", "[a-m]*")'), true);
  assert.equal(value('x := regex.globs_match("b.*", "bar")'), true);
  assert.equal(value('x := regex.globs_match("", "")'), true);
  assert.equal(value('x := regex.globs_match("a*", "")'), false);
});

test('the subset is not Go regexp', () => {
  assert.equal(value('x := regex.globs_match("[^a]", "^")'), true);
  assert.equal(value('x := regex.globs_match("[^a]", "b")'), false);
  assert.equal(value('x := regex.globs_match("\\\\d", "d")'), true);
  assert.equal(value('x := regex.globs_match("a|b", "a|b")'), true);
  assert.equal(value('x := regex.globs_match("a?b", "a?b")'), true);
});

test('the walk is OPA asymmetric one, quirks included', () => {
  assert.equal(value('x := regex.globs_match("a*b*", "b")'), true);
  assert.equal(value('x := regex.globs_match("a*b*c*", "ac")'), false);
  assert.equal(value('x := regex.globs_match("ab*c*", "ac")'), true);
  assert.equal(value('x := regex.globs_match("a*b*", "b*")'), true);
  assert.equal(value('x := regex.globs_match("b*", "a*b*")'), false);
});

test('a malformed pattern is a builtin error in OPA words', () => {
  assert.throws(
    () => rego({ query: 'x := regex.globs_match("pqrs]", "[a-b]+")', strict: true }),
    (err) => err.message === "regex.globs_match: input:pqrs], pos:5, "
      + "set-close ']' with no preceding '[': the input provided is invalid",
  );
  assert.throws(
    () => rego({ query: 'x := regex.globs_match("*a", "a")', strict: true }),
    (err) => err.message === "regex.globs_match: input:*a, pos:1, "
      + "flag '*' must be preceded by a non-flag: the input provided is invalid",
  );
  assert.throws(
    () => rego({ query: 'x := regex.globs_match("[z-a]", "a")', strict: true }),
    (err) => err.message === "regex.globs_match: input:[z-a], pos:4, "
      + "range is out of order: 'a' comes before 'z' in Unicode: the input provided is invalid",
  );
});
