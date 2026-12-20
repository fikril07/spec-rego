// L087-hmac: `crypto.hmac.md5`, `crypto.hmac.sha1`,
// `crypto.hmac.sha256` and `crypto.hmac.sha512` answer the lowercase
// hex HMAC of a message string under a key string, both read as
// UTF-8 bytes, computed in plain JavaScript (hmac/word32.js and
// hmac/sha512.js). `crypto.hmac.equal` answers whether two MAC
// strings are the same, compared without an early exit. Every
// operand must be a string.

import { operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { toBytes, toHex } from './hmac/bytes.js';
import { sha512Family } from './hmac/sha512.js';
import { md5, sha1, sha256 } from './hmac/word32.js';

const ALGORITHMS = {
  md5: { block: 64, digest: md5 },
  sha1: { block: 64, digest: sha1 },
  sha256: { block: 64, digest: sha256 },
  sha384: { block: 128, digest: (bytes) => sha512Family(bytes, 8, 48) },
  sha512: { block: 128, digest: (bytes) => sha512Family(bytes, 0, 64) },
};

/**
 * The HMAC of the byte array `message` under the byte array `key`
 * for `algorithm` ('md5', 'sha1', 'sha256', 'sha384' or 'sha512'),
 * as a Uint8Array. A key longer than the block is hashed first; a
 * shorter one is zero-padded to the block.
 */
export function hmac(algorithm, key, message) {
  const { block, digest } = ALGORITHMS[algorithm];
  let keyBytes = [...key];
  if (keyBytes.length > block) keyBytes = digest(keyBytes);
  while (keyBytes.length < block) keyBytes.push(0);
  const inner = digest([...keyBytes.map((b) => b ^ 0x36), ...message]);
  return Uint8Array.from(digest([...keyBytes.map((b) => b ^ 0x5c), ...inner]));
}

function macBuiltin(algorithm) {
  const name = `crypto.hmac.${algorithm}`;
  return ([message, key]) => {
    operandOf(name, 1, message, 'string');
    operandOf(name, 2, key, 'string');
    return toHex(hmac(algorithm, toBytes(key), toBytes(message)));
  };
}

defineBuiltin('crypto.hmac.md5', { fn: macBuiltin('md5') });
defineBuiltin('crypto.hmac.sha1', { fn: macBuiltin('sha1') });
defineBuiltin('crypto.hmac.sha256', { fn: macBuiltin('sha256') });
defineBuiltin('crypto.hmac.sha512', { fn: macBuiltin('sha512') });

defineBuiltin('crypto.hmac.equal', {
  fn: ([mac1, mac2]) => {
    operandOf('crypto.hmac.equal', 1, mac1, 'string');
    operandOf('crypto.hmac.equal', 2, mac2, 'string');
    let diff = mac1.length ^ mac2.length;
    const width = Math.max(mac1.length, mac2.length);
    for (let i = 0; i < width; i += 1) {
      diff |= (mac1.charCodeAt(i) || 0) ^ (mac2.charCodeAt(i) || 0);
    }
    return diff === 0;
  },
});
