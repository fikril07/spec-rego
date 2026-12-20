import assert from 'node:assert/strict';
import test from 'node:test';

import { rego } from '../src/index.js';

const value = (modules, query = 'data.test.p = x') => JSON.parse(rego({ modules, query }))[0]?.bindings.x;

test('rego.metadata.rule answers the rule annotation, {} without one', () => {
  assert.deepEqual(
    value(['package test\n# METADATA\n# title: T\np := rego.metadata.rule()']),
    { scope: 'rule', title: 'T' },
  );
  assert.deepEqual(value(['package test\np := rego.metadata.rule()']), {});
});

test('rego.metadata.chain answers rule then package annotations', () => {
  const module = '# METADATA\n# description: Suite\npackage test\n'
    + '# METADATA\n# title: T\np := rego.metadata.chain()';
  assert.deepEqual(value([module]), [
    { annotations: { scope: 'rule', title: 'T' }, path: ['test', 'p'] },
    { annotations: { scope: 'package', description: 'Suite' }, path: ['test'] },
  ]);
  assert.deepEqual(value(['package test\np := rego.metadata.chain()']), [{ path: ['test', 'p'] }]);
});

test('the output-argument form binds the annotation', () => {
  const module = 'package test\n# METADATA\n# title: T\np := x if { rego.metadata.rule(x) }';
  assert.deepEqual(value([module]), { scope: 'rule', title: 'T' });
});

test('in the query both are undefined', () => {
  assert.equal(value([], 'x := rego.metadata.rule()'), undefined);
  assert.equal(value([], 'x := rego.metadata.chain()'), undefined);
});

test('an else branch carries no rule annotation', () => {
  const module = 'package test\n# METADATA\n# title: T\n'
    + 'p := 1 if { false } else := rego.metadata.rule() if { true }';
  assert.deepEqual(value([module]), {});
});
