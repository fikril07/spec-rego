// L096-metadata: rego.metadata.rule and rego.metadata.chain.
//
// The annotations stage (L095) rewrites every call of these inside a rule
// to the annotation value it answers there, as OPA's compiler does, and a
// call in the query or standing alone under `not` to an undefined ref. A
// call that still reaches evaluation therefore has no rule to answer for:
// it is undefined, or, under strict builtin errors, OPA's error for it.

import { builtinError } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';

const outsideRule = (args, { name }) => {
  throw builtinError(name, `the ${name} function must only be called within the scope of a rule`);
};

defineBuiltin('rego.metadata.rule', { fn: outsideRule });
defineBuiltin('rego.metadata.chain', { fn: outsideRule });
