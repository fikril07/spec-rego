// L088-jwt-decode: `io.jwt.decode(token)` answers
// [header, payload, signature] for a three-section JWT: the header
// and payload objects their base64url sections decode to, and the
// signature section's bytes as lowercase hex. A header naming an
// `enc` is a JWE and refused; a header whose `cty` is "JWT" wraps a
// nested token in its payload, which is decoded instead, as deep as
// the nesting goes. Every refusal is a builtin error in OPA's words.
// The operand must be a string.

import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { arrayOf, isObject } from '../core/value.js';
import { decodeSection, sectionBytes } from './jwt-decode/base64url.js';
import { parseJsonBytes } from './jwt-decode/json.js';

const NAME = 'io.jwt.decode';

// The bytes as a string of code units, in chunks a spread can carry:
// a nested token's section can be far longer than one spread allows.
function bytesText(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    out += String.fromCharCode(...bytes.slice(i, i + 8192));
  }
  return out;
}

function section(text, bytes, what) {
  try {
    return decodeSection(text, bytes);
  } catch (err) {
    throw builtinError(NAME, `JWT ${what} had invalid encoding: ${err.message}`);
  }
}

function jsonObject(bytes, prefix) {
  let value;
  try {
    value = parseJsonBytes(bytes);
  } catch (err) {
    throw builtinError(NAME, `${prefix}invalid JSON: ${err.message}`);
  }
  if (!isObject(value)) {
    throw builtinError(NAME, `${prefix}decoded JSON type was not an Object`);
  }
  return value;
}

/**
 * The [header, payload, signature] of one token given as its
 * sections, each a {text, bytes} pair: the text as written (for
 * refusal messages) and its bytes.
 */
function decodeToken(sections) {
  if (sections.length === 1) {
    throw builtinError(NAME, 'encoded JWT had no period separators');
  }
  if (sections.length !== 3) {
    throw builtinError(NAME, `encoded JWT must have 3 sections, found ${sections.length}`);
  }
  const [head, body, signature] = sections;
  const header = jsonObject(
    section(head.text, head.bytes, 'header'),
    'bad JWT header: ',
  );
  if (header.has('enc')) {
    throw builtinError(NAME, 'JWT is a JWE object, which is not supported');
  }
  const payloadBytes = section(body.text, body.bytes, 'payload');
  if (header.get('cty') === 'JWT') {
    // The nested token sits in the payload as a JSON string, so any
    // quotes around it are trimmed before it is decoded in turn.
    let start = 0;
    let end = payloadBytes.length;
    while (start < end && payloadBytes[start] === 0x22) start += 1;
    while (end > start && payloadBytes[end - 1] === 0x22) end -= 1;
    const inner = [[]];
    for (const b of payloadBytes.slice(start, end)) {
      if (b === 0x2e) inner.push([]);
      else inner[inner.length - 1].push(b);
    }
    return decodeToken(inner.map((bytes) => ({
      text: bytesText(bytes),
      bytes,
    })));
  }
  const payload = jsonObject(payloadBytes, '');
  const signatureBytes = section(signature.text, signature.bytes, 'signature');
  const hex = signatureBytes.map((b) => b.toString(16).padStart(2, '0')).join('');
  return arrayOf([header, payload, hex]);
}

defineBuiltin(NAME, {
  fn: ([token]) => {
    operandOf(NAME, 1, token, 'string');
    return decodeToken(token.split('.').map((text) => ({
      text,
      bytes: sectionBytes(text),
    })));
  },
});
