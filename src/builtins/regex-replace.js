// L076-regex-replace: `regex.replace(value, pattern, replacement)`,
// Go's ReplaceAllString over the L073 engine (note the operand
// order: the value first, then the pattern). Every leftmost-first
// non-overlapping match is replaced, empty matches included as Go
// walks them. The replacement expands `$` references the way Go's
// Expand does: `$1` and `${1}` are a group by number (`$0` the
// whole match), `$name` and `${name}` a group by name (the first
// group of that name), and `$$` a literal dollar. A reference's
// name is the longest run of letters, digits and underscores
// after the `$`, so `$1x` names the group `1x` (there is none, and
// it expands to nothing) while `${1}x` is group 1 then `x`; a
// number with a leading zero (`$01`) and a group that did not
// take part likewise expand to nothing. A `$` with no name after
// it, an empty `${}`, and a `${` with no closing `}` are literal
// text. Operands are checked in order before the pattern is
// compiled; a pattern Go refuses is a builtin error in Go's words.

import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { compileRegex } from './re2.js';

const NAME_CHAR = /[\p{L}\p{Nd}_]/u;
const GROUP_NUMBER = /^(?:0|[1-9][0-9]*)$/;

// The capture-group names of a pattern Go already accepted, by
// group number (null for an unnamed group, index 0 the whole
// match): a scan that steps over escapes, \Q...\E quoting and
// character classes, and reads `(?P<name>` / `(?<name>` openings.
function groupNames(pattern) {
  const names = [null];
  const points = [...pattern];
  let i = 0;
  while (i < points.length) {
    const ch = points[i];
    if (ch === '\\' && points[i + 1] === 'Q') {
      i += 2;
      while (i < points.length && !(points[i] === '\\' && points[i + 1] === 'E')) i += 1;
      i += 2;
    } else if (ch === '\\') {
      i += 2;
    } else if (ch === '[') {
      i = classEnd(points, i);
    } else if (ch === '(') {
      i = groupOpen(points, i, names);
    } else {
      i += 1;
    }
  }
  return names;
}

// Just past the character class opening at `i` (a `]` right after
// the `[` or `[^` is a member, and a POSIX `[:name:]` inside does
// not close it).
function classEnd(points, i) {
  let j = i + 1;
  if (points[j] === '^') j += 1;
  if (points[j] === ']') j += 1;
  while (j < points.length && points[j] !== ']') {
    if (points[j] === '\\') j += 1;
    else if (points[j] === '[' && points[j + 1] === ':') {
      j += 2;
      while (j < points.length && !(points[j] === ':' && points[j + 1] === ']')) j += 1;
      j += 1;
    }
    j += 1;
  }
  return j + 1;
}

// Just past the group opening at `i`, recording its name (or null)
// in `names` when it captures; a `(?:`, `(?flags)` or
// `(?flags:` opening captures nothing.
function groupOpen(points, i, names) {
  if (points[i + 1] !== '?') {
    names.push(null);
    return i + 1;
  }
  const named = points[i + 2] === 'P' && points[i + 3] === '<'
    ? i + 4
    : points[i + 2] === '<'
      ? i + 3
      : -1;
  if (named === -1) return i + 2;
  let j = named;
  while (j < points.length && points[j] !== '>') j += 1;
  names.push(points.slice(named, j).join(''));
  return j + 1;
}

// One `$` reference at the start of `text`: {name, length} for a
// reference (length counting the `$` and any braces), or null when
// the `$` is literal text (the header's cases).
function reference(text) {
  const points = [...text];
  if (points.length < 2) return null;
  const brace = points[1] === '{';
  const from = brace ? 2 : 1;
  let end = from;
  while (end < points.length && NAME_CHAR.test(points[end])) end += 1;
  if (end === from) return null;
  if (brace && points[end] !== '}') return null;
  return {
    name: points.slice(from, end).join(''),
    length: points.slice(0, brace ? end + 1 : end).join('').length,
  };
}

// `replacement` expanded against one match (the header): `$$` is
// a dollar, a reference is its group's text or nothing.
function expand(replacement, match, names) {
  let out = '';
  let rest = replacement;
  while (rest.length > 0) {
    const dollar = rest.indexOf('$');
    if (dollar === -1) return out + rest;
    out += rest.slice(0, dollar);
    rest = rest.slice(dollar);
    if (rest.startsWith('$$')) {
      out += '$';
      rest = rest.slice(2);
      continue;
    }
    const ref = reference(rest);
    if (ref === null) {
      out += '$';
      rest = rest.slice(1);
      continue;
    }
    const index = GROUP_NUMBER.test(ref.name)
      ? Number(ref.name)
      : names.indexOf(ref.name);
    const group = index >= 0 ? match.groups[index] : undefined;
    if (group !== null && group !== undefined) out += group.text;
    rest = rest.slice(ref.length);
  }
  return out;
}

defineBuiltin('regex.replace', {
  fn: ([value, pattern, replacement]) => {
    operandOf('regex.replace', 1, value, 'string');
    operandOf('regex.replace', 2, pattern, 'string');
    operandOf('regex.replace', 3, replacement, 'string');
    let compiled;
    try {
      compiled = compileRegex(pattern);
    } catch (error) {
      throw builtinError('regex.replace', error.message);
    }
    const names = groupNames(pattern);
    let out = '';
    let begin = 0;
    for (const match of compiled.findAll(value)) {
      out += value.slice(begin, match.index) + expand(replacement, match, names);
      begin = match.end;
    }
    return out + value.slice(begin);
  },
});
