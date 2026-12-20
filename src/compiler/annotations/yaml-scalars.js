// YAML scalars as gopkg.in/yaml.v3 resolves them, and the quoted-scalar
// decoders the block and flow readers share.

export class YamlError extends Error {}

export const fail = (message) => { throw new YamlError(message); };

const NULL_WORDS = new Set(['', '~', 'null', 'Null', 'NULL']);
const BOOL_WORDS = new Map([
  ['true', true], ['True', true], ['TRUE', true],
  ['false', false], ['False', false], ['FALSE', false],
]);
// A date alone, a T-separated date-time with an optional zone, or a
// space-separated date-time with no zone: the shapes yaml.v3 resolves.
const TIMESTAMP_RE = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:([Tt ])(\d{1,2}):(\d{2}):(\d{2})(\.\d+)?(Z|z|[-+]\d{1,2}(?::\d{1,2})?)?)?$/;

const pad2 = (v) => String(v).padStart(2, '0');

function validDate(y, month, day) {
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  return days !== undefined && day >= 1 && day <= days;
}

function zoneText(tz) {
  if (tz === undefined || tz === 'Z' || tz === 'z') return 'Z';
  const zm = /^([-+])(\d{1,2})(?::(\d{1,2}))?$/.exec(tz);
  // An offset minute past 59 carries into the hour, as Go's time does.
  const total = Number(zm[2]) * 60 + Number(zm[3] ?? '0');
  return `${zm[1]}${pad2(Math.floor(total / 60))}:${pad2(total % 60)}`;
}

function timestampText(raw) {
  const m = TIMESTAMP_RE.exec(raw);
  if (m === null) return null;
  const [, y, mo, d, sep, h, mi, sec, frac, tz] = m;
  if (sep === ' ' && tz !== undefined) return null;
  if (!validDate(Number(y), Number(mo), Number(d))) return null;
  if (h !== undefined && (Number(h) > 23 || Number(mi) > 59 || Number(sec) > 59)) return null;
  const fraction = frac === undefined ? '' : frac.replace(/0+$/, '').replace(/\.$/, '');
  const time = `${pad2(h ?? '0')}:${pad2(mi ?? '0')}:${pad2(sec ?? '0')}`;
  return `${y}-${pad2(mo)}-${pad2(d)}T${time}${fraction}${zoneText(tz)}`;
}

function intValue(raw) {
  if (/^[-+]?_/.test(raw)) return null;
  const text = raw.replaceAll('_', '');
  const m = /^([-+]?)(0x[0-9a-fA-F]+|0o[0-7]+|0b[01]+|[0-9]+)$/.exec(text);
  if (m === null) return null;
  const [, sign, body] = m;
  let value;
  if (/^0x/i.test(body)) value = BigInt(body);
  else if (/^0o/i.test(body)) value = BigInt(`0o${body.slice(2)}`);
  else if (/^0b/i.test(body)) value = BigInt(body);
  // A leading zero is octal only when every digit is; 09 is decimal nine.
  else if (/^0[0-7]+$/.test(body)) value = BigInt(`0o${body.slice(1)}`);
  else value = BigInt(body);
  return sign === '-' ? -value : value;
}

const FLOAT_RE = /^[-+]?(\.[0-9]+|[0-9][0-9_]*(\.[0-9_]*)?)([eE][-+]?[0-9][0-9_]*)?$/;

/** The scalar node a plain (unquoted) YAML scalar resolves to. */
export function resolvePlain(raw) {
  if (NULL_WORDS.has(raw)) return { kind: 'scalar', tag: 'null', value: null, raw };
  if (BOOL_WORDS.has(raw)) return { kind: 'scalar', tag: 'bool', value: BOOL_WORDS.get(raw), raw };
  const stamp = timestampText(raw);
  if (stamp !== null) return { kind: 'scalar', tag: 'timestamp', value: stamp, raw };
  const int = intValue(raw);
  if (int !== null) {
    // yaml.v3 decodes into int, then uint64, then float64; a uint64 past
    // int64 wraps when OPA reads it back as an int.
    if (int >= -(2n ** 63n) && int < 2n ** 63n) return { kind: 'scalar', tag: 'int', value: int, raw };
    if (int >= 2n ** 63n && int < 2n ** 64n) {
      return { kind: 'scalar', tag: 'int', value: int - 2n ** 64n, raw };
    }
    return { kind: 'scalar', tag: 'float', value: Number(raw.replaceAll('_', '')), raw };
  }
  if (/^[-+]?\.(inf|Inf|INF)$/.test(raw)) {
    return { kind: 'scalar', tag: 'float', value: raw.startsWith('-') ? -Infinity : Infinity, raw };
  }
  if (/^\.(nan|NaN|NAN)$/.test(raw)) return { kind: 'scalar', tag: 'float', value: NaN, raw };
  if (FLOAT_RE.test(raw) && /[.eE]/.test(raw)) {
    const value = Number(raw.replaceAll('_', ''));
    // A float past float64 range stays a string in yaml.v3.
    if (Number.isFinite(value)) return { kind: 'scalar', tag: 'float', value, raw };
  }
  return { kind: 'scalar', tag: 'str', value: raw, raw };
}

