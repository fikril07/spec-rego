// L074-regex-find: `regex.find_n(pattern, value, n)` and
// `regex.find_all_string_submatch_n(pattern, value, n)`, Go's
// FindAllString and FindAllStringSubmatch over the L073 engine.
// Matches are the leftmost-first non-overlapping ones in order,
// empty matches included as Go walks them; a positive `n` caps how
// many are returned, zero returns none, and any negative `n` means
// all of them. A submatch that did not take part is the empty
// string. The count is read from its number text as an int64 the
// way OPA reads it: digits with an optional sign and a decimal
// point only zeros may follow (`1.0` is 1; `1e2` and `1.5` are
// floating-point), at most 19 characters after the sign, inside
// the int64 range. Operands are checked in order, the count's type
// and integerness together, before the pattern is compiled (a bad
// pattern errors even when the count is zero); a pattern Go
// refuses is a builtin error in Go's words.

import { builtinError, operandError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { arrayOf } from '../core/value.js';
import { compileRegex } from './re2.js';

const COUNT_TEXT = /^-?[0-9]+(?:\.0+)?$/;
const MIN_COUNT = -(2n ** 63n);
const MAX_COUNT = 2n ** 63n - 1n;

// The int64 count `value`'s text reads as (the header), or the
// floating-point refusal.
function count(name, value) {
  operandOf(name, 3, value, 'number');
  const body = value.text.startsWith('-') ? value.text.slice(1) : value.text;
  const n = COUNT_TEXT.test(value.text) && body.length <= 19
    ? BigInt(value.text.split('.')[0])
    : null;
  if (n === null || n < MIN_COUNT || n > MAX_COUNT) {
    throw operandError(name, 3, 'must be integer number but got floating-point number');
  }
  return n;
}

// The matches of `pattern` in `value`, capped at `n` (the header),
// as the engine's match objects.
function find(name, pattern, value, n) {
  operandOf(name, 1, pattern, 'string');
  operandOf(name, 2, value, 'string');
  const limit = count(name, n);
  let compiled;
  try {
    compiled = compileRegex(pattern);
  } catch (error) {
    throw builtinError(name, error.message);
  }
  if (limit === 0n) return [];
  const matches = compiled.findAll(value);
  return limit < 0n || BigInt(matches.length) <= limit
    ? matches
    : matches.slice(0, Number(limit));
}

defineBuiltin('regex.find_n', {
  fn: ([pattern, value, n]) => arrayOf(
    find('regex.find_n', pattern, value, n).map((match) => match.groups[0].text),
  ),
});

defineBuiltin('regex.find_all_string_submatch_n', {
  fn: ([pattern, value, n]) => arrayOf(
    find('regex.find_all_string_submatch_n', pattern, value, n).map((match) => arrayOf(
      match.groups.map((group) => (group === null ? '' : group.text)),
    )),
  ),
});
