// L066-json-marshal-options: json.marshal_with_options, json.marshal with a
// pretty-printing options object.
//
// The value encodes exactly as json.marshal encodes it (Go's encoding, as
// OPA v1.23.0 writes it): a number keeps its own text, a set becomes an
// array in compare() order, an object's keys become strings -- a composite
// key its own compact encoding -- and the entries stand in byte order of
// those key strings, a later entry in compare() order winning a collision,
// and strings escape with Go's HTML escaping. The options object decides
// the layout: "pretty" defaults to true exactly when "prefix" or "indent"
// is present, "indent" defaults to a tab and "prefix" to nothing; a pretty
// encoding puts the prefix at the head of every line and one indent per
// nesting level, an empty container stays inline, and a compact encoding
// ignores prefix and indent altogether. OPA checks the options in its own
// order -- the indent cast, the prefix cast, the pretty cast, then every
// key in compare() order, refusing a non-string key and an unknown key in
// its own words. The walk is iterative, so a deeply nested value does not
// run out of call stack.

import { RegoNumber } from '../core/number.js';
import { operandError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { quote, textOf } from '../core/text.js';
import { RegoObject, RegoSet, compareStrings, typeName } from '../core/value.js';

const NAME = 'json.marshal_with_options';
const KNOWN_KEYS = new Set(['indent', 'prefix', 'pretty']);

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

/** The string an object key encodes to: itself, its text, or its compact encoding. */
function keyString(key) {
  if (typeof key === 'string') return key;
  if (key instanceof RegoNumber) return key.text;
  if (key === null || key === true || key === false) return String(key);
  return encode(key, null);
}

/** An object's [key string, value] entries in key-string byte order. */
function entriesOf(obj) {
  const byKey = new Map();
  for (const [key, value] of obj.entries()) byKey.set(keyString(key), value);
  return [...byKey.entries()].sort((a, b) => compareStrings(a[0], b[0]));
}

/**
 * Pushes a non-empty container's pieces so they pop in written order. With a
 * layout ({prefix, indent}) each item starts a line of prefix plus one
 * indent per level and the closing bracket a line of its own; without one
 * the pieces are compact. `items` holds [key string or null, value] pairs.
 */
function pushContainer(stack, items, open, close, depth, layout) {
  const line = (levels) => `\n${layout.prefix}${layout.indent.repeat(levels)}`;
  stack.push(layout === null ? close : `${line(depth)}${close}`);
  for (let i = items.length - 1; i >= 0; i -= 1) {
    stack.push({ value: items[i][1], depth: depth + 1 });
    if (items[i][0] !== null) stack.push(`${quoted(items[i][0])}:${layout === null ? '' : ' '}`);
    if (i > 0) stack.push(layout === null ? ',' : `,${line(depth + 1)}`);
  }
  stack.push(layout === null ? open : `${open}${line(depth + 1)}`);
}

/** The JSON text of `root`: pretty under `layout`, compact when it is null. */
function encode(root, layout) {
  const parts = layout === null ? [] : [layout.prefix];
  const stack = [{ value: root, depth: 0 }];
  while (stack.length > 0) {
    const item = stack.pop();
    if (typeof item === 'string') {
      parts.push(item);
      continue;
    }
    const { value, depth } = item;
    if (value === null || value === true || value === false) {
      parts.push(String(value));
    } else if (typeof value === 'string') {
      parts.push(quoted(value));
    } else if (value instanceof RegoNumber) {
      parts.push(value.text);
    } else if (Array.isArray(value) || value instanceof RegoSet) {
      const items = (Array.isArray(value) ? value : value.values()).map((v) => [null, v]);
      if (items.length === 0) parts.push('[]');
      else pushContainer(stack, items, '[', ']', depth, layout);
    } else if (value instanceof RegoObject) {
      const items = entriesOf(value);
      if (items.length === 0) parts.push('{}');
      else pushContainer(stack, items, '{', '}', depth, layout);
    }
  }
  return parts.join('');
}

/** The string option `key`, or undefined; a present non-string is OPA's cast error. */
function stringOption(options, key) {
  const value = options.get(key);
  if (value === undefined) return undefined;
  if (typeof value !== 'string') {
    const cast = `operand 0 must be string but got ${typeName(value)}`;
    throw operandError(NAME, 2, `key ${quote(key)} failed cast to string: ${cast}`);
  }
  return value;
}

/** The layout the options object asks for, checked in OPA's own order. */
function layoutOf(options) {
  operandOf(NAME, 2, options, 'object');
  const indent = stringOption(options, 'indent');
  const prefix = stringOption(options, 'prefix');
  const pretty = options.get('pretty');
  if (pretty !== undefined && pretty !== true && pretty !== false) {
    throw operandError(NAME, 2, `key ${quote('pretty')} failed cast to bool`);
  }
  options.entries().forEach(([key], index) => {
    if (typeof key !== 'string') {
      const cast = `operand ${index} must be string but got ${typeName(key)}`;
      throw operandError(NAME, 2, `failed to stringify key ${textOf(key)} at index ${index}: ${cast}`);
    }
    if (!KNOWN_KEYS.has(key)) {
      throw operandError(NAME, 2, `object contained unknown key ${quote(key)}`);
    }
  });
  const isPretty = pretty ?? (indent !== undefined || prefix !== undefined);
  if (!isPretty) return null;
  return { prefix: prefix ?? '', indent: indent ?? '\t' };
}

defineBuiltin(NAME, { fn: ([value, options]) => encode(value, layoutOf(options)) });
