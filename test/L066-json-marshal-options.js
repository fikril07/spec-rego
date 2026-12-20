// L066-json-marshal-options: json.marshal_with_options (DESIGN.md
// "Builtins"). Expected outcomes are OPA v1.23.0's.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const bindings = (query, extra = {}) => JSON.parse(rego({ query, ...extra })).map((row) => row.bindings);
const marshal = (expr, options, extra) => bindings(`x := json.marshal_with_options(${expr}, ${options})`, extra)[0].x;

test('empty options and pretty false are compact', () => {
  assert.equal(marshal('{"a": [1, {"b": 2}]}', '{}'), '{"a":[1,{"b":2}]}');
  assert.equal(marshal('[1, 2]', '{"pretty": false, "prefix": "NO!", "indent": "BAD!"}'), '[1,2]');
});

test('pretty defaults: a tab indent, no prefix', () => {
  assert.equal(marshal('[1, [2]]', '{"pretty": true}'), '[\n\t1,\n\t[\n\t\t2\n\t]\n]');
  assert.equal(marshal('{"foo": "bar", "bar": "baz"}', '{"prefix": "JSON => "}'),
    'JSON => {\nJSON => \t"bar": "baz",\nJSON => \t"foo": "bar"\nJSON => }');
});

test('prefix or indent alone turns pretty on', () => {
  assert.equal(marshal('[1, 2]', '{"indent": "  "}'), '[\n  1,\n  2\n]');
  assert.equal(marshal('[1, 2]', '{"indent": ""}'), '[\n1,\n2\n]');
  assert.equal(marshal('[1, 2]', '{"prefix": ""}'), '[\n\t1,\n\t2\n]');
  assert.equal(marshal('[[1]]', '{"indent": "<&>", "prefix": "P"}'), 'P[\nP<&>[\nP<&><&>1\nP<&>]\nP]');
});

test('empty containers and scalars stay inline under a prefix', () => {
  assert.equal(marshal('[]', '{"indent": "    ", "prefix": "---"}'), '---[]');
  assert.equal(marshal('{}', '{"indent": "  ", "prefix": "P"}'), 'P{}');
  assert.equal(marshal('"s"', '{"indent": "  ", "prefix": "P"}'), 'P"s"');
  assert.equal(marshal('{"a": {}, "b": []}', '{"indent": "  "}'), '{\n  "a": {},\n  "b": []\n}');
});

test('the value encodes as json.marshal encodes it', () => {
  assert.equal(marshal('{1: "a", [1]: {"b": {2, 1}}}', '{"indent": "  "}'),
    '{\n  "1": "a",\n  "[1]": {\n    "b": [\n      1,\n      2\n    ]\n  }\n}');
  assert.equal(marshal('"<a>&"', '{"pretty": true}'), '"\\u003ca\\u003e\\u0026"');
});

test('bad options are eval_type_error in strict mode, undefined otherwise', () => {
  const unknown = 'x := json.marshal_with_options([], {"indent": "    ", "include_winning_lottery_numbers": true})';
  assert.deepEqual(bindings(unknown), []);
  assert.throws(() => rego({ query: unknown, strict: true }), (err) => {
    assert.equal(err.code, 'eval_type_error');
    assert.equal(err.message,
      'json.marshal_with_options: operand 2 object contained unknown key "include_winning_lottery_numbers"');
    return true;
  });
  const badIndent = 'x := json.marshal_with_options([1], input.o)';
  assert.throws(() => rego({ query: badIndent, input: '{"o":{"indent":5}}', strict: true }), (err) => {
    assert.equal(err.message,
      'json.marshal_with_options: operand 2 key "indent" failed cast to string: operand 0 must be string but got number');
    return true;
  });
});
