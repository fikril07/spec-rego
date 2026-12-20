// L073-re2 parser: Go's regexp syntax (RE2, Perl character classes)
// into a small AST, with Go's own parse-error words. The expression
// quoted in an error is the one Go's syntax parser quotes: the whole
// pattern for a missing or unexpected `)`, the class from its `[`
// for a missing `]`, the operator for a repetition error, and so on.
// A counted repetition may not multiply a counted repetition inside
// it past 1000: `(a{100}){100}` is an invalid repeat count, while
// `(a{100}){10}` and `(a*){1000}` are fine.

import { characterClass, escapeAtom } from './escape.js';
import { MAX_REPEAT, concatOf, fail, literal, node } from './syntax.js';

class Parser {
  constructor(pattern) {
    this.pattern = pattern;
    this.points = [...pattern];
    this.i = 0;
    this.groups = 0;
    this.names = [null];
    this.flags = { i: false, m: false, s: false, U: false };
  }

  peek(ahead = 0) {
    return this.points[this.i + ahead];
  }

  text(from, to = this.i) {
    return this.points.slice(from, to).join('');
  }

  parse() {
    const ast = this.alternation();
    if (this.i < this.points.length) fail('unexpected )', this.pattern);
    return { ast, groupCount: this.groups, groupNames: this.names };
  }

  alternation() {
    const branches = [this.concatenation()];
    while (this.peek() === '|') {
      this.i += 1;
      branches.push(this.concatenation());
    }
    if (branches.length === 1) return branches[0];
    return node('alt', {
      branches, factor: Math.max(...branches.map((branch) => branch.factor)),
    });
  }

  // A repeat operator at the cursor, as {min, max, text}, or null
  // when the cursor is not at one. A `{` that is not a counted
  // repetition is a literal; one that is, with counts Go refuses,
  // is an error here whether or not an atom precedes it.
  repeatOperator() {
    const ch = this.peek();
    if (ch === '*') return { min: 0, max: -1, text: '*' };
    if (ch === '+') return { min: 1, max: -1, text: '+' };
    if (ch === '?') return { min: 0, max: 1, text: '?' };
    if (ch !== '{') return null;
    const match = /^\{(\d+)(,(\d*))?\}/.exec(this.text(this.i, this.points.length));
    if (match === null) return null;
    const min = Number(match[1]);
    const max = match[2] === undefined ? min : (match[3] === '' ? -1 : Number(match[3]));
    if (min > MAX_REPEAT || max > MAX_REPEAT || (max !== -1 && max < min)) {
      fail('invalid repeat count', match[0]);
    }
    return { min, max, text: match[0], counted: true };
  }

  concatenation() {
    const items = [];
    while (this.i < this.points.length && this.peek() !== '|' && this.peek() !== ')') {
      const operator = this.repeatOperator();
      if (operator !== null) {
        const lazy = this.peek([...operator.text].length) === '?' ? '?' : '';
        fail('missing argument to repetition operator', operator.text + lazy);
      }
      const atom = this.atom();
      if (atom === null) continue; // a (?flags) directive
      items.push(this.repeated(atom));
    }
    return concatOf(items);
  }

  repeated(atom) {
    const operator = this.repeatOperator();
    if (operator === null) return atom;
    this.i += [...operator.text].length;
    let greedy = !this.flags.U;
    let written = operator.text;
    if (this.peek() === '?') {
      this.i += 1;
      greedy = !greedy;
      written += '?';
    }
    const nested = this.repeatOperator();
    if (nested !== null) {
      const lazy = this.peek([...nested.text].length) === '?' ? '?' : '';
      fail('invalid nested repetition operator', written + nested.text + lazy);
    }
    // A repetition binds the last character of a \Q...\E quote.
    let head = null;
    let target = atom;
    if (atom.quoted && atom.items.length > 1) {
      head = concatOf(atom.items.slice(0, -1));
      target = atom.items[atom.items.length - 1];
    }
    const factor = operator.counted
      ? target.factor * (operator.max === -1 ? 1 : operator.max)
      : target.factor;
    if (factor > MAX_REPEAT) fail('invalid repeat count', operator.text);
    const repeat = node('repeat', {
      child: target, min: operator.min, max: operator.max, greedy, factor,
    });
    return head === null ? repeat : concatOf([head, repeat]);
  }

