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

test('exotic YAML: binary, merge override, directives, Go float text', () => {
  const module = [
    'package test',
    '# METADATA',
    '# %YAML 1.1',
    '# ---',
    '# title: !!binary aGVsbG8=',
    '# custom:',
    '#   base: &b {x: 1, y: 1}',
    '#   merged:',
    '#     <<: *b',
    '#     y: 2',
    '#   big: 1e15',
    '#   negzero: -0.0',
    'p := rego.metadata.rule()',
  ].join('\n');
  const got = value([module]);
  assert.equal(got.title, 'hello');
  assert.deepEqual(got.custom.merged, { x: 1, y: 2 });
  // Numbers keep OPA's text, read back here as JSON numbers.
  assert.equal(got.custom.big, 1e15);
  assert.ok(Object.is(got.custom.negzero, -0));
});

test('duplicate keys collide by written form, not by type', () => {
  const dup = 'package test\n# METADATA\n# custom:\n#   1: a\n#   \'1\': b\np := 1';
  assert.match(failure([dup]), /^rego_parse_error/);
  const distinct = 'package test\n# METADATA\n# custom:\n#   1: a\n#   01: b\n'
    + 'p := rego.metadata.rule()';
  assert.deepEqual(value([distinct]).custom, { 1: 'a', '01': 'b' });
});

test('an indented METADATA comment is no annotation', () => {
  const module = 'package test\n  # METADATA\n  # title: T\np := rego.metadata.rule()';
  assert.deepEqual(value([module]), {});
});
