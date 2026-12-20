// YAML scalars as gopkg.in/yaml.v3 resolves them, and the quoted-scalar
// decoders the block and flow readers share.

export class YamlError extends Error {}

export const fail = (message) => { throw new YamlError(message); };

const NULL_WORDS = new Set(['', '~', 'null', 'Null', 'NULL']);
const BOOL_WORDS = new Map([
  ['true', true], ['True', true], ['TRUE', true],
  ['false', false], ['False', false], ['FALSE', false],
]);
const TIMESTAMP_RE = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[Tt ](\d{1,2}):(\d{2}):(\d{2})(\.\d+)?(?: ?(Z|z|[-+]\d{1,2}(?::\d{1,2})?))?)?$/;

function timestampText(raw) {
  const m = TIMESTAMP_RE.exec(raw);
  if (m === null) return null;
  const [, y, mo, d, h, mi, s, frac, tz] = m;
  const month = Number(mo);
  const day = Number(d);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const pad = (v, n = 2) => String(v).padStart(n, '0');
  let zone = 'Z';
  if (tz !== undefined && tz !== 'Z' && tz !== 'z') {
    const zm = /^([-+])(\d{1,2})(?::(\d{1,2}))?$/.exec(tz);
    zone = `${zm[1]}${pad(zm[2])}:${pad(zm[3] ?? '0')}`;
  }
  const fraction = frac === undefined ? '' : frac.replace(/0+$/, '').replace(/\.$/, '');
  return `${y}-${pad(month)}-${pad(day)}T${pad(h ?? '0')}:${pad(mi ?? '0')}:${pad(s ?? '0')}${fraction}${zone}`;
}

function intValue(raw) {
  const text = raw.replaceAll('_', '');
  const m = /^([-+]?)(0x[0-9a-fA-F]+|0o[0-7]+|0b[01]+|0[0-7]*|[0-9]+)$/.exec(text);
  if (m === null) return null;
  const [, sign, body] = m;
  let value;
  if (/^0x/i.test(body)) value = BigInt(body);
  else if (/^0o/i.test(body)) value = BigInt(`0o${body.slice(2)}`);
  else if (/^0b/i.test(body)) value = BigInt(body);
  else if (body.length > 1 && body.startsWith('0')) value = BigInt(`0o${body.slice(1) || '0'}`);
  else value = BigInt(body);
  return sign === '-' ? -value : value;
}

const FLOAT_RE = /^[-+]?(\.[0-9]+|[0-9][0-9_]*(\.[0-9_]*)?)([eE][-+]?[0-9]+)?$/;

/** The scalar node a plain (unquoted) YAML scalar resolves to. */
export function resolvePlain(raw) {
  if (NULL_WORDS.has(raw)) return { kind: 'scalar', tag: 'null', value: null, raw };
  if (BOOL_WORDS.has(raw)) return { kind: 'scalar', tag: 'bool', value: BOOL_WORDS.get(raw), raw };
  const stamp = timestampText(raw);
  if (stamp !== null) return { kind: 'scalar', tag: 'timestamp', value: stamp, raw };
  const int = intValue(raw);
  if (int !== null) {
    // yaml.v3 decodes into int, then uint64, then float64.
    if (int >= -(2n ** 63n) && int < 2n ** 64n) return { kind: 'scalar', tag: 'int', value: int, raw };
    return { kind: 'scalar', tag: 'float', value: Number(raw.replaceAll('_', '')), raw };
  }
  if (/^[-+]?\.(inf|Inf|INF)$/.test(raw)) {
    return { kind: 'scalar', tag: 'float', value: raw.startsWith('-') ? -Infinity : Infinity, raw };
  }
  if (/^\.(nan|NaN|NAN)$/.test(raw)) return { kind: 'scalar', tag: 'float', value: NaN, raw };
  if (FLOAT_RE.test(raw) && /[.eE]/.test(raw)) {
    return { kind: 'scalar', tag: 'float', value: Number(raw.replaceAll('_', '')), raw };
  }
  return { kind: 'scalar', tag: 'str', value: raw, raw };
}

const DOUBLE_ESCAPES = {
  0: '\0', a: '\x07', b: '\b', t: '\t', '\t': '\t', n: '\n', v: '\x0b', f: '\f',
  r: '\r', e: '\x1b', ' ': ' ', '"': '"', '/': '/', '\\': '\\', N: '\x85', _: '\xa0',
};

export function decodeDoubleQuoted(text, start) {
  let out = '';
  let i = start + 1;
  for (;;) {
    if (i >= text.length) fail('found unexpected end of stream');
    const ch = text[i];
    if (ch === '"') return [out, i + 1];
    if (ch === '\n') { // a folded line break inside a quoted scalar
      let j = i + 1;
      while (text[j] === ' ') j += 1;
      out += text[j] === '\n' ? '\n' : ' ';
      i = j;
      continue;
    }
    if (ch !== '\\') { out += ch; i += 1; continue; }
    const e = text[i + 1];
    if (e === '\n') { i += 2; while (text[i] === ' ') i += 1; continue; }
    if (e === 'x' || e === 'u' || e === 'U') {
      const n = e === 'x' ? 2 : e === 'u' ? 4 : 8;
      const hex = text.slice(i + 2, i + 2 + n);
      if (!new RegExp(`^[0-9a-fA-F]{${n}}$`).test(hex)) fail('did not find URI escaped octet');
      out += String.fromCodePoint(parseInt(hex, 16));
      i += 2 + n;
      continue;
    }
    if (!(e in DOUBLE_ESCAPES)) fail('found unknown escape character');
    out += DOUBLE_ESCAPES[e];
    i += 2;
  }
}

export function decodeSingleQuoted(text, start) {
  let out = '';
  let i = start + 1;
  for (;;) {
    if (i >= text.length) fail('found unexpected end of stream');
    const ch = text[i];
    if (ch === "'") {
      if (text[i + 1] === "'") { out += "'"; i += 2; continue; }
      return [out, i + 1];
    }
    if (ch === '\n') {
      let j = i + 1;
      while (text[j] === ' ') j += 1;
      out += text[j] === '\n' ? '\n' : ' ';
      i = j;
      continue;
    }
    out += ch;
    i += 1;
  }
}


export function stripComment(text) {
  const at = text.indexOf(' #');
  return at === -1 ? text : text.slice(0, at);
}

export function applyTag(tag, node) {
  const name = tag.replace(/^!!/, '').replace(/^!/, '');
  if (name === 'str') return { kind: 'scalar', tag: 'str', value: node.raw, raw: node.raw };
  if (name === 'int' || name === 'float' || name === 'bool' || name === 'null') {
    const resolved = resolvePlain(node.raw);
    return { ...resolved, tag: name };
  }
  return node;
}

export function flowBalanced(text) {
  let depth = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"' || ch === "'") {
      try {
        const [, end] = ch === '"' ? decodeDoubleQuoted(text, i) : decodeSingleQuoted(text, i);
        i = end - 1;
      } catch { return false; }
    } else if (ch === '[' || ch === '{') depth += 1;
    else if (ch === ']' || ch === '}') depth -= 1;
  }
  return depth <= 0;
}

