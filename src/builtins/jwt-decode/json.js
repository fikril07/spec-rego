// JSON text (as bytes, the way a JWT section decodes) to a Rego value,
// with OPA's json.unmarshal refusal messages. A number keeps its text, a
// repeated key keeps the last value, invalid UTF-8 in a string becomes
// one replacement character per byte, and a second value is refused.

import { RegoNumber } from '../../core/number.js';
import { arrayOf, objectOf } from '../../core/value.js';
const MAX_DEPTH = 10000;

const PRINTABLE = /^[\p{L}\p{M}\p{N}\p{P}\p{S}]$/u; // Go's printable runes

const fail = (message) => { throw new Error(message); };

/** Go's quoting of the character at `bytes[i]` for an error message. */
function quoteAt(bytes, i) {
  const b = bytes[i];
  const named = {
    0x07: '\\a', 0x08: '\\b', 0x09: '\\t', 0x0a: '\\n',
    0x0b: '\\v', 0x0c: '\\f', 0x0d: '\\r',
  };
  if (b === 0x27) return `'\\''`;
  if (named[b] !== undefined) return `'${named[b]}'`;
  const rune = readRune(bytes, i);
  if (rune !== null) {
    const ch = String.fromCodePoint(rune.cp);
    if (ch === ' ' || PRINTABLE.test(ch)) return `'${ch}'`;
    if (rune.cp >= 0x80) {
      const [mark, width] = rune.cp < 0x10000 ? ['u', 4] : ['U', 8];
      return `'\\${mark}${rune.cp.toString(16).padStart(width, '0')}'`;
    }
  }
  return `'\\x${b.toString(16).padStart(2, '0')}'`;
}

/** The valid UTF-8 rune at `bytes[i]` as {cp, width}, or null. */
function readRune(bytes, i) {
  const b = bytes[i];
  if (b < 0x80) return { cp: b, width: 1 };
  const width = b >= 0xc2 && b <= 0xdf ? 2
    : b >= 0xe0 && b <= 0xef ? 3
      : b >= 0xf0 && b <= 0xf4 ? 4 : 0;
  if (width === 0 || i + width > bytes.length) return null;
  let cp = b & (0x7f >> width);
  for (let k = 1; k < width; k += 1) {
    const cont = bytes[i + k];
    if (cont < 0x80 || cont > 0xbf) return null;
    cp = (cp << 6) | (cont & 0x3f);
  }
  const floor = [0, 0, 0x80, 0x800, 0x10000][width];
  if (cp < floor || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) return null;
  return { cp, width };
}

class Reader {
  constructor(bytes) {
    this.bytes = bytes;
    this.i = 0;
  }

  skipSpace() {
    while (this.i < this.bytes.length
      && [0x20, 0x09, 0x0a, 0x0d].includes(this.bytes[this.i])) this.i += 1;
  }

  /** The byte at the cursor, or -1 at the end. */
  peek() {
    return this.i < this.bytes.length ? this.bytes[this.i] : -1;
  }

  invalid(context) {
    fail(`invalid character ${quoteAt(this.bytes, this.i)} ${context}`);
  }

  string() {
    this.i += 1;
    let out = '';
    for (;;) {
      if (this.i >= this.bytes.length) fail('unexpected EOF');
      const b = this.bytes[this.i];
      if (b === 0x22) {
        this.i += 1;
        return out.toWellFormed();
      }
      if (b < 0x20) this.invalid('in string');
      if (b === 0x5c) {
        out += this.escape();
      } else {
        const rune = readRune(this.bytes, this.i);
        if (rune === null) {
          out += '�';
          this.i += 1;
        } else {
          out += String.fromCodePoint(rune.cp);
          this.i += rune.width;
        }
      }
    }
  }

  escape() {
    const simple = { 0x22: '"', 0x5c: '\\', 0x2f: '/', 0x62: '\b', 0x66: '\f', 0x6e: '\n', 0x72: '\r', 0x74: '\t' };
    this.i += 1;
    if (this.i >= this.bytes.length) fail('unexpected EOF');
    const b = this.bytes[this.i];
    if (simple[b] !== undefined) {
      this.i += 1;
      return simple[b];
    }
    if (b !== 0x75) {
      const shown = String.fromCharCode(...this.bytes.slice(this.i - 1, this.i + 1));
      fail(`invalid escape sequence \`${shown}\` in string`);
    }
    const digits = this.bytes.slice(this.i + 1, this.i + 5);
    if (digits.length < 4) fail('unexpected EOF');
    const hex = String.fromCharCode(...digits);
    if (!/^[0-9a-fA-F]{4}$/.test(hex)) {
      fail(`invalid escape sequence \`\\u${hex}\` in string`);
    }
    this.i += 5;
    return String.fromCharCode(Number.parseInt(hex, 16));
  }

  /** The digits a fraction or exponent owes the number, or a refusal. */
  owedDigits() {
    if (this.peek() < 0) fail('unexpected EOF');
    if (this.peek() < 0x30 || this.peek() > 0x39) this.invalid('in numeric literal');
    while (this.peek() >= 0x30 && this.peek() <= 0x39) this.i += 1;
  }

