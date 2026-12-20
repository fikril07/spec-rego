// UTF-8 bytes of a string and back, in plain JavaScript. Encoding
// follows the platform encoder: a lone surrogate becomes the
// replacement character. Decoding follows the platform decoder: each byte
// of an invalid or truncated sequence becomes one replacement
// character, as Go's JSON layer renders it.

/** The UTF-8 bytes of `s` as a plain array of numbers. */
export function utf8Bytes(s) {
  const bytes = [];
  for (const ch of s) {
    let cp = ch.codePointAt(0);
    if (cp >= 0xd800 && cp <= 0xdfff) cp = 0xfffd;
    if (cp < 0x80) {
      bytes.push(cp);
    } else if (cp < 0x800) {
      bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    } else if (cp < 0x10000) {
      bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else {
      bytes.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f),
      );
    }
  }
  return bytes;
}

// The length and lowest code point of the sequence a lead byte opens,
// or null when the byte cannot open one.
function leadInfo(byte) {
  if (byte >= 0xc2 && byte <= 0xdf) return { length: 2, min: 0x80, cp: byte & 0x1f };
  if (byte >= 0xe0 && byte <= 0xef) return { length: 3, min: 0x800, cp: byte & 0x0f };
  if (byte >= 0xf0 && byte <= 0xf4) return { length: 4, min: 0x10000, cp: byte & 0x07 };
  return null;
}

// Whether `second` may follow lead byte `byte`: a continuation byte,
// narrowed for the leads whose range would overlong-encode, reach a
// surrogate, or pass U+10FFFF.
function secondByteOk(byte, second) {
  if (second === undefined || second < 0x80 || second > 0xbf) return false;
  if (byte === 0xe0) return second >= 0xa0;
  if (byte === 0xed) return second <= 0x9f;
  if (byte === 0xf0) return second >= 0x90;
  if (byte === 0xf4) return second <= 0x8f;
  return true;
}

/** The string of UTF-8 `bytes`, invalid subsequences replaced. */
export function utf8String(bytes) {
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const byte = bytes[i];
    if (byte < 0x80) {
      out += String.fromCodePoint(byte);
      i += 1;
      continue;
    }
    const lead = leadInfo(byte);
    if (lead === null) {
      out += '\ufffd';
      i += 1;
      continue;
    }
    if (!secondByteOk(byte, bytes[i + 1])) {
      out += '\ufffd';
      i += 1;
      continue;
    }
    let cp = lead.cp;
    let taken = 1;
    while (taken < lead.length && i + taken < bytes.length
      && bytes[i + taken] >= 0x80 && bytes[i + taken] <= 0xbf) {
      cp = (cp << 6) | (bytes[i + taken] & 0x3f);
      taken += 1;
    }
    const whole = taken === lead.length && cp >= lead.min && cp <= 0x10ffff
      && !(cp >= 0xd800 && cp <= 0xdfff);
    out += whole ? String.fromCodePoint(cp) : '\ufffd';
    i += whole ? lead.length : 1;
  }
  return out;
}
