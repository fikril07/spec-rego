// L077-regex-template: `regex.template_match(template, value,
// start, end)`. The template is literal text with regular
// expressions embedded between the start and end delimiters, and
// the whole value must match: the template becomes an anchored
// pattern over the L073 engine, literal stretches quoted and
// each embedded stretch a group, so an alternation inside one
// cannot leak into the literal text around it (`x{a|b}y` does
// not match `xa`). Delimiters nest: inside an embedded
// expression a further start delimiter is raw text and its
// matching end delimiter is raw too, so `{{a}}` with `{`/`}`
// embeds the expression `{a}`. An end delimiter with no start
// before it, or a start never closed, is an "unbalanced braces"
// builtin error quoting the template. Each delimiter must be
// exactly one byte long (so a multi-byte character is refused,
// with its byte count); the end delimiter's refusal repeats the
// start delimiter's length, as OPA's message does. A bad
// embedded expression is a builtin error in Go's parse-error
// words for that expression anchored on its own (`{[}` quotes
// `[$`), unless it only fails inside its group, as a trailing
// backslash does (`{a\}` quotes `^(a\)$`). Operands are checked
// in order first.

import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { quote } from '../core/text.js';
import { compileRegex } from './re2.js';

const META = new Set([...'\\.+*?()|[]{}^$']);

// The UTF-8 byte length of `text`, the length OPA measures a
// delimiter by.
function byteLength(text) {
  let length = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    length += cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
  }
  return length;
}

// A template as its stretches: [{embedded, text}], literal and
// embedded alternating (either may be empty at the ends), or the
// unbalanced-braces error.
function stretchesOf(template, start, end) {
  const stretches = [{ embedded: false, text: '' }];
  let depth = 0;
  for (const ch of template) {
    const current = stretches[stretches.length - 1];
    if (ch === start) {
      if (depth === 0) stretches.push({ embedded: true, text: '' });
      else current.text += ch;
      depth += 1;
    } else if (ch === end) {
      depth -= 1;
      if (depth < 0) break;
      if (depth === 0) stretches.push({ embedded: false, text: '' });
      else current.text += ch;
    } else {
      current.text += ch;
    }
  }
  if (depth !== 0) {
    throw builtinError('regex.template_match', `unbalanced braces in ${quote(template)}`);
  }
  return stretches;
}

const quoted = (text) => [...text].map((ch) => (META.has(ch) ? `\\${ch}` : ch)).join('');

// The anchored grouped pattern of the header, each embedded
// stretch first checked anchored on its own for its error words.
function patternOf(template, start, end) {
  const stretches = stretchesOf(template, start, end);
  for (const stretch of stretches) {
    if (stretch.embedded) compileRegex(`^${stretch.text}$`);
  }
  const body = stretches
    .map((stretch) => (stretch.embedded ? `(${stretch.text})` : quoted(stretch.text)))
    .join('');
  return `^${body}$`;
}

defineBuiltin('regex.template_match', {
  fn: ([template, value, start, end]) => {
    operandOf('regex.template_match', 1, template, 'string');
    operandOf('regex.template_match', 2, value, 'string');
    operandOf('regex.template_match', 3, start, 'string');
    operandOf('regex.template_match', 4, end, 'string');
    if (byteLength(start) !== 1) {
      throw builtinError(
        'regex.template_match',
        `start delimiter has to be exactly one character long but is ${byteLength(start)} long`,
      );
    }
    if (byteLength(end) !== 1) {
      throw builtinError(
        'regex.template_match',
        `end delimiter has to be exactly one character long but is ${byteLength(start)} long`,
      );
    }
    let compiled;
    try {
      compiled = compileRegex(patternOf(template, start, end));
    } catch (error) {
      // The unbalanced-braces error is already a builtin error of
      // this name; a parse error of the pattern is not.
      if (error.code !== undefined) throw error;
      throw builtinError('regex.template_match', error.message);
    }
    return compiled.test(value);
  },
});