const DOUBLE_ESCAPES = {
  0: '\0', a: '\x07', b: '\b', t: '\t', '\t': '\t', n: '\n', v: '\x0b', f: '\f',
  r: '\r', e: '\x1b', ' ': ' ', '"': '"', '/': '/', '\\': '\\', N: '\x85', _: '\xa0',
};

// A line break inside a quoted scalar folds to a space; each blank line
// after it is a newline of its own.
function foldBreak(text, i) {
  let breaks = 0;
  let j = i;
  while (text[j] === '\n') {
    breaks += 1;
    j += 1;
    while (text[j] === ' ') j += 1;
  }
  return [breaks === 1 ? ' ' : '\n'.repeat(breaks - 1), j];
}

export function decodeDoubleQuoted(text, start) {
  let out = '';
  let i = start + 1;
  for (;;) {
    if (i >= text.length) fail('found unexpected end of stream');
    const ch = text[i];
    if (ch === '"') return [out, i + 1];
    if (ch === '\n') {
      const [folded, next] = foldBreak(text, i);
      out += folded;
      i = next;
      continue;
    }
    if (ch !== '\\') { out += ch; i += 1; continue; }
    const e = text[i + 1];
    if (e === '\n') { i += 2; while (text[i] === ' ') i += 1; continue; }
    if (e === 'x' || e === 'u' || e === 'U') {
      const n = e === 'x' ? 2 : e === 'u' ? 4 : 8;
      const hex = text.slice(i + 2, i + 2 + n);
      if (!new RegExp(`^[0-9a-fA-F]{${n}}$`).test(hex)) fail('did not find URI escaped octet');
      const code = parseInt(hex, 16);
      if (code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) {
        fail('found invalid Unicode character escape code');
      }
      out += String.fromCodePoint(code);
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
      const [folded, next] = foldBreak(text, i);
      out += folded;
      i = next;
      continue;
    }
    out += ch;
    i += 1;
  }
}

// A mapping key's identity once decoded into a string-keyed map: its
// written form (1 and '1' collide, 1 and 01 do not).
export const keyId = (node) => (node.kind === 'scalar'
  ? (node.tag === 'str' ? node.value : node.raw)
  : node.kind);

export function stripComment(text) {
  const at = text.indexOf(' #');
  return at === -1 ? text : text.slice(0, at);
}

// Base64 bytes as a string, invalid UTF-8 replaced byte by byte as Go's
// JSON marshaling of a string holding those bytes replaces it.
function binaryText(raw) {
  const compact = raw.replace(/\s+/g, '');
  if (compact.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(compact)) {
    fail('illegal base64 data');
  }
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const bytes = [];
  for (let i = 0; i < compact.length; i += 4) {
    const chunk = compact.slice(i, i + 4);
    const values = [...chunk].map((ch) => (ch === '=' ? 0 : alphabet.indexOf(ch)));
    const triple = (values[0] << 18) | (values[1] << 12) | (values[2] << 6) | values[3];
    bytes.push((triple >> 16) & 0xff);
    if (chunk[2] !== '=') bytes.push((triple >> 8) & 0xff);
    if (chunk[3] !== '=') bytes.push(triple & 0xff);
  }
  let out = '';
  for (let i = 0; i < bytes.length;) {
    const lead = bytes[i];
    const width = lead < 0x80 ? 1 : lead < 0xc2 ? 0 : lead < 0xe0 ? 2 : lead < 0xf0 ? 3 : lead < 0xf5 ? 4 : 0;
    const rest = bytes.slice(i + 1, i + width);
    if (width === 0 || rest.length < width - 1 || rest.some((b) => (b & 0xc0) !== 0x80)) {
      out += '\ufffd';
      i += 1;
      continue;
    }
    let code = lead & [0, 0x7f, 0x1f, 0x0f, 0x07][width];
    for (const b of rest) code = (code << 6) | (b & 0x3f);
    const floor = [0, 0, 0x80, 0x800, 0x10000][width];
    out += code < floor || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)
      ? '\ufffd'
      : String.fromCodePoint(code);
    i += width;
  }
  return out;
}

/** A scalar node under an explicit tag, as yaml.v3 decodes it. */
export function applyTag(tag, node) {
  const name = tag
    .replace(/^!<tag:yaml\.org,2002:([^>]+)>$/, '$1')
    .replace(/^!!/, '')
    .replace(/^!/, '');
  if (name === 'str') return { kind: 'scalar', tag: 'str', value: node.raw, raw: node.raw };
  if (name === 'binary') {
    const value = binaryText(node.raw);
    return { kind: 'scalar', tag: 'str', value, raw: value };
  }
  if (name === 'timestamp') {
    const stamp = timestampText(node.raw);
    if (stamp === null) fail('cannot unmarshal timestamp');
    return { kind: 'scalar', tag: 'timestamp', value: stamp, raw: node.raw };
  }
  if (name === 'int' || name === 'float' || name === 'bool' || name === 'null') {
    const resolved = resolvePlain(node.raw);
    const ok = name === 'float'
      ? resolved.tag === 'float' || resolved.tag === 'int'
      : resolved.tag === name;
    if (!ok) fail(`cannot unmarshal into ${name}`);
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
