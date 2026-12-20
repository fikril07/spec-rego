// L070-base64-hex: `base64.encode`, `base64.decode`,
// `base64.is_valid`, `base64url.encode`, `base64url.encode_no_pad`,
// `base64url.decode`, `hex.encode` and `hex.decode`. A string is its
// UTF-8 bytes: encoding reads those bytes, decoding writes them back
// as a string, with bytes that are not valid UTF-8 becoming the
// replacement character, as Go's JSON layer renders them. The plain
// base64 pair is Go's standard encoding, padding required on decode
// (newlines in the input are ignored, as Go's decoder ignores them);
// the url pair uses the URL-safe alphabet, and its decode accepts
// the input with or without padding. A decode that Go refuses is a
// builtin error in Go's words, naming the first bad input byte;
// `base64.is_valid` answers that same question as a boolean instead.
// Hex is lowercase on encode; decode accepts either case and refuses
// an odd length or a non-hex byte in Go's words.

import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { utf8Bytes, utf8String } from './base64-hex/utf8.js';

const STD = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';


function encodeBase64(bytes, alphabet, pad) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    out += alphabet[a >> 2];
    out += alphabet[((a & 3) << 4) | ((b ?? 0) >> 4)];
    out += b === undefined ? (pad ? '=' : '') : alphabet[((b & 15) << 2) | ((c ?? 0) >> 6)];
    out += c === undefined ? (pad ? '=' : '') : alphabet[c & 63];
  }
  return out;
}

// Go's decoder, quantum by quantum: carriage returns and newlines
// are skipped, padding must complete the final group of four and
// nothing but newlines may follow it, and the error names the
// input byte Go names -- the offending byte itself, the first pad
// of a group whose remaining pads are wrong, the byte just past
// the input when pads run out, and the group's start (counted
// back over any newlines inside it) when the input ends mid-group
// with no padding at all. Offsets are UTF-8 byte offsets.
function decodeBase64(name, s, alphabet) {
  const value = new Map([...alphabet].map((ch, i) => [ch.charCodeAt(0), i]));
  const input = utf8Bytes(s);
  const fail = (at) => {
    throw builtinError(name, `illegal base64 data at input byte ${at}`);
  };
  const bytes = [];
  let si = 0;
  for (;;) {
    const dbuf = [];
    let padAt = -1;
    while (dbuf.length < 4) {
      if (si >= input.length) {
        if (dbuf.length === 0) return bytes;
        fail(input.length - dbuf.length);
      }
      const x = input[si];
      si += 1;
      const v = value.get(x);
      if (v !== undefined) {
        dbuf.push(v);
      } else if (x === 0x3D) { // '='
        padAt = si - 1;
        break;
      } else if (x !== 0x0D && x !== 0x0A) {
        fail(si - 1);
      }
    }
    if (padAt === -1) {
      bytes.push(
        (dbuf[0] << 2) | (dbuf[1] >> 4),
        ((dbuf[1] & 15) << 4) | (dbuf[2] >> 2),
        ((dbuf[2] & 3) << 6) | dbuf[3],
      );
      continue;
    }
    if (dbuf.length < 2) fail(padAt);
    let pads = 4 - dbuf.length - 1;
    while (pads > 0) {
      if (si >= input.length) fail(input.length);
      const x = input[si];
      si += 1;
      if (x === 0x0D || x === 0x0A) continue;
      if (x !== 0x3D) fail(padAt);
      pads -= 1;
    }
    bytes.push((dbuf[0] << 2) | (dbuf[1] >> 4));
    if (dbuf.length === 3) {
      bytes.push(((dbuf[1] & 15) << 4) | (dbuf[2] >> 2));
    }
    while (si < input.length) {
      const x = input[si];
      if (x !== 0x0D && x !== 0x0A) fail(si);
      si += 1;
    }
    return bytes;
  }
}

function stringOperand(name, s) {
  operandOf(name, 1, s, 'string');
  return s;
}

function encoder(name, alphabet, pad) {
  return ([s]) => encodeBase64(utf8Bytes(stringOperand(name, s)), alphabet, pad);
}

function decoder(name, alphabet) {
  return ([s]) => utf8String(decodeBase64(name, stringOperand(name, s), alphabet));
}

defineBuiltin('base64.encode', { fn: encoder('base64.encode', STD, true) });
defineBuiltin('base64.decode', { fn: decoder('base64.decode', STD) });
defineBuiltin('base64url.encode', { fn: encoder('base64url.encode', URL, true) });
defineBuiltin('base64url.encode_no_pad', {
  fn: encoder('base64url.encode_no_pad', URL, false),
});
defineBuiltin('base64url.decode', {
  fn: ([s]) => {
    stringOperand('base64url.decode', s);
    let text = s;
    if (!text.endsWith('=')) {
      const rest = utf8Bytes(text).length % 4;
      if (rest === 1) {
        throw builtinError('base64url.decode', `illegal base64url string: ${s}`);
      }
      if (rest !== 0) text += '='.repeat(4 - rest);
    }
    return utf8String(decodeBase64('base64url.decode', text, URL));
  },
});

defineBuiltin('base64.is_valid', {
  fn: ([s]) => {
    stringOperand('base64.is_valid', s);
    try {
      decodeBase64('base64.is_valid', s, STD);
      return true;
    } catch {
      return false;
    }
  },
});

defineBuiltin('hex.encode', {
  fn: ([s]) => utf8Bytes(stringOperand('hex.encode', s))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join(''),
});

defineBuiltin('hex.decode', {
  fn: ([s]) => {
    stringOperand('hex.decode', s);
    const input = utf8Bytes(s);
    const digit = (byte) => {
      if (byte >= 0x30 && byte <= 0x39) return byte - 0x30;
      if (byte >= 0x61 && byte <= 0x66) return byte - 0x61 + 10;
      if (byte >= 0x41 && byte <= 0x46) return byte - 0x41 + 10;
      const code = byte.toString(16).toUpperCase().padStart(4, '0');
      // Go's %#U shows the byte as a quoted character when the
      // rune of that value is printable.
      const shown = (byte >= 0x20 && byte <= 0x7E)
        || (byte >= 0xA1 && byte !== 0xAD)
        ? ` '${String.fromCodePoint(byte)}'` : '';
      throw builtinError(
        'hex.decode',
        `encoding/hex: invalid byte: U+${code}${shown}`,
      );
    };
    const bytes = [];
    for (let i = 0; i < input.length; i += 2) {
      const hi = digit(input[i]);
      if (i + 1 >= input.length) {
        throw builtinError('hex.decode', 'encoding/hex: odd length hex string');
      }
      bytes.push((hi << 4) | digit(input[i + 1]));
    }
    return utf8String(bytes);
  },
});
