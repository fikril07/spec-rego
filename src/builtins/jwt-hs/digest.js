// SHA-256, SHA-384 and SHA-512 plus HMAC over them, in plain
// JavaScript. One BigInt engine serves the whole SHA-2 family: the
// variants differ in word width, block size, length field, rotation
// amounts, and which prime roots seed the state and round
// constants. Those constants are computed from the primes with
// exact integer roots, never copied as tables.

function firstPrimes(count) {
  const primes = [];
  for (let n = 2; primes.length < count; n += 1) {
    if (primes.every((p) => p * p > n || n % p !== 0)) primes.push(n);
  }
  return primes;
}

const PRIMES = firstPrimes(80);

function power(base, exponent) {
  let result = 1n;
  let factor = base;
  let e = exponent;
  while (e > 0n) {
    if (e & 1n) result *= factor;
    factor *= factor;
    e >>= 1n;
  }
  return result;
}

/** floor(n ** (1/degree)) for a BigInt n, by binary search. */
function rootFloor(n, degree) {
  const d = BigInt(degree);
  let low = 0n;
  let high = 1n << BigInt(Math.ceil(n.toString(2).length / degree) + 1);
  while (low + 1n < high) {
    const mid = (low + high) / 2n;
    if (power(mid, d) <= n) low = mid;
    else high = mid;
  }
  return low;
}

/** Fractional prime-root constants: `count` words of `bits` bits. */
function constants(from, count, degree, bits) {
  const mask = (1n << BigInt(bits)) - 1n;
  return PRIMES.slice(from, from + count).map(
    (p) => rootFloor(BigInt(p) << BigInt(degree * bits), degree) & mask,
  );
}

const VARIANTS = {
  sha256: {
    bits: 32, block: 64, lengthBytes: 8, rounds: 64, stateFrom: 0, take: 32,
    schedule: [[7, 18, 3], [17, 19, 10]],
    sigma: [[2, 13, 22], [6, 11, 25]],
  },
  sha384: {
    bits: 64, block: 128, lengthBytes: 16, rounds: 80, stateFrom: 8, take: 48,
    schedule: [[1, 8, 7], [19, 61, 6]],
    sigma: [[28, 34, 39], [14, 18, 41]],
  },
  sha512: {
    bits: 64, block: 128, lengthBytes: 16, rounds: 80, stateFrom: 0, take: 64,
    schedule: [[1, 8, 7], [19, 61, 6]],
    sigma: [[28, 34, 39], [14, 18, 41]],
  },
};

function digest(variant, bytes) {
  const v = VARIANTS[variant];
  const mask = (1n << BigInt(v.bits)) - 1n;
  const rotr = (x, c) => ((x >> BigInt(c)) | (x << BigInt(v.bits - c))) & mask;
  const data = [...bytes, 0x80];
  while (data.length % v.block !== v.block - v.lengthBytes) data.push(0);
  let bitLength = BigInt(bytes.length) * 8n;
  const tail = new Array(v.lengthBytes).fill(0);
  for (let i = v.lengthBytes - 1; i >= 0 && bitLength > 0n; i -= 1) {
    tail[i] = Number(bitLength & 0xffn);
    bitLength >>= 8n;
  }
  data.push(...tail);
  const k = constants(0, v.rounds, 3, v.bits);
  const state = constants(v.stateFrom, 8, 2, v.bits);
  const wordBytes = v.bits / 8;
  for (let at = 0; at < data.length; at += v.block) {
    const w = [];
    for (let i = 0; i < 16; i += 1) {
      let word = 0n;
      for (let j = 0; j < wordBytes; j += 1) {
        word = (word << 8n) | BigInt(data[at + i * wordBytes + j]);
      }
      w.push(word);
    }
    for (let i = 16; i < v.rounds; i += 1) {
      const [a1, a2, a3] = v.schedule[0];
      const [b1, b2, b3] = v.schedule[1];
      const s0 = rotr(w[i - 15], a1) ^ rotr(w[i - 15], a2) ^ (w[i - 15] >> BigInt(a3));
      const s1 = rotr(w[i - 2], b1) ^ rotr(w[i - 2], b2) ^ (w[i - 2] >> BigInt(b3));
      w.push((w[i - 16] + s0 + w[i - 7] + s1) & mask);
    }
    let [a, b, c, d, e, f, g, h] = state;
    for (let i = 0; i < v.rounds; i += 1) {
      const [a1, a2, a3] = v.sigma[0];
      const [b1, b2, b3] = v.sigma[1];
      const bigS1 = rotr(e, b1) ^ rotr(e, b2) ^ rotr(e, b3);
      const temp1 = (h + bigS1 + ((e & f) ^ (~e & g)) + k[i] + w[i]) & mask;
      const bigS0 = rotr(a, a1) ^ rotr(a, a2) ^ rotr(a, a3);
      const temp2 = (bigS0 + ((a & b) ^ (a & c) ^ (b & c))) & mask;
      h = g; g = f; f = e; e = (d + temp1) & mask;
      d = c; c = b; b = a; a = (temp1 + temp2) & mask;
    }
    [a, b, c, d, e, f, g, h].forEach((word, i) => {
      state[i] = (state[i] + word) & mask;
    });
  }
  const out = [];
  for (const word of state) {
    for (let s = v.bits - 8; s >= 0; s -= 8) {
      out.push(Number((word >> BigInt(s)) & 0xffn));
    }
  }
  return out.slice(0, v.take);
}

/** The HMAC of byte array `message` under byte array `key`. */
export function hmacDigest(variant, key, message) {
  const { block } = VARIANTS[variant];
  let keyBytes = key.length > block ? digest(variant, key) : [...key];
  while (keyBytes.length < block) keyBytes.push(0);
  const inner = digest(variant, [...keyBytes.map((b) => b ^ 0x36), ...message]);
  return digest(variant, [...keyBytes.map((b) => b ^ 0x5c), ...inner]);
}
