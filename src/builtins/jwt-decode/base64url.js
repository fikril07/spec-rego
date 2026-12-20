// Base64url decoding of one JWT section, in OPA's words. A section
// whose length is 1 mod 4 and does not end in padding is refused as
// an illegal base64url string; a section without padding is padded
// to a multiple of four first. The decode itself is Go's: carriage
// returns and newlines are skipped wherever they fall, padding must
// complete the final group of four, nothing but newlines may follow
// it, and a refusal names the first bad input byte. The section is
// read as its UTF-8 bytes, so byte positions are Go's.

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** The UTF-8 bytes of `text` (a lone surrogate becomes U+FFFD). */
export function sectionBytes(text) {
  const bytes = [];
  for (const ch of text) {
    let cp = ch.codePointAt(0);
    if (cp >= 0xd800 && cp <= 0xdfff) cp = 0xfffd;
    if (cp < 0x80) bytes.push(cp);
    else if (cp < 0x800) bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    else if (cp < 0x10000) {
      bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else {
      bytes.push(
        0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f),
      );
    }
  }
  return bytes;
}

function corrupt(at) {
  return new Error(`illegal base64 data at input byte ${at}`);
}

const isNewline = (b) => b === 0x0d || b === 0x0a;

/** One group of four from `data` at `start`: its values and pads. */
function readGroup(data, start, value) {
  const vals = [];
  let pads = 0;
  let padAt = -1;
  let i = start;
  while (vals.length + pads < 4) {
    if (i >= data.length) {
      if (pads > 0) throw corrupt(data.length);
      throw corrupt(i - vals.length);
    }
    const b = data[i];
    if (isNewline(b)) {
      i += 1;
    } else if (b === 0x3d) {
      if (vals.length < 2) throw corrupt(i);
      if (padAt < 0) padAt = i;
      pads += 1;
      i += 1;
    } else if (value.has(b)) {
      if (pads > 0) throw corrupt(padAt);
      vals.push(value.get(b));
      i += 1;
    } else {
      throw corrupt(i);
    }
  }
  return { vals, pads, next: i };
}

/**
 * The bytes of the base64url section `text` whose UTF-8 (or, for a
 * nested token, raw) bytes are `bytes`. Throws an Error whose
 * message is OPA's refusal, without any prefix.
 */
export function decodeSection(text, bytes) {
  const data = [...bytes];
  if (data.length % 4 === 1 && data[data.length - 1] !== 0x3d) {
    throw new Error(`illegal base64url string: ${text}`);
  }
  if (data[data.length - 1] !== 0x3d) {
    while (data.length % 4 !== 0) data.push(0x3d);
  }
  const value = new Map([...ALPHABET].map((ch, i) => [ch.charCodeAt(0), i]));
  const out = [];
  let i = 0;
  while (i < data.length) {
    const group = readGroup(data, i, value);
    i = group.next;
    const { vals } = group;
    out.push((vals[0] << 2) | (vals[1] >> 4));
    if (vals.length > 2) out.push(((vals[1] & 15) << 4) | (vals[2] >> 2));
    if (vals.length > 3) out.push(((vals[2] & 3) << 6) | vals[3]);
    if (group.pads > 0) {
      while (i < data.length && isNewline(data[i])) i += 1;
      if (i < data.length) throw corrupt(i);
    }
  }
  return out;
}
