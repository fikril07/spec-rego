// L059-search: `contains`, `indexof`, `indexof_n` and `strings.count`,
// the substring searches. Both operands of each are strings, checked in
// order. The empty needle divides them: `contains` answers true (it is
// Go's strings.Contains), `strings.count` answers one more than the
// haystack's code points (Go's strings.Count, which counts the empty
// needle at every boundary), and the two index searches refuse it as a
// builtin error, in OPA's words. Indices count code points, not bytes
// and not UTF-16 units, so an emoji before the match moves it by one.
// `indexof_n` reports every starting position, overlapping matches
// included: "aa" starts at 0 and at 1 in "aaa". `strings.count` counts
// non-overlapping occurrences only, so the same pair counts once.

import { num } from '../core/number.js';
import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { arrayOf } from '../core/value.js';

// The checked [haystack, needle] pair of the builtin `name`.
function pair(name, [haystack, needle]) {
  operandOf(name, 1, haystack, 'string');
  operandOf(name, 2, needle, 'string');
  return [haystack, needle];
}

// How many code points of `s` sit before UTF-16 unit index `at`.
function pointsBefore(s, at) {
  let count = 0;
  let units = 0;
  for (const ch of s) {
    if (units >= at) break;
    units += ch.length;
    count += 1;
  }
  return count;
}

function contains(args) {
  const [haystack, needle] = pair('contains', args);
  return haystack.includes(needle);
}

function indexof(args) {
  const [haystack, needle] = pair('indexof', args);
  if (needle === '') throw builtinError('indexof', 'empty search character');
  const at = haystack.indexOf(needle);
  return num(at === -1 ? -1 : pointsBefore(haystack, at));
}

// Every starting position of `needle` in `haystack`, in code points. The
// scan resumes one code point past each match's start, never past its
// end, which is what lets overlapping matches both report.
function indexofN(args) {
  const [haystack, needle] = pair('indexof_n', args);
  if (needle === '') throw builtinError('indexof_n', 'empty search character');
  const found = [];
  let from = 0;
  for (;;) {
    const at = haystack.indexOf(needle, from);
    if (at === -1) return arrayOf(found);
    found.push(num(pointsBefore(haystack, at)));
    from = at + (haystack.codePointAt(at) > 0xffff ? 2 : 1);
  }
}

function count(args) {
  const [haystack, needle] = pair('strings.count', args);
  if (needle === '') return num([...haystack].length + 1);
  let total = 0;
  let from = 0;
  for (;;) {
    const at = haystack.indexOf(needle, from);
    if (at === -1) return num(total);
    total += 1;
    from = at + needle.length;
  }
}

defineBuiltin('contains', { fn: contains });
defineBuiltin('indexof', { fn: indexof });
defineBuiltin('indexof_n', { fn: indexofN });
defineBuiltin('strings.count', { fn: count });
