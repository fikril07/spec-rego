// L079-glob: `glob.match(pattern, delimiters, string)` and
// `glob.quote_meta(string)`, gobwas/glob semantics as OPA exposes
// them. In a pattern, `*` matches any run of characters that holds
// no delimiter, `**` (and any longer run of stars) matches any run
// at all, `?` matches one character that is not a delimiter,
// `[...]` is a character class with ranges and a leading `!` to
// negate, `{a,b}` is an alternation of sub-patterns, and a backslash
// quotes the next character literally. Delimiters are an array of
// single characters, or null for none; an empty array means the
// default delimiter `.`, which is why `glob.match("*", [], "foo.bar")`
// is false while the same call with null is true. A malformed
// pattern is a builtin error carrying gobwas's own syntax message.
// `glob.quote_meta` backslash-escapes the pattern metacharacters
// `* ? [ ] { } \` so the result matches its input literally.

import { builtinError, operandError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { isArray, typeName } from '../core/value.js';

const META = new Set(['*', '?', '[', ']', '{', '}', '\\']);

function syntaxError(at, message) {
  return builtinError('glob.match', `glob: syntax error at ${at}: ${message}`);
}

function escapeRe(ch) {
  return /[.*+?^${}()|[\]\\]/.test(ch) ? `\\${ch}` : ch;
}

// A regex character class body for the delimiter set, or null.
function delimClass(delims) {
  if (delims.length === 0) return null;
  return delims.map((d) => escapeRe(d).replace('-', '\\-')).join('');
}

// Compile the pattern (an array of code points) to a regex source.
// `stop` ends an alternation branch: ',' or '}' at this level.
function compile(points, delims) {
  let i = 0;
  const notDelim = delimClass(delims);

  function sequence(inBraces) {
    let out = '';
    while (i < points.length) {
      const ch = points[i];
      if (inBraces && (ch === ',' || ch === '}')) return out;
      i += 1;
      if (ch === '*') {
        let stars = 1;
        while (points[i] === '*') {
          stars += 1;
          i += 1;
        }
        out += stars >= 2 || notDelim === null ? '.*' : `[^${notDelim}]*`;
      } else if (ch === '?') {
        out += notDelim === null ? '.' : `[^${notDelim}]`;
      } else if (ch === '[') {
        out += characterClass();
      } else if (ch === '{') {
        out += alternation();
      } else if (ch === '\\') {
        if (i >= points.length) throw syntaxError(i, 'trailing backslash');
        out += escapeRe(points[i]);
        i += 1;
      } else {
        out += escapeRe(ch);
      }
    }
    return out;
  }

  function alternation() {
    const start = i;
    const branches = [];
    for (;;) {
      branches.push(sequence(true));
      if (i >= points.length) throw syntaxError(start + 3, 'unclosed `{`');
      if (points[i] === '}') {
        i += 1;
        return `(?:${branches.join('|')})`;
      }
      i += 1; // the comma
    }
  }

  function classChar() {
    if (i >= points.length) throw syntaxError(i, 'unexpected end of input');
    let ch = points[i];
    i += 1;
    if (ch === '\\') {
      if (i >= points.length) throw syntaxError(i, 'trailing backslash');
      ch = points[i];
      i += 1;
    }
    return ch;
  }

  function characterClass() {
    let negate = false;
    if (points[i] === '!') {
      negate = true;
      i += 1;
    }
    let body = '';
    let first = true;
    for (;;) {
      if (i >= points.length) throw syntaxError(i, 'unexpected end of input');
      if (points[i] === ']' && !first) {
        i += 1;
        break;
      }
      if (points[i] === ']' && first) throw syntaxError(i + 1, 'could not parse range');
      const lo = classChar();
      first = false;
      if (points[i] === '-' && i + 1 < points.length) {
        i += 1;
        const hi = classChar();
        if (hi === ']') throw syntaxError(i, 'unexpected end of input');
        if (hi.codePointAt(0) < lo.codePointAt(0)) {
          throw syntaxError(i + 1, 'range hi character is less than lo');
        }
        body += `${escapeRe(lo).replace('-', '\\-')}-${escapeRe(hi).replace('-', '\\-')}`;
      } else {
        body += escapeRe(lo).replace('-', '\\-');
      }
    }
    return `[${negate ? '^' : ''}${body}]`;
  }

  return sequence(false);
}

function delimiters(value) {
  if (value === null) return [];
  if (!isArray(value)) {
    throw operandError(
      'glob.match',
      2,
      `must be one of {array, null} but got ${typeName(value)}`,
    );
  }
  for (const item of value) {
    if (typeof item !== 'string') {
      throw operandError(
        'glob.match',
        2,
        `must be array of strings but got array containing ${typeName(item)}`,
      );
    }
    if ([...item].length !== 1) {
      throw operandError(
        'glob.match',
        2,
        'must be array of runes but got array containing string',
      );
    }
  }
  return value.length === 0 ? ['.'] : [...value];
}

defineBuiltin('glob.match', {
  fn: ([pattern, delims, s]) => {
    operandOf('glob.match', 1, pattern, 'string');
    const separators = delimiters(delims);
    operandOf('glob.match', 3, s, 'string');
    const source = compile([...pattern], separators);
    return new RegExp(`^(?:${source})$`, 'su').test(s);
  },
});

defineBuiltin('glob.quote_meta', {
  fn: ([s]) => {
    operandOf('glob.quote_meta', 1, s, 'string');
    return [...s].map((ch) => (META.has(ch) ? `\\${ch}` : ch)).join('');
  },
});