  atom() {
    const ch = this.peek();
    if (ch === '(') return this.group();
    if (ch === '[') return characterClass(this);
    if (ch === '.') {
      this.i += 1;
      const dotAll = this.flags.s;
      return node('char', { test: (cp) => dotAll || cp !== 0x0A });
    }
    if (ch === '^' || ch === '$') {
      this.i += 1;
      const kind = ch === '^'
        ? (this.flags.m ? 'beginLine' : 'beginText')
        : (this.flags.m ? 'endLine' : 'endText');
      return node('assert', { kind });
    }
    if (ch === '\\') return escapeAtom(this);
    this.i += 1;
    return literal(ch.codePointAt(0), this.flags);
  }

  group() {
    const start = this.i;
    this.i += 1;
    if (this.peek() !== '?') return this.capture(start, null);
    const after = this.peek(1);
    if (after === ':') {
      this.i += 2;
      return this.scoped(this.flags);
    }
    if (after === 'P' && this.peek(2) === '<') return this.namedCapture(start, 3);
    if (after === '<' && this.peek(2) !== undefined) return this.namedCapture(start, 2);
    return this.perlGroup(start);
  }

  capture(_start, name) {
    this.groups += 1;
    const index = this.groups;
    this.names.push(name);
    const inner = this.scoped(this.flags);
    return node('capture', { index, child: inner, factor: inner.factor });
  }

  // The body of a group under `flags`, through its closing `)`.
  scoped(flags) {
    const saved = this.flags;
    this.flags = { ...flags };
    const inner = this.alternation();
    if (this.peek() !== ')') fail('missing closing )', this.pattern);
    this.i += 1;
    this.flags = saved;
    return inner;
  }

  namedCapture(start, prefix) {
    const rest = this.text(start, this.points.length);
    const close = rest.indexOf('>');
    if (close === -1) {
      if (rest.length === prefix + 1) {
        fail('invalid or unsupported Perl syntax', rest.slice(0, prefix));
      }
      fail('invalid named capture', rest);
    }
    const name = [...rest].slice(prefix + 1, close).join('');
    if (!/^[A-Za-z0-9_]+$/.test(name)) {
      fail('invalid named capture', [...rest].slice(0, close + 1).join(''));
    }
    this.i = start + close + 1;
    return this.capture(start, name);
  }

  perlGroup(start) {
    let j = start + 2;
    const set = [];
    while (this.points[j] !== undefined && 'imsU'.includes(this.points[j])) set.push(this.points[j++]);
    const clear = [];
    let dashed = false;
    if (this.points[j] === '-') {
      dashed = true;
      j += 1;
      while (this.points[j] !== undefined && 'imsU'.includes(this.points[j])) clear.push(this.points[j++]);
    }
    const end = this.points[j];
    const valid = (end === ')' || end === ':')
      && (set.length + clear.length > 0 || (end === ')' && !dashed))
      && (!dashed || clear.length > 0);
    if (!valid) {
      const expr = this.text(start, Math.min(j + 1, this.points.length));
      fail('invalid or unsupported Perl syntax', expr);
    }
    const flags = { ...this.flags };
    for (const flag of set) flags[flag] = true;
    for (const flag of clear) flags[flag] = false;
    this.i = j + 1;
    if (end === ')') {
      this.flags = flags;
      return null;
    }
    return this.scoped(flags);
  }
}

/** Parses `pattern`; throws an Error in Go's parse-error words. */
export function parsePattern(pattern) {
  return new Parser(pattern).parse();
}
