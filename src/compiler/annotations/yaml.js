// A YAML reader for METADATA blocks, following gopkg.in/yaml.v3 as OPA uses
// it: block mappings and sequences, flow collections, plain / single-quoted /
// double-quoted / block scalars, anchors, aliases, merge keys, tags, and
// yaml.v3's scalar resolution (yes/on are strings, timestamps are times,
// a leading zero is octal). A node is {kind: 'scalar', tag, value, raw},
// {kind: 'seq', items} or {kind: 'map', entries: [[keyNode, valueNode]]}.
// Anything malformed throws YamlError; the caller reports a parse error.


import { FlowParser } from './yaml-flow.js';
import {
  applyTag, decodeDoubleQuoted, decodeSingleQuoted, fail, flowBalanced,
  resolvePlain, stripComment, YamlError,
} from './yaml-scalars.js';

export { YamlError };

const indentOf = (line) => /^ */.exec(line)[0].length;
const isBlank = (line) => line.trim() === '' || line.trimStart().startsWith('#');

class Parser {
  constructor(text) {
    this.lines = text.split('\n');
    this.pos = 0;
    this.anchors = new Map();
  }

  peekLine() {
    let i = this.pos;
    while (i < this.lines.length && isBlank(this.lines[i])) i += 1;
    return i < this.lines.length ? { index: i, line: this.lines[i], indent: indentOf(this.lines[i]) } : null;
  }

  // The first document of the text, or a null scalar for an empty one.
  parse() {
    let next = this.peekLine();
    if (next !== null && next.line.trim() === '---') { this.pos = next.index + 1; next = this.peekLine(); }
    if (next === null || next.line.trim() === '...') return resolvePlain('');
    if (next.line.includes('\t') && /^\s*\t/.test(next.line)) fail('found a tab character that violates indentation');
    const node = this.parseBlock(next.indent);
    const rest = this.peekLine();
    if (rest !== null && rest.line.trim() !== '...' && rest.line.trim() !== '---') {
      fail('mapping values are not allowed in this context');
    }
    return node;
  }

  parseBlock(minIndent) {
    const next = this.peekLine();
    if (next === null) return resolvePlain('');
    const { line, indent } = next;
    if (indent < minIndent) return resolvePlain('');
    const content = line.slice(indent);
    if (content === '-' || content.startsWith('- ')) return this.parseSeq(indent);
    if (this.mappingKey(content) !== null) return this.parseMap(indent);
    // A lone scalar (possibly flow, quoted, or a plain multi-line one).
    this.pos = next.index;
    return this.parseInlineValue(minIndent, indent);
  }

  // [keyText, restText] when `content` opens a mapping entry, else null.
  mappingKey(content) {
    if (content.startsWith('? ')) return ['?', content.slice(2)];
    let depth = 0;
    for (let i = 0; i < content.length; i += 1) {
      const ch = content[i];
      if (ch === '"' || ch === "'") {
        const [, end] = ch === '"' ? decodeDoubleQuoted(content, i) : decodeSingleQuoted(content, i);
        i = end - 1;
      } else if (ch === '[' || ch === '{') depth += 1;
      else if (ch === ']' || ch === '}') depth -= 1;
      else if (ch === ':' && depth === 0 && (i + 1 === content.length || content[i + 1] === ' ')) {
        const key = content.slice(0, i).trim();
        if (key === '') return null;
        return [key, content.slice(i + 1).trim()];
      } else if (ch === '#' && i > 0 && content[i - 1] === ' ' && depth === 0) return null;
    }
    return null;
  }

