// L065-json-marshal: json.marshal, OPA's encoding of a value as JSON text.
//
// The encoding is Go's, as OPA v1.23.0 writes it: a number keeps its own text
// (1.0, 1E+06 and a 30-digit integer all stand as written), a set becomes an
// array of its elements in compare() order, and an object's keys become
// strings -- a string key itself, a number, boolean or null key its text, and
// a composite key its own compact encoding -- after which the entries stand
// in byte order of those key strings, a later entry in compare() order
// winning when two keys encode to the same string. Strings escape as Go's
// encoder does, HTML characters included: <, > and & become \\u003c,
// \\u003e and \\u0026, U+2028 and U+2029 are escaped, \b \t \n \f \r keep their short forms,
// every other control character is \u00XX, and a lone surrogate reads as
// U+FFFD. The walk is iterative, so a deeply nested value does not run out
// of call stack.

import { RegoNumber } from '../core/number.js';
import { defineBuiltin } from '../core/registry.js';
import { RegoObject, RegoSet, compareStrings } from '../core/value.js';

const SHORT_ESCAPES = {
  0x08: '\\b',
  0x09: '\\t',
  0x0a: '\\n',
  0x0c: '\\f',
  0x0d: '\\r',
  0x22: '\\"',
  0x26: '\\u0026',
  0x3c: '\\u003c',
  0x3e: '\\u003e',
  0x5c: '\\\\',
};

const hex4 = (code) => `\\u${code.toString(16).padStart(4, '0')}`;

/** `s` as a JSON string literal, escaped the way Go's encoder escapes it. */
function quoted(s) {
  let out = '"';
  for (let i = 0; i < s.length; i += 1) {
    const code = s.charCodeAt(i);
    const short = SHORT_ESCAPES[code];
    if (short !== undefined) {
      out += short;
    } else if (code < 0x20 || code === 0x2028 || code === 0x2029) {
      out += hex4(code);
    } else if (code >= 0xd800 && code <= 0xdbff) {
      const next = s.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        out += s[i] + s[i + 1];
        i += 1;
      } else {
        out += '\\ufffd';
      }
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      out += '\\ufffd';
    } else {
      out += s[i];
    }
  }
  return `${out}"`;
}

/** The string an object key encodes to: itself, its text, or its own encoding. */
function keyString(key) {
  if (typeof key === 'string') return key;
  if (key instanceof RegoNumber) return key.text;
  if (key === null || key === true || key === false) return String(key);
  return encode(key);
}

/** An object's [key string, value] entries in key-string byte order. */
function entriesOf(obj) {
  const byKey = new Map();
  for (const [key, value] of obj.entries()) byKey.set(keyString(key), value);
  return [...byKey.entries()].sort((a, b) => compareStrings(a[0], b[0]));
}

/**
 * Pushes a non-empty container's pieces so they pop in written order: the
 * opening bracket, each item (an object item preceded by its quoted key),
 * and the closing bracket. `items` holds [key string or null, value] pairs.
 */
function pushContainer(stack, items, open, close) {
  stack.push(close);
  for (let i = items.length - 1; i >= 0; i -= 1) {
    stack.push({ value: items[i][1] });
    if (items[i][0] !== null) stack.push(`${quoted(items[i][0])}:`);
    if (i > 0) stack.push(',');
  }
  stack.push(open);
}

/** The compact JSON text of `root`. */
function encode(root) {
  const parts = [];
  const stack = [{ value: root }];
  while (stack.length > 0) {
    const item = stack.pop();
    if (typeof item === 'string') {
      parts.push(item);
      continue;
    }
    const value = item.value;
    if (value === null || value === true || value === false) {
      parts.push(String(value));
    } else if (typeof value === 'string') {
      parts.push(quoted(value));
    } else if (value instanceof RegoNumber) {
      parts.push(value.text);
    } else if (Array.isArray(value) || value instanceof RegoSet) {
      const items = (Array.isArray(value) ? value : value.values()).map((v) => [null, v]);
      if (items.length === 0) parts.push('[]');
      else pushContainer(stack, items, '[', ']');
    } else if (value instanceof RegoObject) {
      const items = entriesOf(value);
      if (items.length === 0) parts.push('{}');
      else pushContainer(stack, items, '{', '}');
    }
  }
  return parts.join('');
}

defineBuiltin('json.marshal', { fn: ([value]) => encode(value) });
