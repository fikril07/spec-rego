// L089-jwt-hs: `io.jwt.verify_hs256(token, secret)`,
// `io.jwt.verify_hs384(token, secret)` and
// `io.jwt.verify_hs512(token, secret)` answer whether the token's
// signature section is the HMAC of its first two sections as
// written, under the secret's UTF-8 bytes, for the named hash. The
// header's claimed algorithm is not consulted. A token without
// three sections, or a signature section that is not base64url, is
// a builtin error in OPA's words. Both operands must be strings.

import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { hmacDigest } from './jwt-hs/digest.js';
import { decodeSignature, utf8 } from './jwt-hs/section.js';

function verifier(variant) {
  const name = `io.jwt.verify_${variant.replace('sha', 'hs')}`;
  return ([token, secret]) => {
    operandOf(name, 1, token, 'string');
    operandOf(name, 2, secret, 'string');
    const sections = token.split('.');
    if (sections.length === 1) {
      throw builtinError(name, 'encoded JWT had no period separators');
    }
    if (sections.length !== 3) {
      throw builtinError(name, `encoded JWT must have 3 sections, found ${sections.length}`);
    }
    let signature;
    try {
      signature = decodeSignature(sections[2]);
    } catch (err) {
      throw builtinError(name, err.message);
    }
    const expected = hmacDigest(
      variant,
      utf8(secret),
      utf8(`${sections[0]}.${sections[1]}`),
    );
    let diff = signature.length ^ expected.length;
    const width = Math.max(signature.length, expected.length);
    for (let i = 0; i < width; i += 1) {
      diff |= (signature[i] ?? 0) ^ (expected[i] ?? 0);
    }
    return diff === 0;
  };
}

defineBuiltin('io.jwt.verify_hs256', { fn: verifier('sha256') });
defineBuiltin('io.jwt.verify_hs384', { fn: verifier('sha384') });
defineBuiltin('io.jwt.verify_hs512', { fn: verifier('sha512') });
