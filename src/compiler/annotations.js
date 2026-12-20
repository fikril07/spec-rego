// L095-annotations: METADATA comment blocks (DESIGN.md "Compile stages").
//
// A block is a column-1 comment whose text opens with METADATA, followed by
// the column-1 comment lines under it; their text (the '#' and at most one
// space stripped) is YAML. The block attaches to the next package, import or
// rule of its module, whatever stands between. Its scope is the YAML
// `scope`, or the target's own (package for a package, rule for a rule,
// document for an entrypoint rule); a block on an import, on nothing, or
// with a scope its target cannot take is a parse error, as is malformed
// YAML or a field of the wrong shape. A package, subpackages or document
// annotation declared twice for one path is a type error naming the first.
//
// As OPA's compiler does, this stage then rewrites every rego.metadata.rule
// and rego.metadata.chain call inside a rule to the annotation value it
// answers there, as a literal term: rule() is the rule's first rule-scope
// annotation ({} when it has none, and in an else branch, which carries
// none), chain() is the rule's annotations, its document annotation, its
// package annotation and the subpackages annotations of its package and
// every ancestor. A call in the query, or standing alone under `not`, is
// not rewritten by OPA and is left for the builtin, which answers
// undefined (its error under strict builtin errors). The
// output-argument form becomes an `=`
// against the literal, and a call with more arguments in a module becomes
// a match the type checker refuses, both as OPA's rewrite leaves them.

import { onStageError } from '../core/compile.js';
import { CODES, compileErrors, regoError } from '../core/errors.js';
import { defineStage } from '../core/registry.js';
import { compareStrings } from '../core/value.js';
import { readAnnotation } from './annotations/fields.js';
import { isMetadataCall, rewrite } from './annotations/rewrite.js';

const SCOPES = new Set(['rule', 'document', 'package', 'subpackages']);

const parseError = (message) => regoError(CODES.parse, message);

const isMetadataLine = (comment) => comment.col === 1 && /^#\s*METADATA/.test(comment.text);

