// L075-regex-split: `regex.split(pattern, value)`, Go's
// Regexp.Split with no limit over the L073 engine: the pieces of
// `value` between the leftmost-first non-overlapping matches.
// Go's walk is not quite "cut at every match": a match that ends
// at the very start of the value cuts nothing off its front (so
// splitting "ab" on "^" is ["ab"], and on "" is ["a", "b"] with
// no empty pieces at either end), splitting "" on "" is the empty
// array, and a match ending at the value's end leaves a trailing
// empty piece only when it started before the end (splitting
// "ab" on "b" is ["a", ""], on "$" is ["ab"]). An empty value
// split on a non-empty pattern is [""], whatever it would match.
// Capture groups in
// the pattern take no part in the pieces. Operands are checked
// in order before the pattern is compiled; a pattern Go refuses
// is a builtin error in Go's words.

import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { arrayOf } from '../core/value.js';
import { compileRegex } from './re2.js';

defineBuiltin('regex.split', {
  fn: ([pattern, value]) => {
    operandOf('regex.split', 1, pattern, 'string');
    operandOf('regex.split', 2, value, 'string');
    let compiled;
    try {
      compiled = compileRegex(pattern);
    } catch (error) {
      throw builtinError('regex.split', error.message);
    }
    if (pattern.length > 0 && value.length === 0) return arrayOf(['']);
    const pieces = [];
    let begin = 0;
    let end = 0;
    for (const match of compiled.findAll(value)) {
      end = match.index;
      if (match.end !== 0) pieces.push(value.slice(begin, end));
      begin = match.end;
    }
    if (end !== value.length) pieces.push(value.slice(begin));
    return arrayOf(pieces);
  },
});
