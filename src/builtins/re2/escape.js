// L073-re2 escapes and character classes: the parser's atoms that
// begin with a backslash or a `[`, in Go's syntax and error words.
// A class item is a single code point (which may open a range), a
// Perl class, a Unicode group or a POSIX class; a set-valued item
// cannot be a range end, which Go reports as an invalid escape.

import {
  classPredicate, perlFragment, posixFragment, propertyFragment,
} from './classes.js';
import { concatOf, fail, literal, node } from './syntax.js';

// One escape outside a class, as an atom (or a quoted sequence).
export function escapeAtom(p) {
  const start = p.i;
  p.i += 1;
  if (p.i >= p.points.length) fail('trailing backslash at end of expression', '');
  const ch = p.points[p.i];
  p.i += 1;
  if ('dDsSwW'.includes(ch)) {
    const item = { fragment: perlFragment(ch.toLowerCase()), negated: ch !== ch.toLowerCase() };
    return node('char', { test: classPredicate([], [item], false, p.flags.i) });
  }
  if (ch === 'p' || ch === 'P') {
    const item = propertyOf(p, start, ch);
    return node('char', { test: classPredicate([], [item], false, p.flags.i) });
  }
  if (ch === 'b' || ch === 'B' || ch === 'A' || ch === 'z') {
    const kind = { b: 'wordB', B: 'notWordB', A: 'beginText', z: 'endText' }[ch];
    return node('assert', { kind });
  }
  if (ch === 'Q') return quoted(p);
  return literal(escapedChar(p, start, ch), p.flags);
}

function quoted(p) {
  const items = [];
  while (p.i < p.points.length) {
    if (p.peek() === '\\' && p.peek(1) === 'E') {
      p.i += 2;
      break;
    }
    items.push(literal(p.points[p.i].codePointAt(0), p.flags));
    p.i += 1;
  }
  if (items.length === 0) return node('empty');
  const quoted = concatOf(items);
  quoted.quoted = true;
  if (quoted.k !== 'concat') quoted.items = items;
  return quoted;
}

// The fragment of a \p or \P escape whose letter is already read.
function propertyOf(p, start, letter) {
  let negated = letter === 'P';
  let name;
  if (p.peek() === '{') {
    const rest = p.text(start, p.points.length);
    const close = rest.indexOf('}');
    if (close === -1) fail('invalid character class range', rest);
    name = [...rest].slice(3, close).join('');
    p.i = start + close + 1;
    if (name.startsWith('^')) {
      negated = !negated;
      name = name.slice(1);
    }
  } else {
    if (p.i >= p.points.length) {
      fail('invalid character class range', p.text(start));
    }
    name = p.points[p.i];
    p.i += 1;
  }
  const fragment = propertyFragment(name);
  if (fragment === null) {
    fail('invalid character class range', p.text(start));
  }
  return { fragment, negated };
}

// The code point of a single-character escape; `ch` is read.
function escapedChar(p, start, ch) {
  const simple = { a: 7, f: 12, n: 10, r: 13, t: 9, v: 11 };
  if (simple[ch] !== undefined) return simple[ch];
  if (ch === 'x') return hexEscape(p);
  if (ch >= '0' && ch <= '7') return octalEscape(p, start, ch);
  if (/[\p{L}\p{N}]/u.test(ch)) fail('invalid escape sequence', `\\${ch}`);
  return ch.codePointAt(0);
}