  number() {
    const start = this.i;
    if (this.peek() === 0x2d) this.i += 1;
    if (this.peek() === 0x30) {
      this.i += 1;
    } else if (this.peek() >= 0x31 && this.peek() <= 0x39) {
      while (this.peek() >= 0x30 && this.peek() <= 0x39) this.i += 1;
    } else if (this.peek() < 0) {
      fail('unexpected EOF');
    } else {
      this.invalid('in numeric literal');
    }
    if (this.peek() === 0x2e) {
      this.i += 1;
      this.owedDigits();
    }
    if (this.peek() === 0x65 || this.peek() === 0x45) {
      this.i += 1;
      if (this.peek() === 0x2b || this.peek() === 0x2d) this.i += 1;
      this.owedDigits();
    }
    let out = '';
    for (let at = start; at < this.i; at += 8192) {
      out += String.fromCharCode(...this.bytes.slice(at, Math.min(at + 8192, this.i)));
    }
    return out;
  }

  literal(word, value) {
    for (let k = 0; k < word.length; k += 1) {
      if (this.i >= this.bytes.length) fail('unexpected EOF');
      if (this.bytes[this.i] !== word.charCodeAt(k)) {
        fail(`invalid character ${quoteAt(this.bytes, this.i)} in literal ${word} `
          + `(expecting '${word[k]}')`);
      }
      this.i += 1;
    }
    return value;
  }

  /** A scalar at the cursor (string, number or literal). */
  scalar() {
    const b = this.peek();
    if (b === 0x22) return this.string();
    if (b === 0x2d || (b >= 0x30 && b <= 0x39)) return new RegoNumber(this.number());
    if (b === 0x74) return this.literal('true', true);
    if (b === 0x66) return this.literal('false', false);
    if (b === 0x6e) return this.literal('null', null);
    return this.invalid('looking for beginning of value');
  }

  /** The object key at the cursor, after its opening brace or comma. */
  objectKey(frame) {
    this.skipSpace();
    if (this.peek() < 0) fail('unexpected EOF');
    if (this.peek() !== 0x22) this.invalid('looking for beginning of object key string');
    frame.key = this.string();
    this.skipSpace();
    if (this.peek() < 0) fail('unexpected EOF');
    if (this.peek() !== 0x3a) this.invalid('after object key');
    this.i += 1;
  }

  /**
   * The container opening at the cursor: its empty value when it
   * closes at once, or the frame to fill otherwise.
   */
  openContainer(b, depth) {
    if (depth >= MAX_DEPTH) fail('exceeded max depth');
    this.i += 1;
    this.skipSpace();
    const closer = b === 0x5b ? 0x5d : 0x7d;
    if (this.peek() === closer) {
      this.i += 1;
      return { done: b === 0x5b ? arrayOf([]) : objectOf([]) };
    }
    const frame = b === 0x5b
      ? { array: true, items: [] }
      : { array: false, pairs: [], key: '' };
    if (!frame.array) this.objectKey(frame);
    return { frame };
  }

  /**
   * Hand a completed value to its enclosing containers. Answers
   * {done} when the outermost value is complete, or null when a
   * comma asks for the next element or member.
   */
  closeContainers(stack, initial) {
    let done = initial;
    for (;;) {
      if (stack.length === 0) return { done };
      const top = stack[stack.length - 1];
      if (top.array) top.items.push(done);
      else top.pairs.push([top.key, done]);
      this.skipSpace();
      const next = this.peek();
      if (next < 0) fail('unexpected EOF');
      if (next === 0x2c) {
        this.i += 1;
        if (!top.array) this.objectKey(top);
        return null;
      }
      const closer = top.array ? 0x5d : 0x7d;
      if (next !== closer) {
        this.invalid(top.array ? 'after array element' : 'after object key:value pair');
      }
      this.i += 1;
      stack.pop();
      done = top.array ? arrayOf(top.items) : objectOf(top.pairs);
    }
  }

  /** One whole JSON value at the cursor, containers included. */
  value() {
    const stack = [];
    for (;;) {
      this.skipSpace();
      const b = this.peek();
      let done;
      if (b < 0) {
        fail(stack.length === 0 ? 'EOF' : 'unexpected EOF');
      } else if (b === 0x5b || b === 0x7b) {
        const opened = this.openContainer(b, stack.length);
        if (opened.frame !== undefined) {
          stack.push(opened.frame);
          continue;
        }
        done = opened.done;
      } else {
        done = this.scalar();
      }
      const closed = this.closeContainers(stack, done);
      if (closed !== null) return closed.done;
    }
  }

  /** OPA's check for a second value trailing the first. */
  trailing() {
    this.skipSpace();
    const b = this.peek();
    if (b < 0) return;
    let shown;
    if (b === 0x7b || b === 0x5b) {
      shown = String.fromCharCode(b);
    } else if (b === 0x22) {
      shown = this.string();
    } else if (b === 0x2d || (b >= 0x30 && b <= 0x39)) {
      shown = this.number();
    } else if (b === 0x74 || b === 0x66) {
      shown = `%!s(bool=${this.literal(b === 0x74 ? 'true' : 'false', b === 0x74)})`;
    } else if (b === 0x6e) {
      this.literal('null', null);
      return;
    } else {
      this.invalid('looking for beginning of value');
    }
    fail(`error: invalid character '${shown}' after top-level value`);
  }
}

/**
 * The Rego value of the JSON text in `bytes`. Throws an Error whose
 * message is OPA's refusal, without any prefix.
 */
export function parseJsonBytes(bytes) {
  const reader = new Reader(bytes);
  const value = reader.value();
  reader.trailing();
  return value;
}