  parseSeq(indent) {
    const items = [];
    for (;;) {
      const next = this.peekLine();
      if (next === null || next.indent !== indent) break;
      const content = next.line.slice(indent);
      if (!(content === '-' || content.startsWith('- '))) break;
      const rest = content.slice(1).trimStart();
      const restIndent = indent + (content.length - rest.length);
      this.pos = next.index;
      if (rest === '') {
        this.pos = next.index + 1;
        const inner = this.peekLine();
        items.push(inner !== null && inner.indent > indent ? this.parseBlock(inner.indent) : resolvePlain(''));
      } else if (this.mappingKey(rest) !== null) {
        // A mapping whose first entry shares the dash line: rewrite the line
        // in place at its own indent and read the mapping from there.
        this.lines[next.index] = ' '.repeat(restIndent) + rest;
        items.push(this.parseMap(restIndent));
      } else {
        this.lines[next.index] = ' '.repeat(restIndent) + rest;
        items.push(this.parseInlineValue(indent, restIndent));
      }
    }
    return { kind: 'seq', items };
  }

  parseMap(indent) {
    const entries = [];
    const seen = new Map();
    for (;;) {
      const next = this.peekLine();
      if (next === null || next.indent !== indent) break;
      const content = next.line.slice(indent);
      if (content === '...' || content === '---') break;
      const found = this.mappingKey(content);
      if (found === null) break;
      const [keyText, rest] = found;
      this.pos = next.index + 1;
      let key;
      let valueText = rest;
      if (keyText === '?') {
        key = this.parseFlowOrScalar(rest);
        const colon = this.peekLine();
        if (colon === null || colon.indent !== indent || !colon.line.slice(indent).startsWith(':')) {
          fail('did not find expected node content');
        }
        valueText = colon.line.slice(indent + 1).trim();
        this.pos = colon.index + 1;
      } else {
        key = this.parseFlowOrScalar(keyText);
      }
      const value = valueText === ''
        ? this.parseNested(indent)
        : this.parseInlineText(valueText, indent);
      if (key.kind === 'scalar' && key.raw === '<<') {
        this.mergeInto(entries, seen, value);
        continue;
      }
      const id = key.kind === 'scalar' ? `${key.tag}:${String(key.value)}` : key.kind;
      if (key.kind === 'scalar' && seen.has(id)) fail(`mapping key "${key.raw}" already defined`);
      seen.set(id, entries.length);
      entries.push([key, value]);
    }
    if (entries.length === 0) fail('did not find expected key');
    return { kind: 'map', entries };
  }

  mergeInto(entries, seen, value) {
    const sources = value.kind === 'seq' ? value.items : [value];
    for (const source of sources) {
      if (source.kind !== 'map') fail('cannot merge a non-mapping');
      for (const [k, v] of source.entries) {
        const id = k.kind === 'scalar' ? `${k.tag}:${String(k.value)}` : k.kind;
        if (!seen.has(id)) { seen.set(id, entries.length); entries.push([k, v]); }
      }
    }
  }

  // The value of a mapping entry with nothing after the colon: a nested
  // block, a sequence at the entry's own indent, or null.
  parseNested(indent) {
    const next = this.peekLine();
    if (next === null) return resolvePlain('');
    const content = next.line.slice(next.indent);
    if (next.indent === indent && (content === '-' || content.startsWith('- '))) {
      return this.parseSeq(indent);
    }
    if (next.indent > indent) return this.parseBlock(next.indent);
    return resolvePlain('');
  }

  // A value written on the current line (this.pos at it), with any plainer
  // continuation lines folded in.
  parseInlineValue(parentIndent, ownIndent) {
    const line = this.lines[this.pos];
    const text = line.slice(ownIndent).trim();
    this.pos += 1;
    return this.parseInlineText(text, parentIndent, ownIndent);
  }

