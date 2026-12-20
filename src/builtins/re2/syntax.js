// L073-re2 shared parser pieces: AST node shape and Go's
// parse-error form, used by both halves of the parser.

import { literalPredicate } from './classes.js';

export const MAX_REPEAT = 1000;

export function fail(code, expr) {
  throw new Error(`error parsing regexp: ${code}: \`${expr}\``);
}

export const node = (k, fields = {}) => ({ k, factor: 1, ...fields });

export const concatOf = (items) => (items.length === 1 ? items[0] : node('concat', {
  items, factor: items.reduce((m, item) => Math.max(m, item.factor), 1),
}));

export function literal(cp, flags) {
  return node('char', { test: literalPredicate(cp, flags.i) });
}
