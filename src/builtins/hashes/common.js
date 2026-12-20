// The padding and word packing the three digests share. MD5 appends
// the bit length little-endian and reads its words little-endian;
// SHA-1 and SHA-256 do both big-endian.

export const rotl = (x, c) => (x << c) | (x >>> (32 - c));
export const rotr = (x, c) => (x >>> c) | (x << (32 - c));

/** `bytes` padded to a multiple of 64 with the 0x80 bit and length. */
export function padded(bytes, little) {
  const out = [...bytes, 0x80];
  while (out.length % 64 !== 56) out.push(0);
  let bits = BigInt(bytes.length) * 8n;
  const length = [];
  for (let i = 0; i < 8; i += 1) {
    length.push(Number(bits & 0xffn));
    bits >>= 8n;
  }
  out.push(...(little ? length : length.reverse()));
  return out;
}

/** The sixteen 32-bit words of the 64-byte block at `block`. */
export function blockWords(data, block, little) {
  const words = [];
  for (let i = 0; i < 16; i += 1) {
    const at = block + i * 4;
    const b = data.slice(at, at + 4);
    words.push(little
      ? b[0] | (b[1] << 8) | (b[2] << 16) | (b[3] << 24)
      : (b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]);
  }
  return words;
}

/** The digest bytes of the final state `words`. */
export function wordsBytes(words, little) {
  const out = [];
  for (const word of words) {
    const order = little ? [0, 1, 2, 3] : [3, 2, 1, 0];
    for (const i of order) out.push((word >> (i * 8)) & 0xff);
  }
  return out;
}
