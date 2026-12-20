// The text pieces of Go's net/url.Parse (see parse.js): Go's %q
// quoting for error messages, UTF-8 encoding and decoding (an
// invalid byte or a lone surrogate becomes U+FFFD, as Go's string
// conversion does), percent-unescaping, and the path escaping Go
// would write itself.

/** Go's %q quoting of a string. */
export function goQuote(s) {
  const named = {
    '\x07': '\\a', '\b': '\\b', '\f': '\\f', '\n': '\\n',
    '\r': '\\r', '\t': '\\t', '\v': '\\v', '"': '\\"', '\\': '\\\\',
  };
  let out = '"';
  for (const ch of s) {
    const cp = ch.codePointAt(0);
    if (named[ch] !== undefined) out += named[ch];
    else if (cp < 32 || cp === 127) out += `\\x${cp.toString(16).padStart(2, '0')}`;
    else if (cp === 0x2028 || cp === 0x2029 || cp === 0xfeff) {
      out += `\\u${cp.toString(16).padStart(4, '0')}`;
    } else out += ch;
  }
  return `${out}"`;
}

export function utf8Bytes(s) {
  const bytes = [];
  for (const ch of s) {
    let cp = ch.codePointAt(0);
    if (cp >= 0xd800 && cp <= 0xdfff) cp = 0xfffd;
    if (cp < 128) bytes.push(cp);
    else if (cp < 2048) bytes.push(192 | (cp >> 6), 128 | (cp & 63));
    else if (cp < 65536) {
      bytes.push(224 | (cp >> 12), 128 | ((cp >> 6) & 63), 128 | (cp & 63));
    } else {
      bytes.push(
        240 | (cp >> 18), 128 | ((cp >> 12) & 63),
        128 | ((cp >> 6) & 63), 128 | (cp & 63),
      );
    }
  }
  return bytes;
}

export function utf8String(bytes) {
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b = bytes[i];
    let cp = null;
    let len = 0;
    if (b < 128) { cp = b; len = 1; }
    else if (b >= 194 && b <= 223) { cp = b & 31; len = 2; }
    else if (b >= 224 && b <= 239) { cp = b & 15; len = 3; }
    else if (b >= 240 && b <= 244) { cp = b & 7; len = 4; }
    if (cp !== null && i + len <= bytes.length) {
      for (let j = 1; j < len; j += 1) {
        const c = bytes[i + j];
        if (c < 128 || c > 191) { cp = null; break; }
        cp = cp * 64 + (c & 63);
      }
      const min = [0, 0, 128, 2048, 65536][len];
      if (cp !== null && (cp < min || cp > 0x10ffff
        || (cp >= 0xd800 && cp <= 0xdfff))) cp = null;
    } else cp = null;
    if (cp === null) {
      out += '\ufffd';
      i += 1;
    } else {
      out += String.fromCodePoint(cp);
      i += len;
    }
  }
  return out;
}

const HEX = '0123456789abcdefABCDEF';
const unhex = (ch) => parseInt(ch, 16);

// Percent-decode to bytes. `mode` is Go's unescape mode: host
// refuses escapes of ASCII bytes, zone refuses an escaped slash.
export function unescape(s, mode) {
  const bytes = [];
  for (let i = 0; i < s.length; i += 1) {
    if (s[i] === '%') {
      const esc = s.slice(i, i + 3);
      if (esc.length < 3 || !HEX.includes(esc[1]) || !HEX.includes(esc[2])) {
        throw new Error(`invalid URL escape ${goQuote(esc)}`);
      }
      const byte = unhex(esc[1]) * 16 + unhex(esc[2]);
      if ((mode === 'host' && byte < 128) || (mode === 'zone' && byte === 47)) {
        throw new Error(`invalid URL escape ${goQuote(esc)}`);
      }
      bytes.push(byte);
      i += 2;
    } else {
      bytes.push(...utf8Bytes(s[i]));
    }
  }
  return bytes;
}

export function escapePath(bytes) {
  let out = '';
  for (const b of bytes) {
    const ch = String.fromCharCode(b);
    if (/^[A-Za-z0-9\-_.~$&+,/;=@]$/.test(ch)) out += ch;
    else out += `%${b.toString(16).toUpperCase().padStart(2, '0')}`;
  }
  return out;
}
