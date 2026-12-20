// L078-regex-globs: `regex.globs_match(a, b)`, whether two
// patterns over OPA's glob subset intersect, as OPA's own glob
// matcher decides it. The subset is not Go's regexp: a pattern is
// a row of character sets -- a literal character, `.` for any
// character, a `[...]` class of characters and ranges (no
// negation: `[^a]` is the set {^, a}, and `[]` the empty set),
// or a `\` quoting the next character literally (`\d` is the
// letter d) -- each set optionally flagged `*` or `+` for
// repetition. Everything else (`?`, `|`, `(`, `{`, `^`, `$`) is a
// literal. A malformed pattern is a builtin error in OPA's words,
// `input:<pattern>, pos:<n>, <what>: the input provided is
// invalid`, with `pos` counting runes from 1 (the trailing-escape
// error counts the backslash's own position from 0); the first
// pattern is parsed first. Operands are checked in order first.
//
// The match walk is OPA's, quirks included: it is not symmetric,
// and a flagged set is not quite a regex repetition. Adjacent
// flagged sets with the same characters act as one. A `*` set may
// be passed over only at the start of its pattern, after an
// unflagged set, or beside a set with the same characters; a `*`
// set of the second pattern may be passed over only while the
// first pattern stands at an unflagged set that it starts with
// or that the `*` set intersects. Otherwise the walk consumes a
// character both head sets share, a flagged head staying for
// more or advancing, and both patterns must end together (so
// `a*` does not intersect the empty pattern, but the empty
// pattern intersects itself).

import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';

const MAX_RUNE = 0x10ffff;

// A parse failure in OPA's words (the header).
function invalid(pattern, pos, what) {
  return builtinError(
    'regex.globs_match',
    `input:${pattern}, pos:${pos}, ${what}: the input provided is invalid`,
  );
}

// Character ranges sorted and merged, so two sets with the same
// characters compare equal however they were written.
function normalize(ranges) {
  const sorted = [...ranges].sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  const out = [];
  for (const range of sorted) {
    const last = out[out.length - 1];
    if (last !== undefined && range[0] <= last[1] + 1) {
      last[1] = Math.max(last[1], range[1]);
    } else {
      out.push([...range]);
    }
  }
  return out;
}

const setKey = (ranges) => ranges.map((range) => range.join('-')).join(',');

// One set of a pattern: its normalized ranges, their key, and its
// flag ('' , '*' or '+').
function makeSet(ranges, any = false) {
  const normalized = normalize(ranges);
  return {
    ranges: normalized, key: any ? 'any' : setKey(normalized), flag: '', any,
  };
}

// The class opening at points[start] (a `[`): {set, next} with
// next just past the closing `]`, or the parse error OPA reports.
// A `-` between two characters is a range; a `-` anywhere else in
// the class, a range running backwards, and a class never closed
// are the errors, at the positions the header describes. A range
// whose unescaped end is the pattern's last rune is reported as
// a `-` with nothing after it, before any order check.
function parseClass(pattern, points, start) {
  const ranges = [];
  let i = start + 1;
  const readChar = () => {
    if (points[i] === '\\') {
      if (i + 1 >= points.length) {
        throw invalid(pattern, i, 'input ends with a \\ (escape) character');
      }
      const ch = points[i + 1];
      i += 2;
      return { ch, at: i - 1, escaped: true };
    }
    const ch = points[i];
    i += 1;
    return { ch, at: i - 1, escaped: false };
  };
  while (true) {
    if (i >= points.length) {
      throw invalid(pattern, points.length, 'found [ without matching ]');
    }
    if (points[i] === ']') return { set: makeSet(ranges), next: i + 1 };
    if (points[i] === '-') {
      throw invalid(
        pattern,
        i + 1,
        "range character '-' must be preceded by a Unicode character",
      );
    }
    const first = readChar();
    if (points[i] !== '-') {
      const cp = first.ch.codePointAt(0);
      ranges.push([cp, cp]);
      continue;
    }
    const dash = i;
    i += 1;
    if (i >= points.length || (points[i] === ']' && i + 1 >= points.length)) {
      throw invalid(
        pattern,
        dash + 1,
        "range character '-' must be followed by a Unicode character",
      );
    }
    if (points[i] === ']' || points[i] === '-') {
      throw invalid(
        pattern,
        i + 1,
        "range character '-' cannot be followed by a special symbol",
      );
    }
    const second = readChar();
    if (!second.escaped && i >= points.length) {
      throw invalid(
        pattern,
        dash + 1,
        "range character '-' must be followed by a Unicode character",
      );
    }
    const lo = first.ch.codePointAt(0);
    const hi = second.ch.codePointAt(0);
    if (hi < lo) {
      throw invalid(
        pattern,
        second.at + 1,
        `range is out of order: '${second.ch}' comes before '${first.ch}' in Unicode`,
      );
    }
    ranges.push([lo, hi]);
  }
}

