// SHA-512 (and its SHA-384 variant, a different initial state and a
// truncated answer) over a byte array, in plain JavaScript on 64-bit
// BigInt words. Blocks are 128 bytes; the padding appends a 1 bit,
// zeros, and the 128-bit big-endian bit length.

import { rootConstants } from './roots.js';

const MASK = (1n << 64n) - 1n;
const rotr = (x, c) => ((x >> BigInt(c)) | (x << BigInt(64 - c))) & MASK;

function paddedBlocks(bytes) {
  const data = [...bytes, 0x80];
  while (data.length % 128 !== 112) data.push(0);
  let bits = BigInt(bytes.length) * 8n;
  const tail = [];
  for (let i = 0; i < 16; i += 1) {
    tail.unshift(Number(bits & 0xffn));
    bits >>= 8n;
  }
  data.push(...tail);
  const out = [];
  for (let at = 0; at < data.length; at += 128) {
    const words = [];
    for (let i = 0; i < 16; i += 1) {
      let word = 0n;
      for (let j = 0; j < 8; j += 1) word = (word << 8n) | BigInt(data[at + i * 8 + j]);
      words.push(word);
    }
    out.push(words);
  }
  return out;
}

/**
 * The SHA-512 family digest of `bytes`: `initialFrom` is the prime
 * index the initial state roots start at (0 for SHA-512, 8 for
 * SHA-384) and `take` the number of digest bytes answered.
 */
export function sha512Family(bytes, initialFrom, take) {
  const k = rootConstants(0, 80, 3, 64);
  const state = rootConstants(initialFrom, 8, 2, 64);
  for (const words of paddedBlocks(bytes)) {
    const w = [...words];
    for (let i = 16; i < 80; i += 1) {
      const s0 = rotr(w[i - 15], 1) ^ rotr(w[i - 15], 8) ^ (w[i - 15] >> 7n);
      const s1 = rotr(w[i - 2], 19) ^ rotr(w[i - 2], 61) ^ (w[i - 2] >> 6n);
      w.push((w[i - 16] + s0 + w[i - 7] + s1) & MASK);
    }
    let [a, b, c, d, e, f, g, h] = state;
    for (let i = 0; i < 80; i += 1) {
      const bigS1 = rotr(e, 14) ^ rotr(e, 18) ^ rotr(e, 41);
      const choose = (e & f) ^ (~e & g);
      const temp1 = (h + bigS1 + choose + k[i] + w[i]) & MASK;
      const bigS0 = rotr(a, 28) ^ rotr(a, 34) ^ rotr(a, 39);
      const majority = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (bigS0 + majority) & MASK;
      h = g; g = f; f = e; e = (d + temp1) & MASK;
      d = c; c = b; b = a; a = (temp1 + temp2) & MASK;
    }
    const round = [a, b, c, d, e, f, g, h];
    for (let i = 0; i < 8; i += 1) state[i] = (state[i] + round[i]) & MASK;
  }
  const out = [];
  for (const word of state) {
    for (let s = 56; s >= 0; s -= 8) out.push(Number((word >> BigInt(s)) & 0xffn));
  }
  return out.slice(0, take);
}
