import assert from 'node:assert/strict';
import test from 'node:test';

import { rego } from '../src/index.js';

const value = (modules, query = 'data.test.p = x') => JSON.parse(rego({ modules, query }))[0]?.bindings.x;
const failure = (modules, query = 'data.test.p = x') => {
  try {
    rego({ modules, query });
  } catch (error) {
    return `${error.code}: ${error.message}`;
  }
  return 'no error';
};

test('a METADATA block attaches to the next rule and reads as YAML', () => {
  const module = [
    'package test',
    '# METADATA',
    '# title: My Title',
    '# authors:',
    '# - Alice <alice@example.com>',
    '# custom:',
    '#   retries: 3',
    '#   flags: [a, b]',
    'p := rego.metadata.rule()',
  ].join('\n');
  assert.deepEqual(value([module]), {
    scope: 'rule',
    title: 'My Title',
    authors: [{ name: 'Alice', email: 'alice@example.com' }],
    custom: { retries: 3, flags: ['a', 'b'] },
  });
});

test('package, document and subpackages annotations join the chain in order', () => {
  const modules = [
    '# METADATA\n# scope: subpackages\n# title: Sub\npackage test',
    '# METADATA\n# title: Pkg\npackage test.sub\n'
      + '# METADATA\n# scope: document\n# title: Doc\np := 1 if { false }\n'
      + '# METADATA\n# title: Rule\np := rego.metadata.chain() if { true }',
  ];
  assert.deepEqual(value(modules, 'data.test.sub.p = x'), [
    { annotations: { scope: 'rule', title: 'Rule' }, path: ['test', 'sub', 'p'] },
    { annotations: { scope: 'document', title: 'Doc' }, path: ['test', 'sub', 'p'] },
    { annotations: { scope: 'package', title: 'Pkg' }, path: ['test', 'sub'] },
    { annotations: { scope: 'subpackages', title: 'Sub' }, path: ['test'] },
  ]);
});

test('an entrypoint rule annotation is document scope', () => {
  const module = 'package test\n# METADATA\n# entrypoint: true\n# title: Main\np := rego.metadata.chain()';
  assert.deepEqual(value([module]), [
    { path: ['test', 'p'] },
    { annotations: { scope: 'document', title: 'Main', entrypoint: true }, path: ['test', 'p'] },
  ]);
});

test('misplaced blocks and bad scopes are parse errors', () => {
  assert.match(failure(['package test\n# METADATA\n# title: T\nimport data.foo\np := 1']), /^rego_parse_error/);
  assert.match(failure(['package test\np := 1\n# METADATA\n# title: T\n']), /^rego_parse_error/);
  assert.match(failure(['package test\n# METADATA\n# scope: bogus\np := 1']), /^rego_parse_error/);
  assert.match(failure(['package test\n# METADATA\np := 1']), /^rego_parse_error/);
  assert.match(failure(['package test\n# METADATA\n# title: [a]\np := 1']), /^rego_parse_error/);
});

test('a package annotation declared twice names the first', () => {
  const modules = [
    '# METADATA\n# title: One\npackage test',
    '# METADATA\n# title: Two\npackage test\np := 1',
  ];
  assert.equal(
    failure(modules),
    'rego_type_error: package annotation redeclared: module-0.rego:1',
  );
});

test('an indented METADATA comment is no annotation', () => {
  const module = 'package test\n  # METADATA\n  # title: T\np := rego.metadata.rule()';
  assert.deepEqual(value([module]), {});
});