function hexEscape(p) {
  if (p.peek() !== '{') {
    const digits = p.text(p.i, p.i + 2);
    if (!/^[0-9A-Fa-f]{2}$/.test(digits)) {
      fail('invalid escape sequence', `\\x${digits}`);
    }
    p.i += 2;
    return parseInt(digits, 16);
  }
  p.i += 1;
  const digitsStart = p.i;
  while (/[0-9A-Fa-f]/.test(p.peek() ?? '')) p.i += 1;
  const digits = p.text(digitsStart, p.i);
  if (digits.length === 0) {
    const expr = `\\x{${p.peek() ?? ''}`;
    fail('invalid escape sequence', expr);
  }
  if (digits.length > 6) {
    fail('invalid escape sequence', `\\x{${digits.slice(0, 6)}`);
  }
  const value = parseInt(digits, 16);
  if (p.peek() !== '}') {
    fail('invalid escape sequence', `\\x{${digits}${p.peek() ?? ''}`);
  }
  if (value > 0x10FFFF) {
    fail('invalid escape sequence', `\\x{${digits}`);
  }
  p.i += 1;
  return value;
}

function octalEscape(p, start, first) {
  let digits = first;
  const more = first === '0' ? 2 : 1;
  for (let k = 0; k < more && /[0-7]/.test(p.peek() ?? ''); k += 1) {
    digits += p.points[p.i];
    p.i += 1;
  }
  if (first !== '0' && digits.length < 2) {
    fail('invalid escape sequence', `\\${first}`);
  }
  if (first !== '0' && /[0-7]/.test(p.peek() ?? '')) {
    digits += p.points[p.i];
    p.i += 1;
  }
  return parseInt(digits, 8);
}

export function characterClass(p) {
  const start = p.i;
  p.i += 1;
  let negate = false;
  if (p.peek() === '^') {
    negate = true;
    p.i += 1;
  }
  const ranges = [];
  const items = [];
  let first = true;
  for (;;) {
    if (p.i >= p.points.length) {
      fail('missing closing ]', p.text(start, p.points.length));
    }
    if (p.peek() === ']' && !first) {
      p.i += 1;
      break;
    }
    first = false;
    if (posixClass(p, items)) continue;
    const lo = classItem(p);
    if (lo.fragment !== undefined) {
      items.push(lo);
      continue;
    }
    if (p.peek() === '-' && p.peek(1) !== undefined && p.peek(1) !== ']') {
      p.i += 1;
      const hi = classItem(p);
      if (hi.fragment !== undefined) {
        fail('invalid escape sequence', hi.escapeText);
      }
      if (hi.cp < lo.cp) {
        fail('invalid character class range', `${lo.source}-${hi.source}`);
      }
      ranges.push([lo.cp, hi.cp]);
    } else {
      ranges.push([lo.cp, lo.cp]);
    }
  }
  return node('char', {
    test: classPredicate(ranges, items, negate, p.flags.i),
  });
}

// A [:name:] item at the cursor, added to `items`, or false.
function posixClass(p, items) {
  if (p.peek() !== '[' || p.peek(1) !== ':') return false;
  const rest = p.text(p.i, p.points.length);
  const close = rest.indexOf(':]');
  if (close === -1) return false;
  const written = [...rest].slice(0, close + 2).join('');
  let name = [...rest].slice(2, close).join('');
  let negated = false;
  if (name.startsWith('^')) {
    negated = true;
    name = name.slice(1);
  }
  const fragment = posixFragment(name);
  if (fragment === null) fail('invalid character class range', written);
  items.push({ fragment, negated });
  p.i += close + 2;
  return true;
}

// One class item: {cp, source} or {fragment, escapeText}.
function classItem(p) {
  const start = p.i;
  const ch = p.peek();
  if (ch !== '\\') {
    p.i += 1;
    return { cp: ch.codePointAt(0), source: ch };
  }
  p.i += 1;
  if (p.i >= p.points.length) {
    fail('trailing backslash at end of expression', '');
  }
  const letter = p.points[p.i];
  p.i += 1;
  if ('dDsSwW'.includes(letter)) {
    return {
      fragment: perlFragment(letter.toLowerCase()),
      negated: letter !== letter.toLowerCase(),
      escapeText: `\\${letter}`,
    };
  }
  if (letter === 'p' || letter === 'P') {
    return { ...propertyOf(p, start, letter), escapeText: `\\${letter}` };
  }
  const cp = escapedChar(p, start, letter);
  return { cp, source: p.text(start) };
}
