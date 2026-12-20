// Rewriting rego.metadata.rule / rego.metadata.chain calls to the
// annotation value they answer, as OPA's compiler does (see
// ../annotations.js): a literal term in a rule, the output-argument form
// as an `=` against the literal, too many arguments as a match the type
// checker refuses, and a call standing alone under `not` as undefined. A
// call in the query is left for the builtin itself.

import { num } from '../../core/number.js';

const METADATA_CALLS = new Set(['rego.metadata.rule', 'rego.metadata.chain']);

const scalarTerm = (value) => ({
  kind: 'Scalar',
  text: typeof value === 'string' ? JSON.stringify(value) : String(value),
  value,
});

// A float as Go writes it (%v / FormatFloat 'g' shortest): exponent form
// outside [1e-4, 1e6), a two-digit signed exponent, -0 kept.
function floatText(value) {
  if (Object.is(value, -0)) return '-0';
  if (value === 0) return '0';
  const [mantissa, exponent] = value.toExponential().split('e');
  const exp = Number(exponent);
  if (exp >= -4 && exp < 6) return String(value);
  const sign = exp < 0 ? '-' : '+';
  return `${mantissa}e${sign}${String(Math.abs(exp)).padStart(2, '0')}`;
}

function literalTerm(value) {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return scalarTerm(value);
  if (typeof value === 'bigint') return scalarTerm(num(value));
  if (typeof value === 'number') {
    return scalarTerm(num(Number.isFinite(value) ? floatText(value) : '0'));
  }
  if (Array.isArray(value)) {
    return { kind: 'ArrayTerm', text: '[...]', items: value.map(literalTerm) };
  }
  return {
    kind: 'ObjectTerm',
    text: '{...}',
    entries: Object.entries(value).map(([k, v]) => [scalarTerm(k), literalTerm(v)]),
  };
}


const undefinedTerm = () => ({
  kind: 'Ref',
  text: 'data["\\u0000spec-rego:undefined-metadata"]',
  head: { kind: 'Var', name: 'data', text: 'data' },
  path: [scalarTerm('\u0000spec-rego:undefined-metadata')],
});

function become(node, term) {
  for (const key of Object.keys(node)) delete node[key];
  Object.assign(node, term);
}

export const isMetadataCall = (node) => node?.kind === 'Call'
  && node.target?.kind === 'builtin' && METADATA_CALLS.has(node.target.name);

// Rewrites metadata calls under `node`. `values` answers a call's value by
// name, or null in the query; `direct` marks a call standing as a negated
// literal's own term, which OPA leaves unrewritten (undefined).
export function rewrite(node, values, direct = false) {
  if (node === null || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) rewrite(item, values);
    return;
  }
  if (isMetadataCall(node)) { rewriteCall(node, values, direct); return; }
  if (node.term !== undefined && (node.kind === 'Expr' || node.negated !== undefined)) {
    rewrite(node.term, values, node.negated === true);
    for (const modifier of node.with ?? []) rewrite(modifier.value, values);
    return;
  }
  for (const [key, child] of Object.entries(node)) {
    if (key === 'target' || key === 'fn') continue;
    rewrite(child, values);
  }
}


function rewriteCall(node, values, direct) {
  const value = values === null ? null : values[node.target.name];
  if (node.args.length === 0) {
    // In the query OPA does not rewrite the call: the builtin itself
    // answers (undefined, or its error under strict builtin errors).
    // Standing alone under `not` it is likewise unrewritten and
    // undefined, even under strict builtin errors.
    if (direct) become(node, undefinedTerm());
    else if (value !== null) become(node, literalTerm(value));
    return;
  }
  if (values === null) return; // the query: the type checker refuses the arity
  const eqCall = (args) => ({
    kind: 'Call',
    text: node.text,
    fn: { kind: 'Ref', text: 'eq', head: { kind: 'Var', name: 'eq', text: 'eq' }, path: [] },
    args,
    target: { kind: 'builtin', name: 'eq' },
    infix: '=',
  });
  if (node.args.length === 1) {
    if (direct) {
      // Under `not` the call stays unrewritten in OPA and answers
      // undefined, its output argument binding there. A ground
      // argument still meets the literal in the type checker, as
      // OPA's rewrite leaves it; a variable one is dropped.
      const arg = node.args[0];
      const hasVar = (term) => term !== null && typeof term === 'object'
        && (term.kind === 'Var' || Object.values(term).some(hasVar));
      if (hasVar(arg)) { become(node, undefinedTerm()); return; }
      rewrite(arg, values);
      become(node, eqCall([arg, literalTerm(value)]));
      return;
    }
    const arg = node.args[0];
    rewrite(arg, values);
    become(node, eqCall([arg, literalTerm(value)]));
    return;
  }
  become(node, eqCall([
    { kind: 'ObjectTerm', text: '{}', entries: [] },
    { kind: 'ArrayTerm', text: '[]', items: [] },
  ]));
}
