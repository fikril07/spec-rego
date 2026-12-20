// L079-glob: `glob.match(pattern, delimiters, string)` and
// `glob.quote_meta(string)`, gobwas/glob semantics as OPA exposes
// them. In a pattern, `*` matches any run of characters that holds
// no delimiter, `**` (and any longer run of stars) matches any run
// at all, `?` matches one character that is not a delimiter,
// `[...]` is a character class, `{a,b}` is an alternation of
// sub-patterns, and a backslash quotes the next character
// literally. A class is gobwas's range form only when its first
// three characters are `lo-hi` (the lo and hi read raw, so
// `[\-a]` is the range from `\` to `a` and `[a-\c]` refuses the
// `c` after a hi of `\`); anything else is a row of single
// characters, backslash-escaped where written, so `[xa-c]` holds
// x, a, `-` and c and no range at all. A leading `!` negates
// either form. Delimiters are an array of single characters, or
// null for none; an empty array means the default delimiter `.`,
// which is why `glob.match("*", [], "foo.bar")` is false while the
// same call with null is true. A malformed pattern is a builtin
// error carrying gobwas's own syntax message, its position a byte
// offset in the pattern: the pattern's byte length for an unclosed
// `{`, a trailing backslash or an unexpected end of input, the
// byte just past the offending character for the rest.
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

function classCharRe(ch) {
  return escapeRe(ch).replace('-', '\\-');
}

// A regex character class body for the delimiter set, or null.
function delimClass(delims) {
  if (delims.length === 0) return null;
  return delims.map((d) => classCharRe(d)).join('');
}

const byteLength = (ch) => {
  const cp = ch.codePointAt(0);
  if (cp < 0x80) return 1;
  if (cp < 0x800) return 2;
  return cp < 0x10000 ? 3 : 4;
};

// Compile the pattern (an array of code points) to a regex source.
// `stop` ends an alternation branch: ',' or '}' at this level.
function compile(points, delims) {
  let i = 0;
  const notDelim = delimClass(delims);
  const totalBytes = points.reduce((sum, ch) => sum + byteLength(ch), 0);
  // Byte offset just past points[index].
  const past = (index) => points
    .slice(0, index + 1)
    .reduce((sum, ch) => sum + byteLength(ch), 0);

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
        if (i >= points.length) throw syntaxError(totalBytes, 'trailing backslash');
        out += escapeRe(points[i]);
        i += 1;
      } else {
        out += escapeRe(ch);
      }
    }
    return out;
  }

  function alternation() {
    const branches = [];
    for (;;) {
      branches.push(sequence(true));
      if (i >= points.length) throw syntaxError(totalBytes, 'unclosed `{`');
      if (points[i] === '}') {
        i += 1;
        return `(?:${branches.join('|')})`;
      }
      i += 1; // the comma
    }
  }

  function characterClass() {
    let negate = false;
    if (points[i] === '!') {
      negate = true;
      i += 1;
    }
    const head = negate ? '^' : '';
    // Range form: lo '-' hi as the first three characters, raw.
    if (points[i + 1] === '-' && points[i] !== undefined
      && points[i + 2] !== undefined) {
      const lo = points[i];
      const hi = points[i + 2];
      const after = i + 3;
      if (after >= points.length) {
        throw syntaxError(totalBytes, 'unexpected end of input');
      }
      if (points[after] !== ']') {
        throw syntaxError(past(after), 'expected close range character');
      }
      if (hi.codePointAt(0) < lo.codePointAt(0)) {
        throw syntaxError(past(after), 'range hi character is less than lo');
      }
      i = after + 1;
      return `[${head}${classCharRe(lo)}-${classCharRe(hi)}]`;
    }
    let body = '';
    for (;;) {
      if (i >= points.length) {
        throw syntaxError(totalBytes, 'unexpected end of input');
      }
      if (points[i] === ']') {
        if (body === '') throw syntaxError(past(i), 'could not parse range');
        i += 1;
        break;
      }
      let ch = points[i];
      i += 1;
      if (ch === '\\') {
        if (i >= points.length) {
          throw syntaxError(totalBytes, 'unexpected end of input');
        }
        ch = points[i];
        i += 1;
      }
      body += classCharRe(ch);
    }
    return `[${head}${body}]`;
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
