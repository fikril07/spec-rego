// The SHA-2 constants are the fractional parts of prime roots, so
// they are computed exactly with BigInt integer roots instead of
// being copied as tables: the initial state from square roots, the
// round constants from cube roots.

const PRIMES = [
  2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61,
  67, 71, 73, 79, 83, 89, 97, 101, 103, 107, 109, 113, 127, 131, 137,
  139, 149, 151, 157, 163, 167, 173, 179, 181, 191, 193, 197, 199, 211,
  223, 227, 229, 233, 239, 241, 251, 257, 263, 269, 271, 277, 281, 283,
  293, 307, 311, 313, 317, 331, 337, 347, 349, 353, 359, 367, 373, 379,
  383, 389, 397, 401, 409,
];

/** The integer `degree`-th root of the BigInt `n`, rounded down. */
function intRoot(n, degree) {
  const d = BigInt(degree);
  let x = 1n << BigInt(Math.ceil(n.toString(2).length / degree) + 1);
  for (;;) {
    const y = ((d - 1n) * x + n / (x ** (d - 1n))) / d;
    if (y >= x) break;
    x = y;
  }
  while (x ** d > n) x -= 1n;
  while ((x + 1n) ** d <= n) x += 1n;
  return x;
}

/**
 * `count` constants of `bits` bits: the fractional part of the
 * `degree`-th root of each prime from index `from`, scaled by
 * 2^bits and truncated, as BigInts.
 */
export function rootConstants(from, count, degree, bits) {
  const scale = BigInt(degree * bits);
  const mask = (1n << BigInt(bits)) - 1n;
  return PRIMES.slice(from, from + count).map(
    (p) => intRoot(BigInt(p) << scale, degree) & mask,
  );
}
