// L073-re2: the RE2 engine, Go's regexp syntax and leftmost-first
// matching, as `regex.match(pattern, value)` and
// `regex.is_valid(pattern)`. Matching is unanchored: the pattern
// need only match somewhere in the value. A pattern Go refuses is
// a builtin error in Go's words (`error parsing regexp: ...`);
// `regex.is_valid` answers false for such a pattern and for a
// non-string operand alike, never an error. `compileRegex` is the
// shared export the regex leaves below this one build on: it
// throws the same parse error, and the compiled pattern offers
// test, exec, matchAt and findAll with capture groups.

import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { compileEngine } from './re2/engine.js';
import { parsePattern } from './re2/parse.js';

const cache = new Map();

/** Compiles `pattern`, or throws an Error in Go's parse-error words. */
export function compileRegex(pattern) {
  let compiled = cache.get(pattern);
  if (compiled === undefined) {
    const { ast, groupCount, groupNames } = parsePattern(pattern);
    compiled = compileEngine(ast, groupCount, groupNames, pattern);
    if (cache.size >= 256) cache.clear();
    cache.set(pattern, compiled);
  }
  return compiled;
}

defineBuiltin('regex.match', {
  fn: ([pattern, value]) => {
    operandOf('regex.match', 1, pattern, 'string');
    operandOf('regex.match', 2, value, 'string');
    let compiled;
    try {
      compiled = compileRegex(pattern);
    } catch (error) {
      throw builtinError('regex.match', error.message);
    }
    return compiled.test(value);
  },
});

defineBuiltin('regex.is_valid', {
  fn: ([pattern]) => {
    if (typeof pattern !== 'string') return false;
    try {
      compileRegex(pattern);
      return true;
    } catch {
      return false;
    }
  },
});
