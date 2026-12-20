// The signature section of a token as bytes, and a string as its
// UTF-8 bytes. The section decode is OPA's base64url one: a length
// of 1 mod 4 without trailing padding is an illegal base64url
// string, missing padding is supplied, newlines are skipped, and a
// refusal names the first bad input byte (positions in UTF-8
// bytes, as Go counts them).

/** The UTF-8 bytes of `text` (a lone surrogate becomes U+FFFD). */
export function utf8(text) {
  const bytes = [];
  for (let i = 0; i < text.length; i += 1) {
    let cp = text.charCodeAt(i);
    if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        cp = 0x10000 + ((cp - 0xd800) << 10) + (next - 0xdc00);
        i += 1;
      }
    }
    if (cp >= 0xd800 && cp <= 0xdfff) cp = 0xfffd;
    if (cp < 0x80) {
      bytes.push(cp);
    } else if (cp < 0x800) {
      bytes.push(0xc0 + (cp >> 6), 0x80 + (cp % 64));
    } else if (cp < 0x10000) {
      bytes.push(0xe0 + (cp >> 12), 0x80 + ((cp >> 6) % 64), 0x80 + (cp % 64));
    } else {
      bytes.push(
        0xf0 + (cp >> 18), 0x80 + ((cp >> 12) % 64),
        0x80 + ((cp >> 6) % 64), 0x80 + (cp % 64),
      );
    }
  }
  return bytes;
}

const VALUES = new Map(
  [...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_']
    .map((ch, i) => [ch.charCodeAt(0), i]),
);

const badByte = (at) => new Error(`illegal base64 data at input byte ${at}`);

/** The next four-character group of `data` from `start`. */
function readGroup(data, start) {
  const group = [];
  let pads = 0;
  let padAt = -1;
  let i = start;
  for (let slot = 0; slot < 4; slot += 1) {
    let b = -1;
    while (b < 0) {
      if (i >= data.length) throw badByte(pads > 0 ? data.length : i - group.length);
      b = data[i];
      i += 1;
      if (b === 0x0d || b === 0x0a) b = -1;
    }
    if (b === 0x3d) {
      if (group.length < 2) throw badByte(i - 1);
      if (padAt < 0) padAt = i - 1;
      pads += 1;
    } else if (VALUES.has(b)) {
      if (pads > 0) throw badByte(padAt);
      group.push(VALUES.get(b));
    } else {
      throw badByte(i - 1);
    }
  }
  return { group, pads, next: i };
}

/**
 * The bytes the base64url section `text` decodes to. Throws an
 * Error whose message is OPA's refusal, without any prefix.
 */
export function decodeSignature(text) {
  const data = utf8(text);
  if (data.length % 4 === 1 && data[data.length - 1] !== 0x3d) {
    throw new Error(`illegal base64url string: ${text}`);
  }
  if (data[data.length - 1] !== 0x3d) {
    while (data.length % 4 !== 0) data.push(0x3d);
  }
  const out = [];
  let i = 0;
  while (i < data.length) {
    const { group, pads, next } = readGroup(data, i);
    i = next;
    out.push((group[0] << 2) | (group[1] >> 4));
    if (group.length > 2) out.push(((group[1] & 15) << 4) | (group[2] >> 2));
    if (group.length > 3) out.push(((group[2] & 3) << 6) | group[3]);
    if (pads > 0) {
      while (i < data.length && (data[i] === 0x0d || data[i] === 0x0a)) i += 1;
      if (i < data.length) throw badByte(i);
    }
  }
  return out;
}
