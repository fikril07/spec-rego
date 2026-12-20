// SHA-1 (FIPS 180-1) over a byte array, in plain JavaScript.

import { blockWords, padded, rotl, wordsBytes } from './common.js';


function roundFn(i, b, c, d) {
  if (i < 20) return (b & c) | (~b & d);
  if (i < 40) return b ^ c ^ d;
  if (i < 60) return (b & c) | (b & d) | (c & d);
  return b ^ c ^ d;
}

function roundK(i) {
  if (i < 20) return 0x5a827999;
  if (i < 40) return 0x6ed9eba1;
  if (i < 60) return 0x8f1bbcdc;
  return 0xca62c1d6;
}

/** The 20 digest bytes of `bytes` (a Uint8Array). */
export function sha1(bytes) {
  const data = padded(bytes, false);
  let h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0];
  for (let block = 0; block < data.length; block += 64) {
    const w = blockWords(data, block, false);
    for (let i = 16; i < 80; i += 1) {
      {
        w.push(rotl(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1));
      }
    }
    let [a, b, c, d, e] = h;
    for (let i = 0; i < 80; i += 1) {
      const sum = (rotl(a, 5) + roundFn(i, b, c, d) + e + roundK(i) + w[i]) | 0;
      [a, b, c, d, e] = [sum, a, rotl(b, 30), c, d];
    }
    h = h.map((word, i) => (word + [a, b, c, d, e][i]) | 0);
  }
  return wordsBytes(h, false);
}
