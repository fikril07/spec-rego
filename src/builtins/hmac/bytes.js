// Byte helpers for the HMAC leaf: a string as its UTF-8 bytes (a lone
// surrogate reads as the replacement character, as Go's conversion of
// such a string writes it) and bytes back as lowercase hex.

/** The UTF-8 bytes of `text`, as an array of numbers 0-255. */
export function toBytes(text) {
  const out = [];
  for (let i = 0; i < text.length; i += 1) {
    let cp = text.codePointAt(i);
    if (cp > 0xffff) i += 1;
    if (cp >= 0xd800 && cp <= 0xdfff) cp = 0xfffd;
    const width = cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
    const lead = [0, 0, 0xc0, 0xe0, 0xf0][width];
    const tail = [];
    let rest = cp;
    for (let k = 1; k < width; k += 1) {
      tail.unshift(0x80 | (rest & 0x3f));
      rest >>= 6;
    }
    out.push(width === 1 ? cp : lead | rest, ...tail);
  }
  return out;
}

/** `bytes` as lowercase hex, two digits per byte. */
export function toHex(bytes) {
  let out = '';
  for (const b of bytes) out += b.toString(16).padStart(2, '0');
  return out;
}
