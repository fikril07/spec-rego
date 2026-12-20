// L065-json-marshal: json.marshal (DESIGN.md "Builtins"). Expected outcomes
// are OPA v1.23.0's.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const bindings = (query, extra = {}) => JSON.parse(rego({ query, ...extra })).map((row) => row.bindings);
const marshal = (expr, extra) => bindings(`x := json.marshal(${expr})`, extra)[0].x;

test('scalars and empty containers', () => {
  assert.equal(marshal('null'), 'null');
  assert.equal(marshal('true'), 'true');
  assert.equal(marshal('false'), 'false');
  assert.equal(marshal('""'), '""');
  assert.equal(marshal('[]'), '[]');
  assert.equal(marshal('{}'), '{}');
  assert.equal(marshal('set()'), '[]');
});

test('a number keeps its own text', () => {
  assert.equal(
    marshal('[1.0, 1e6, 1E+06, 0.10, -0, 1e-7, 123456789012345678901234567890]'),
    '[1.0,1e6,1E+06,0.10,-0,1e-7,123456789012345678901234567890]',
  );
  assert.equal(marshal('[1234500000 + 67890, 1e6 * 2, 1e109 / 1e100]'), '[1234567890,2000000,1000000000]');
});

test('strings escape as Go escapes them', () => {
  const input = JSON.stringify('<a>&"\\\n\r\t\b\f\u0001\u001f\u007fé\u2028\u2029');
  assert.equal(
    marshal('input', { input }),
    '"\\u003ca\\u003e\\u0026\\"\\\\\\n\\r\\t\\b\\f\\u0001\\u001f\u007fé\\u2028\\u2029"',
  );
});

test('sets become arrays in compare order, objects sort by key string', () => {
  assert.equal(marshal('{3, 1, 2, "a", null, true, [1], {"k": 1}}'), '[null,true,1,2,3,"a",[1],{"k":1}]');
  assert.equal(marshal('{"b": 1, "a": 2, "10": 3, "2": 4}'), '{"10":3,"2":4,"a":2,"b":1}');
  assert.equal(marshal('[{"foo": {1, 2, 3}}]'), '[{"foo":[1,2,3]}]');
});

test('non-string keys encode to strings, later entries win a collision', () => {
  assert.equal(marshal('{1: "a", 2.5: "b", true: "c", null: "d"}'), '{"1":"a","2.5":"b","null":"d","true":"c"}');
  assert.equal(marshal('{[1, 2]: "a"}'), '{"[1,2]":"a"}');
  assert.equal(marshal('{{"k": 1}: "a"}'), '{"{\\"k\\":1}":"a"}');
  assert.equal(marshal('{1: "num", "1": "str"}'), '{"1":"str"}');
  assert.equal(marshal('{[1, 2]: "arr", {1, 2}: "set"}'), '{"[1,2]":"set"}');
});

test('output argument form and nesting', () => {
  assert.deepEqual(bindings('json.marshal([[1, [2, [3]]], {"a": {1, 2}}], x)'), [{ x: '[[1,[2,[3]]],{"a":[1,2]}]' }]);
  assert.deepEqual(bindings('x := [json.marshal(i) | some i in [1, "a"]]'), [{ x: ['1', '"a"'] }]);
});
