// L071-urlquery: Go's net/url query escaping, as
// `urlquery.encode`, `urlquery.decode`, `urlquery.encode_object`
// and `urlquery.decode_object`. Encoding keeps the unreserved
// letters, digits and `-_.~`, writes a space as `+`, and escapes
// every other UTF-8 byte as `%XX`. Decoding reverses that; a `%`
// not followed by two hex digits is a builtin error in Go's words
// (`invalid URL escape "%zz"`), and bytes that are not valid UTF-8
// read back as U+FFFD, one per byte. An object encodes with its
// keys sorted, a value that is an array or a set repeating the
// key; a query string decodes to an object of value arrays, a
// bare key holding one empty string, and a semicolon anywhere in
// it is Go's `invalid semicolon separator in query` error.

import { builtinError, operandError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { compareStrings, isArray, isObject, isSet, objectOf } from '../core/value.js';

const HEX = '0123456789ABCDEF';

function utf8Bytes(text) {
  const bytes = [];
  for (const ch of text) {
    let cp = ch.codePointAt(0);
    if (cp >= 0xD800 && cp <= 0xDFFF) cp = 0xFFFD;
    if (cp < 0x80) {
      bytes.push(cp);
    } else if (cp < 0x800) {
      bytes.push(0xC0 | (cp >> 6), 0x80 | (cp & 0x3F));
    } else if (cp < 0x10000) {
      bytes.push(0xE0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3F), 0x80 | (cp & 0x3F));
    } else {
      bytes.push(
        0xF0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3F),
        0x80 | ((cp >> 6) & 0x3F), 0x80 | (cp & 0x3F),
      );
    }
  }
  return bytes;
}

// One valid UTF-8 sequence at `at`, as [codePoint, length], or null.
function utf8Sequence(bytes, at) {
  const first = bytes[at];
  const length = first >= 0xF0 ? 4 : first >= 0xE0 ? 3 : first >= 0xC2 ? 2 : 0;
  if (length === 0 || at + length > bytes.length) return null;
  let cp = first & (0x7F >> length);
  for (let k = 1; k < length; k += 1) {
    if ((bytes[at + k] & 0xC0) !== 0x80) return null;
    cp = (cp << 6) | (bytes[at + k] & 0x3F);
  }
  const floor = [0, 0, 0x80, 0x800, 0x10000][length];
  if (cp < floor || cp > 0x10FFFF || (cp >= 0xD800 && cp <= 0xDFFF)) return null;
  return [cp, length];
}

function utf8String(bytes) {
  let out = '';
  for (let at = 0; at < bytes.length;) {
    if (bytes[at] < 0x80) {
      out += String.fromCodePoint(bytes[at]);
      at += 1;
      continue;
    }
    const sequence = utf8Sequence(bytes, at);
    if (sequence === null) {
      out += '�';
      at += 1;
    } else {
      out += String.fromCodePoint(sequence[0]);
      at += sequence[1];
    }
  }
  return out;
}

const unreserved = (byte) => (byte >= 0x41 && byte <= 0x5A)
  || (byte >= 0x61 && byte <= 0x7A) || (byte >= 0x30 && byte <= 0x39)
  || byte === 0x2D || byte === 0x5F || byte === 0x2E || byte === 0x7E;

function queryEscape(text) {
  let out = '';
  for (const byte of utf8Bytes(text)) {
    if (unreserved(byte)) out += String.fromCodePoint(byte);
    else if (byte === 0x20) out += '+';
    else out += `%${HEX[byte >> 4]}${HEX[byte & 0xF]}`;
  }
  return out;
}

// Go's %q quoting of the offending escape bytes, for the error
// message: a valid UTF-8 sequence stands, a stray byte is \xNN.
function goQuoteBytes(bytes) {
  let out = '"';
  for (let at = 0; at < bytes.length;) {
    const byte = bytes[at];
    if (byte === 0x22 || byte === 0x5C) {
      out += `\\${String.fromCodePoint(byte)}`;
      at += 1;
      continue;
    }
    const sequence = byte < 0x80 ? [byte, 1] : utf8Sequence(bytes, at);
    if (sequence !== null && byte >= 0x20 && byte !== 0x7F) {
      out += String.fromCodePoint(sequence[0]);
      at += sequence[1];
    } else {
      out += `\\x${byte.toString(16).padStart(2, '0')}`;
      at += 1;
    }
  }
  return `${out}"`;
}

function queryUnescape(name, text) {
  const input = utf8Bytes(text);
  const bytes = [];
  for (let at = 0; at < input.length; at += 1) {
    const byte = input[at];
    if (byte === 0x2B) {
      bytes.push(0x20);
    } else if (byte === 0x25) {
      const pair = input.slice(at + 1, at + 3);
      const hex = pair.map((b) => String.fromCodePoint(b)).join('');
      if (pair.length < 2 || !/^[0-9A-Fa-f]{2}$/.test(hex)) {
        throw builtinError(
          name, `invalid URL escape ${goQuoteBytes([0x25, ...pair])}`,
        );
      }
      bytes.push(parseInt(hex, 16));
      at += 2;
    } else {
      bytes.push(byte);
    }
  }
  return utf8String(bytes);
}

function encodeObject(value) {
  if (!isObject(value)) operandOf('urlquery.encode_object', 1, value, 'object');
  const entries = [...value.entries()].sort((a, b) => compareStrings(
    typeof a[0] === 'string' ? a[0] : '',
    typeof b[0] === 'string' ? b[0] : '',
  ));
  const pairs = [];
  for (const [key, item] of entries) {
    const values = typeof item === 'string' ? [item]
      : isArray(item) || isSet(item) ? [...item] : null;
    if (typeof key !== 'string' || values === null
      || values.some((entry) => typeof entry !== 'string')) {
      throw operandError(
        'urlquery.encode_object', 1,
        'values must be string, array[string], or set[string]',
      );
    }
    for (const entry of values) {
      pairs.push(`${queryEscape(key)}=${queryEscape(entry)}`);
    }
  }
  return pairs.join('&');
}

function decodeObject(text) {
  if (text.includes(';')) {
    throw builtinError(
      'urlquery.decode_object', 'invalid semicolon separator in query',
    );
  }
  const values = new Map();
  for (const part of text.split('&')) {
    if (part === '') continue;
    const eq = part.indexOf('=');
    const rawKey = eq === -1 ? part : part.slice(0, eq);
    const rawValue = eq === -1 ? '' : part.slice(eq + 1);
    const key = queryUnescape('urlquery.decode_object', rawKey);
    const entry = queryUnescape('urlquery.decode_object', rawValue);
    if (!values.has(key)) values.set(key, []);
    values.get(key).push(entry);
  }
  return objectOf([...values.entries()]);
}

defineBuiltin('urlquery.encode', {
  fn: ([text]) => queryEscape(operandOf('urlquery.encode', 1, text, 'string')),
});

defineBuiltin('urlquery.decode', {
  fn: ([text]) => queryUnescape(
    'urlquery.decode', operandOf('urlquery.decode', 1, text, 'string'),
  ),
});

defineBuiltin('urlquery.encode_object', {
  fn: ([value]) => encodeObject(value),
});

defineBuiltin('urlquery.decode_object', {
  fn: ([text]) => decodeObject(
    operandOf('urlquery.decode_object', 1, text, 'string'),
  ),
});
