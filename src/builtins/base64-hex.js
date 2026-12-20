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

// Go's decoder: carriage returns and newlines are skipped, padding
// must complete the final group of four, and the error names the
// first offending input byte. `padRequired` false also accepts a
// final group of two or three characters with no padding.
function decodeBase64(name, s, alphabet, padRequired) {
  const value = new Map([...alphabet].map((ch, i) => [ch, i]));
  const clean = [];
  for (let i = 0; i < s.length; i += 1) {
    if (s[i] !== '\r' && s[i] !== '\n') clean.push([s[i], i]);
  }
  const fail = (at) => {
    throw builtinError(name, `illegal base64 data at input byte ${at}`);
  };
  const bytes = [];
  let i = 0;
  while (i < clean.length) {
    const group = clean.slice(i, i + 4);
    const chars = group.map(([ch]) => ch);
    const pads = chars.filter((ch) => ch === '=').length;
    const last = i + 4 >= clean.length;
    if (group.length < 4 && (padRequired || group.length < 2)) {
      fail(group[0][1]);
    }
    if (pads > 0 && (!last || group.length < 4 || pads > 2
      || chars.indexOf('=') < 4 - pads)) {
      fail(group[chars.indexOf('=')][1]);
    }
    const nums = group.map(([ch, at]) => {
      if (ch === '=') return 0;
      const v = value.get(ch);
      if (v === undefined) fail(at);
      return v;
    });
    while (nums.length < 4) nums.push(0);
    bytes.push((nums[0] << 2) | (nums[1] >> 4));
    if (chars.length > 2 && chars[2] !== '=') {
      bytes.push(((nums[1] & 15) << 4) | (nums[2] >> 2));
    }
    if (chars.length > 3 && chars[3] !== '=') {
      bytes.push(((nums[2] & 3) << 6) | nums[3]);
    }
    i += 4;
  }
  return bytes;
}

function stringOperand(name, s) {
  operandOf(name, 1, s, 'string');
  return s;
}

function encoder(name, alphabet, pad) {
  return ([s]) => encodeBase64(utf8Bytes(stringOperand(name, s)), alphabet, pad);
}

function decoder(name, alphabet, padRequired) {
  return ([s]) => utf8String(
    decodeBase64(name, stringOperand(name, s), alphabet, padRequired),
  );
}

defineBuiltin('base64.encode', { fn: encoder('base64.encode', STD, true) });
defineBuiltin('base64.decode', { fn: decoder('base64.decode', STD, true) });
defineBuiltin('base64url.encode', { fn: encoder('base64url.encode', URL, true) });
defineBuiltin('base64url.encode_no_pad', {
  fn: encoder('base64url.encode_no_pad', URL, false),
});
defineBuiltin('base64url.decode', {
  fn: ([s]) => {
    stringOperand('base64url.decode', s);
    if (/^[A-Za-z0-9_\-=\r\n]*$/.test(s)
      && (/[\r\n]/.test(s) || s.length % 4 === 1)) {
      throw builtinError('base64url.decode', `illegal base64url string: ${s}`);
    }
    return utf8String(decodeBase64('base64url.decode', s, URL, false));
  },
});

defineBuiltin('base64.is_valid', {
  fn: ([s]) => {
    stringOperand('base64.is_valid', s);
    try {
      decodeBase64('base64.is_valid', s, STD, true);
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
    const bytes = [];
    for (let i = 0; i < s.length; i += 2) {
      const pair = s.slice(i, i + 2);
      for (const ch of pair) {
        if (!/[0-9a-fA-F]/.test(ch)) {
          const code = ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0');
          const shown = ch >= ' ' && ch !== '\u007f' ? ` '${ch}'` : '';
          throw builtinError(
            'hex.decode',
            `encoding/hex: invalid byte: U+${code}${shown}`,
          );
        }
      }
      if (pair.length < 2) {
        throw builtinError('hex.decode', 'encoding/hex: odd length hex string');
      }
      bytes.push(Number.parseInt(pair, 16));
    }
    return utf8String(bytes);
  },
});