  parseInlineText(text, parentIndent, ownIndent = parentIndent + 1) {
    let rest = text;
    let anchor = null;
    let tag = null;
    for (;;) {
      const m = /^(&[^\s[\]{},]+|![^\s[\]{},]*)\s+/.exec(rest);
      if (m === null) break;
      if (m[1].startsWith('&')) anchor = m[1].slice(1);
      else tag = m[1];
      rest = rest.slice(m[0].length);
    }
    let node;
    if (rest === '') {
      node = this.parseNested(parentIndent);
    } else if (rest.startsWith('|') || rest.startsWith('>')) {
      node = { kind: 'scalar', tag: 'str', value: this.parseBlockScalar(rest, parentIndent), raw: rest };
    } else if (rest.startsWith('*')) {
      const name = rest.slice(1).split(/\s/)[0];
      if (!this.anchors.has(name)) fail(`unknown anchor '${name}' referenced`);
      node = this.anchors.get(name);
    } else if (rest.startsWith('[') || rest.startsWith('{') || rest.startsWith('"') || rest.startsWith("'")) {
      node = this.parseFlowOrScalar(this.gatherFlow(rest));
    } else {
      node = this.parsePlainScalar(rest, parentIndent, ownIndent);
    }
    if (tag !== null && node.kind === 'scalar') node = applyTag(tag, node);
    if (anchor !== null) this.anchors.set(anchor, node);
    return node;
  }

  // Flow/quoted text may run over following lines until it balances.
  parsePlainScalar(rest, parentIndent, ownIndent) {
    // A plain scalar; more-indented lines that open no entry fold into it.
    let value = stripComment(rest).trim();
    for (;;) {
      const next = this.peekLine();
      if (next === null || next.indent <= parentIndent) break;
      const content = next.line.slice(next.indent);
      if (this.mappingKey(content) !== null && next.indent === ownIndent) break;
      if (content === '-' || content.startsWith('- ')) break;
      this.pos = next.index + 1;
      value += ` ${stripComment(content).trim()}`;
    }
    if (value.includes(': ')) fail('mapping values are not allowed in this context');
    return resolvePlain(value);
  }

  gatherFlow(text) {
    let gathered = text;
    while (!flowBalanced(gathered)) {
      if (this.pos >= this.lines.length) break;
      gathered += `\n${this.lines[this.pos]}`;
      this.pos += 1;
    }
    return gathered;
  }

  parseBlockScalar(header, parentIndent) {
    const m = /^([|>])([+-]?)([0-9]?)\s*(?:#.*)?$/.exec(header);
    if (m === null) fail('did not find expected comment or line break');
    const [, style, chomp, digit] = m;
    const collected = [];
    let blockIndent = digit === '' ? null : parentIndent + Number(digit);
    while (this.pos < this.lines.length) {
      const line = this.lines[this.pos];
      if (line.trim() === '') { collected.push(''); this.pos += 1; continue; }
      const indent = indentOf(line);
      if (blockIndent === null) {
        if (indent <= parentIndent) break;
        blockIndent = indent;
      }
      if (indent < blockIndent) break;
      collected.push(line.slice(blockIndent));
      this.pos += 1;
    }
    let trailing = 0;
    while (collected.length > 0 && collected[collected.length - 1] === '') {
      collected.pop();
      trailing += 1;
    }
    let body;
    if (style === '|') body = collected.join('\n');
    else {
      body = '';
      collected.forEach((line, i) => {
        if (i === 0) body = line;
        else if (line === '') body += '\n';
        else if (collected[i - 1] === '') body += line;
        else body += ` ${line}`;
      });
    }
    if (chomp === '-') return body;
    if (chomp === '+') return body === '' ? '\n'.repeat(trailing) : `${body}\n${'\n'.repeat(trailing)}`;
    return body === '' ? '' : `${body}\n`;
  }

  parseFlowOrScalar(text) {
    if (!'[{\'"*'.includes(text[0] ?? '')) return resolvePlain(stripComment(text).trim());
    const flow = new FlowParser(text, this.anchors);
    const node = flow.parseNode();
    flow.skipSpace();
    if (!flow.atEnd()) fail('did not find expected node content');
    return node;
  }
}


export function parseYaml(text) {
  if (text.includes('\t')) {
    for (const line of text.split('\n')) {
      if (/^\s*\t/.test(line) || line.startsWith('\t')) fail('found a tab character that violates indentation');
    }
  }
  return new Parser(text).parse();
}
