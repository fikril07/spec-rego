import assert from 'node:assert/strict';
import test from 'node:test';

import { rego } from '../src/index.js';

const value = (query, options = {}) => JSON.parse(rego({ query, ...options }))[0].bindings.x;

test('contains answers whether the needle occurs, empty needle included', () => {
  assert.equal(value('x := contains("fireplace", "repl")'), true);
  assert.equal(value('x := contains("abcdefgh", "ac")'), false);
  assert.equal(value('x := contains("abc", "")'), true);
  assert.equal(value('x := contains("", "a")'), false);
});

test('indexof is the code point index of the first match, or -1', () => {
  assert.equal(value('x := indexof("abcdefgh", "cde")'), 2);
  assert.equal(value('x := indexof("abcdefgh", "xyz")'), -1);
  assert.equal(value('x := indexof("μx", "x")'), 1);
  assert.equal(value('x := indexof("🍧🍨🧁🍰🍮", "🍮")'), 4);
});

test('indexof_n reports every start, overlapping matches included', () => {
  assert.deepEqual(value('x := indexof_n("dogcatdogcat", "cat")'), [3, 9]);
  assert.deepEqual(value('x := indexof_n("aaa", "aa")'), [0, 1]);
  assert.deepEqual(value('x := indexof_n("😇😀😇😀😇😀", "😀")'), [1, 3, 5]);
  assert.deepEqual(value('x := indexof_n("dogcat", "rabbit")'), []);
});

test('strings.count counts non-overlapping occurrences', () => {
  assert.equal(value('x := strings.count("cheese", "e")'), 3);
  assert.equal(value('x := strings.count("11111", "11")'), 2);
  assert.equal(value('x := strings.count("dummy", "x")'), 0);
});

test('strings.count of the empty needle is code points plus one', () => {
  assert.equal(value('x := strings.count("dummy", "")'), 6);
  assert.equal(value('x := strings.count("", "")'), 1);
  assert.equal(value('x := strings.count("éé", "")'), 3);
});

test('the index searches refuse the empty needle, wrong types are operand errors', () => {
  assert.throws(
    () => rego({ query: 'x := indexof("abc", "")', strict: true }),
    (err) => err.message === 'indexof: empty search character',
  );
  assert.throws(
    () => rego({ query: 'x := indexof_n("", "")', strict: true }),
    (err) => err.message === 'indexof_n: empty search character',
  );
  assert.throws(
    () => rego({ query: 'x := contains(input.a, "b")', input: '{"a":1}', strict: true }),
    (err) => err.message === 'contains: operand 1 must be string but got number',
  );
  assert.throws(
    () => rego({ query: 'x := strings.count("a", input.a)', input: '{"a":null}', strict: true }),
    (err) => err.message === 'strings.count: operand 2 must be string but got null',
  );
});
