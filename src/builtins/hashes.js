// L086-hashes: `crypto.md5`, `crypto.sha1` and `crypto.sha256`, the
// lowercase hex digest of a string's UTF-8 bytes, computed in plain
// JavaScript (hashes/md5.js, hashes/sha1.js, hashes/sha256.js). The
// operand must be a string.

import { operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { md5 } from './hashes/md5.js';
import { sha1 } from './hashes/sha1.js';
import { sha256 } from './hashes/sha256.js';
import { utf8Bytes } from './hashes/utf8.js';

function digest(name, hash) {
  return ([s]) => {
    operandOf(name, 1, s, 'string');
    return hash(utf8Bytes(s))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  };
}

defineBuiltin('crypto.md5', { fn: digest('crypto.md5', md5) });
defineBuiltin('crypto.sha1', { fn: digest('crypto.sha1', sha1) });
defineBuiltin('crypto.sha256', { fn: digest('crypto.sha256', sha256) });
