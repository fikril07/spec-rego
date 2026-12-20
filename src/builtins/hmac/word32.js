// MD5, SHA-1 and SHA-256 over a byte array, in plain JavaScript on
// 32-bit words. Each answers the digest as an array of bytes. The
// padding appends a 1 bit, zeros, and the bit length in the final
// eight bytes of a 64-byte block: little-endian for MD5, big-endian
// for the two SHAs, matching how each reads its words.

import { rootConstants } from './roots.js';

const rotl = (x, c) => (x << c) | (x >>> (32 - c));
const rotr = (x, c) => (x >>> c) | (x << (32 - c));

function blocks(bytes, littleEndian) {
  const data = [...bytes, 0x80];
  while (data.length % 64 !== 56) data.push(0);
  let bits = BigInt(bytes.length) * 8n;
  const tail = [];
  for (let i = 0; i < 8; i += 1) {
    tail.push(Number(bits & 0xffn));
    bits >>= 8n;
  }
  data.push(...(littleEndian ? tail : tail.reverse()));
  const out = [];
  for (let at = 0; at < data.length; at += 64) {
    const words = [];
    for (let i = 0; i < 16; i += 1) {
      const b = data.slice(at + i * 4, at + i * 4 + 4);
      words.push(littleEndian
        ? b[0] | (b[1] << 8) | (b[2] << 16) | (b[3] << 24)
        : (b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]);
    }
    out.push(words);
  }
  return out;
}

function stateBytes(state, littleEndian) {
  const out = [];
  for (const word of state) {
    const shifts = littleEndian ? [0, 8, 16, 24] : [24, 16, 8, 0];
    for (const s of shifts) out.push((word >> s) & 0xff);
  }
  return out;
}

const MD5_SHIFTS = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];

/** The MD5 digest of `bytes`. */
export function md5(bytes) {
  const k = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32));
  const state = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476];
  for (const words of blocks(bytes, true)) {
    let [a, b, c, d] = state;
    for (let i = 0; i < 64; i += 1) {
      let f;
      let g;
      if (i < 16) { f = (b & c) | (~b & d); g = i; } else if (i < 32) {
        f = (d & b) | (~d & c); g = (5 * i + 1) % 16;
      } else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) % 16; } else {
        f = c ^ (b | ~d); g = (7 * i) % 16;
      }
      const next = (b + rotl((a + f + k[i] + words[g]) | 0, MD5_SHIFTS[i])) | 0;
      a = d; d = c; c = b; b = next;
    }
    state[0] = (state[0] + a) | 0;
    state[1] = (state[1] + b) | 0;
    state[2] = (state[2] + c) | 0;
    state[3] = (state[3] + d) | 0;
  }
  return stateBytes(state, true);
}

/** The SHA-1 digest of `bytes`. */
export function sha1(bytes) {
  const state = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0];
  for (const words of blocks(bytes, false)) {
    const w = [...words];
    for (let i = 16; i < 80; i += 1) {
      w.push(rotl(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1));
    }
    let [a, b, c, d, e] = state;
    for (let i = 0; i < 80; i += 1) {
      const band = Math.floor(i / 20);
      const f = [
        (b & c) | (~b & d),
        b ^ c ^ d,
        (b & c) | (b & d) | (c & d),
        b ^ c ^ d,
      ][band];
      const k = [0x5a827999, 0x6ed9eba1, 0x8f1bbcdc, 0xca62c1d6][band];
      const next = (rotl(a, 5) + f + e + k + w[i]) | 0;
      e = d; d = c; c = rotl(b, 30); b = a; a = next;
    }
    for (let i = 0; i < 5; i += 1) state[i] = (state[i] + [a, b, c, d, e][i]) | 0;
  }
  return stateBytes(state, false);
}

/** The SHA-256 digest of `bytes`. */
export function sha256(bytes) {
  const k = rootConstants(0, 64, 3, 32).map(Number);
  const state = rootConstants(0, 8, 2, 32).map(Number);
  for (const words of blocks(bytes, false)) {
    const w = [...words];
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w.push((w[i - 16] + s0 + w[i - 7] + s1) | 0);
    }
    let [a, b, c, d, e, f, g, h] = state;
    for (let i = 0; i < 64; i += 1) {
      const bigS1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const choose = (e & f) ^ (~e & g);
      const temp1 = (h + bigS1 + choose + k[i] + w[i]) | 0;
      const bigS0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const majority = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (bigS0 + majority) | 0;
      h = g; g = f; f = e; e = (d + temp1) | 0;
      d = c; c = b; b = a; a = (temp1 + temp2) | 0;
    }
    const round = [a, b, c, d, e, f, g, h];
    for (let i = 0; i < 8; i += 1) state[i] = (state[i] + round[i]) | 0;
  }
  return stateBytes(state, false);
}
