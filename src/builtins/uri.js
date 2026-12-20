// L072-uri: `uri.parse` and `uri.is_valid`, on Go's net/url.Parse
// (see uri/parse.js). The object carries only the fields that are
// present: scheme, hostname, port, path, raw_path, raw_query and
// fragment. Userinfo and an opaque part are parsed (and can fail)
// but not reported. `uri.is_valid` is false for the empty string
// and for a non-string, and otherwise answers whether Go parses
// the string.

import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { objectOf } from '../core/value.js';
import { parseURL } from './uri/parse.js';

defineBuiltin('uri.parse', {
  fn: ([a]) => {
    operandOf('uri.parse', 1, a, 'string');
    let parsed;
    try {
      parsed = parseURL(a);
    } catch (e) {
      throw builtinError('uri.parse', e.message);
    }
    const fields = [
      ['scheme', parsed.scheme],
      ['hostname', parsed.hostname],
      ['port', parsed.port],
      ['path', parsed.path],
      ['raw_path', parsed.rawPath],
      ['raw_query', parsed.rawQuery],
      ['fragment', parsed.fragment],
    ];
    return objectOf(fields.filter(([, value]) => value !== ''));
  },
});

defineBuiltin('uri.is_valid', {
  fn: ([a]) => {
    if (typeof a !== 'string' || a === '') return false;
    try {
      parseURL(a);
      return true;
    } catch {
      return false;
    }
  },
});