// A pattern as its row of sets (the header), adjacent flagged
// sets with the same characters merged into one (flagged `+` when
// either is).
function parse(pattern) {
  const points = [...pattern];
  const sets = [];
  let i = 0;
  while (i < points.length) {
    const ch = points[i];
    if (ch === '*' || ch === '+') {
      const last = sets[sets.length - 1];
      if (last === undefined || last.flag !== '') {
        throw invalid(pattern, i + 1, `flag '${ch}' must be preceded by a non-flag`);
      }
      last.flag = ch;
      i += 1;
    } else if (ch === ']') {
      throw invalid(pattern, i + 1, "set-close ']' with no preceding '['");
    } else if (ch === '[') {
      const { set, next } = parseClass(pattern, points, i);
      sets.push(set);
      i = next;
    } else if (ch === '\\') {
      if (i + 1 >= points.length) {
        throw invalid(pattern, i, 'input ends with a \\ (escape) character');
      }
      const cp = points[i + 1].codePointAt(0);
      sets.push(makeSet([[cp, cp]]));
      i += 2;
    } else if (ch === '.') {
      sets.push(makeSet([[0, MAX_RUNE]], true));
      i += 1;
    } else {
      const cp = ch.codePointAt(0);
      sets.push(makeSet([[cp, cp]]));
      i += 1;
    }
  }
  const merged = [];
  for (const set of sets) {
    const last = merged[merged.length - 1];
    if (last !== undefined && last.key === set.key && last.flag !== '' && set.flag !== '') {
      if (set.flag === '+') last.flag = '+';
    } else {
      merged.push(set);
    }
  }
  return merged;
}

function intersects(a, b) {
  // A `.` set intersects even the empty set, as OPA's does; a
  // class that merely spans every character does not.
  if (a.any || b.any) return true;
  let i = 0;
  let j = 0;
  while (i < a.ranges.length && j < b.ranges.length) {
    if (a.ranges[i][1] < b.ranges[j][0]) i += 1;
    else if (b.ranges[j][1] < a.ranges[i][0]) j += 1;
    else return true;
  }
  return false;
}

// Whether the `*` set at `index` of `sets` may be passed over
// (the header): at the start, after an unflagged set, or beside
// a set with the same characters.
function passable(sets, index) {
  if (index === 0) return true;
  const before = sets[index - 1];
  const after = sets[index + 1];
  return before.flag === ''
    || before.key === sets[index].key
    || (after !== undefined && after.key === sets[index].key);
}

// The match walk of the header over the two rows of sets, from
// positions i and j, memoized on the pair.
function walk(a, b) {
  const memo = new Map();
  function match(i, j) {
    const key = `${i},${j}`;
    if (memo.has(key)) return memo.get(key);
    memo.set(key, false);
    const result = step(i, j);
    memo.set(key, result);
    return result;
  }
  function step(i, j) {
    if (i === a.length && j === b.length) return true;
    if (i === a.length || j === b.length) return false;
    const headA = a[i];
    const headB = b[j];
    const shared = intersects(headA, headB);
    if (headA.flag === '*' && passable(a, i) && match(i + 1, j)) return true;
    if (headA.flag === '' && headB.flag === '*' && passable(b, j)
      && (i === 0 || shared) && match(i, j + 1)) return true;
    if (!shared) return false;
    if (headA.flag !== '' && match(i, j + 1)) return true;
    if (headB.flag !== '' && match(i + 1, j)) return true;
    return match(i + 1, j + 1);
  }
  return match(0, 0);
}

defineBuiltin('regex.globs_match', {
  fn: ([first, second]) => {
    operandOf('regex.globs_match', 1, first, 'string');
    operandOf('regex.globs_match', 2, second, 'string');
    return walk(parse(first), parse(second));
  },
});