function blocksOf(module) {
  const blocks = [];
  const comments = module.comments ?? [];
  for (let i = 0; i < comments.length; i += 1) {
    if (!isMetadataLine(comments[i])) continue;
    const lines = [];
    let end = comments[i].line;
    for (let j = i + 1; j < comments.length; j += 1) {
      const comment = comments[j];
      if (comment.col !== 1 || comment.line !== end + 1 || isMetadataLine(comment)) break;
      lines.push(comment.text.replace(/^# ?/, ''));
      end = comment.line;
    }
    if (lines.every((line) => line.trim() === '')) {
      throw parseError('expected METADATA block, found whitespace');
    }
    blocks.push({ line: comments[i].line, end, yaml: lines.join('\n') });
  }
  return blocks;
}

const newlinesBefore = (text, offset) => text.slice(0, offset).split('\n').length - 1;

// The module's package, imports and rules with their lines. A rule carries
// its line; the package's and imports' are read off the module text, whose
// first line is the package's, anchored by the first rule's line.
function constructsOf(module) {
  const text = module.text ?? '';
  const relLine = (needle) => {
    const at = text.indexOf(needle);
    return at === -1 ? null : newlinesBefore(text, at);
  };
  const ruleRel = module.rules.map((rule) => relLine(rule.text));
  let packageLine = null;
  if (module.rules.length > 0 && ruleRel[0] !== null) {
    packageLine = module.rules[0].line - ruleRel[0];
  }
  const constructs = [{ kind: 'package', line: packageLine ?? 0, rel: 0, module }];
  let cursor = 0;
  for (const imp of module.imports ?? []) {
    const at = text.indexOf(imp.text, cursor);
    const rel = at === -1 ? null : newlinesBefore(text, at);
    if (at !== -1) cursor = at + imp.text.length;
    constructs.push({
      kind: 'import',
      line: packageLine === null || rel === null ? rel : packageLine + rel,
      rel,
      module,
    });
  }
  module.rules.forEach((rule, i) => {
    constructs.push({ kind: 'rule', line: rule.line, rel: ruleRel[i], rule, module });
  });
  return { constructs, packageLine };
}

function targetOf(block, module, constructs, packageLine) {
  if (packageLine !== null) {
    return constructs.find((c) => c.line !== null && c.line > block.end) ?? null;
  }
  // No rules to anchor the package line: a block the module text holds
  // stands after the package, one it does not before it.
  const textLines = (module.text ?? '').split('\n');
  const at = textLines.findIndex((line) => /^#\s*METADATA/.test(line));
  if (at === -1) return constructs[0];
  return constructs.find((c) => c.rel !== null && c.rel > at) ?? null;
}

function checkScope(read, target) {
  let { scope } = read;
  const have = target?.kind ?? null;
  if (scope === '') {
    if (have === 'package') scope = 'package';
    else if (have === 'rule') scope = read.entrypoint ? 'document' : 'rule';
    else scope = have ?? '';
  }
  if (!SCOPES.has(scope)) {
    throw parseError(`invalid annotation scope '${scope}'. Use one of 'rule', 'document', 'package', or 'subpackages'`);
  }
  const wants = scope === 'rule' || scope === 'document' ? 'rule' : 'package';
  if (have !== wants) {
    throw parseError(`annotation scope '${scope}' must be applied to ${wants}${have === null ? '' : ` (have ${have})`}`);
  }
  if (read.entrypoint && scope !== 'document' && scope !== 'package') {
    throw parseError(`annotation entrypoint applied to non-document or package scope '${scope}'`);
  }
  const annotation = { scope, ...read.annotation };
  if (read.entrypoint) annotation.entrypoint = true;
  return { scope, annotation };
}

// --- rewriting the metadata calls --------------------------------------------

const pathKey = (path) => path.join('\u0000');

function rulePath(module, rule) {
  const path = module.package.path.map((seg) => String(seg.value));
  path.push(rule.ref.head.name);
  for (const seg of rule.ref.path) {
    if (seg.kind !== 'Scalar') break;
    path.push(typeof seg.value === 'string' ? seg.value : seg.value?.text ?? String(seg.value));
  }
  return path;
}

// A document annotation's identity: p[1] and p["1"] are different
// documents, p.q and p["q"] the same one.
function documentKey(module, rule) {
  const parts = module.package.path.map((seg) => `s:${String(seg.value)}`);
  parts.push(`s:${rule.ref.head.name}`);
  for (const seg of rule.ref.path) {
    if (seg.kind !== 'Scalar') break;
    if (typeof seg.value === 'string') parts.push(`s:${seg.value}`);
    else parts.push(`n:${seg.value?.text ?? String(seg.value)}`);
  }
  return parts.join('\u0000');
}

/** The annotations compile stage: parseAnnotations(program). */
export function parseAnnotations(program) {
  const ordered = program.modules
    .map((module, index) => ({ module, index, file: `module-${index}.rego` }))
    .sort((a, b) => compareStrings(a.file, b.file));

  // First pass, in file-name order: read and attach every block, so a parse
  // error anywhere precedes a redeclaration, as OPA's parser precedes its
  // compiler.
  const attached = [];
  for (const { module, index } of ordered) {
    const blocks = blocksOf(module);
    if (blocks.length === 0) continue;
    const { constructs, packageLine } = constructsOf(module);
    for (const block of blocks) {
      const read = readAnnotation(block.yaml);
      const target = targetOf(block, module, constructs, packageLine);
      const { scope, annotation } = checkScope(read, target);
      attached.push({ module, index, line: block.line, target, scope, annotation });
    }
  }

  const registries = { package: new Map(), subpackages: new Map(), document: new Map() };
  const ruleAnnotations = new Map();
  for (const item of attached) {
    if (item.scope === 'rule') {
      const list = ruleAnnotations.get(item.target.rule) ?? [];
      list.push(item.annotation);
      ruleAnnotations.set(item.target.rule, list);
      continue;
    }
    const path = item.scope === 'document'
      ? rulePath(item.module, item.target.rule)
      : item.module.package.path.map((seg) => String(seg.value));
    const registry = registries[item.scope];
    const key = item.scope === 'document'
      ? documentKey(item.module, item.target.rule)
      : pathKey(path);
    const first = registry.get(key);
    if (first !== undefined) {
      throw compileErrors([{
        code: CODES.type,
        message: `${item.scope} annotation redeclared: module-${first.index}.rego:${first.line}`,
      }]);
    }
    registry.set(key, { ...item, path });
  }

  const chainOf = (module, rule, own) => {
    const path = rulePath(module, rule);
    const entries = own.length === 0
      ? [{ path }]
      : [...own].reverse().map((annotation) => ({ annotations: annotation, path }));
    const document = registries.document.get(documentKey(module, rule));
    if (document !== undefined) entries.push({ annotations: document.annotation, path });
    const pkgPath = module.package.path.map((seg) => String(seg.value));
    const pkg = registries.package.get(pathKey(pkgPath));
    if (pkg !== undefined) entries.push({ annotations: pkg.annotation, path: pkgPath });
    for (let n = pkgPath.length; n >= 1; n -= 1) {
      const ancestor = pkgPath.slice(0, n);
      const sub = registries.subpackages.get(pathKey(ancestor));
      if (sub !== undefined) entries.push({ annotations: sub.annotation, path: ancestor });
    }
    return entries;
  };

  for (const { module } of ordered) {
    for (const rule of module.rules) {
      for (let current = rule; current !== null; current = current.else) {
        const own = current === rule ? ruleAnnotations.get(rule) ?? [] : [];
        const values = {
          'rego.metadata.rule': own[0] ?? {},
          'rego.metadata.chain': chainOf(module, rule, own),
        };
        rewrite(current.key, values);
        rewrite(current.value, values);
        rewrite(current.body, values);
      }
    }
  }
  rewrite(program.query, null);
}

defineStage('annotations', parseAnnotations);

// The modules stage refuses a metadata call with too many arguments as an
// arity mismatch, but OPA's rewrite leaves a match error for the type
// checker; let the pipeline reach this stage, which rewrites the call.
onStageError((stage, error, program) => {
  if (stage !== 'modules' || error?.errors?.length !== 1) return false;
  const { code, message } = error.errors[0];
  if (code !== CODES.type || !/^rego\.metadata\.(rule|chain): arity mismatch$/.test(message)) {
    return false;
  }
  const scan = (node) => {
    if (node === null || typeof node !== 'object') return false;
    if (isMetadataCall(node) && node.args.length >= 2) return true;
    return Object.values(node).some(scan);
  };
  return program.modules.some((module) => scan(module.rules));
});
