// A YAML reader for METADATA blocks, following gopkg.in/yaml.v3 as OPA uses
// it: block mappings and sequences, flow collections, plain / single-quoted /
// double-quoted / block scalars, anchors, aliases, merge keys, tags, and
// yaml.v3's scalar resolution (yes/on are strings, timestamps are times,
// a leading zero is octal). A node is {kind: 'scalar', tag, value, raw},
// {kind: 'seq', items} or {kind: 'map', entries: [[keyNode, valueNode]]}.
// Anything malformed throws YamlError; the caller reports a parse error.


import { BlockReader } from './yaml-block.js';
import { FlowParser } from './yaml-flow.js';
import {
  decodeDoubleQuoted, decodeSingleQuoted, fail, keyId, resolvePlain,
  stripComment, YamlError,
} from './yaml-scalars.js';

export { YamlError };

class Parser extends BlockReader {

  // The first document of the text, or a null scalar for an empty one.
  parse() {
    let next = this.peekLine();
    let directed = false;
    while (next !== null && next.line.trimStart().startsWith('%')) {
      const directive = next.line.trim();
      if (!/^%YAML 1\.1$/.test(directive) && !/^%TAG \S+ \S+$/.test(directive)) {
        fail('found incompatible YAML document');
      }
      directed = true;
      this.pos = next.index + 1;
      next = this.peekLine();
    }
    if (next !== null && (next.line.trim() === '---' || next.line.trimStart().startsWith('--- '))) {
      const rest = next.line.trimStart().slice(3).trim();
      this.pos = next.index + 1;
      if (rest !== '' && !rest.startsWith('#')) {
        const node = this.parseInlineText(rest, next.indent - 1, next.indent);
        // A flow mapping document ends the read: trailing lines are unread.
        if (!/^(&\S+\s+|!\S+\s+)*\{/.test(rest)) this.checkRest();
        return node;
      }
      next = this.peekLine();
    } else if (directed) {
      fail('did not find expected <document start>');
    } else if (next !== null && next.line.trim() === '...') {
      fail('did not find expected node content');
    }
    if (next === null || next.line.trim() === '...') return resolvePlain('');
    if (next.line.includes('\t') && /^\s*\t/.test(next.line)) fail('found a tab character that violates indentation');
    const node = this.parseBlock(next.indent);
    if (!/^(&\S+\s+|!\S+\s+)*\{/.test(next.line.slice(next.indent))) this.checkRest();
    return node;
  }

  checkRest() {
    const rest = this.peekLine();
    if (rest !== null && rest.line.trim() !== '...' && rest.line.trim() !== '---') {
      fail('mapping values are not allowed in this context');
    }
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
    if (/^\?[ \t]/.test(content)) return ['?', content.slice(2)];
    let depth = 0;
    for (let i = 0; i < content.length; i += 1) {
      const ch = content[i];
      if (ch === '"' || ch === "'") {
        const [, end] = ch === '"' ? decodeDoubleQuoted(content, i) : decodeSingleQuoted(content, i);
        i = end - 1;
      } else if ('[{'.includes(ch)) depth += 1;
      else if (']}'.includes(ch)) depth -= 1;
      else if (ch === ':' && depth === 0 && /[ \t]/.test(content[i + 1] ?? ' ')) {
        const key = content.slice(0, i).trim();
        return key === '' ? null : [key, content.slice(i + 1).trim()];
      } else if (ch === '#' && depth === 0 && content[i - 1] === ' ') return null;
    }
    return null;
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
      let value = null;
      if (keyText === '?') {
        if (this.mappingKey(rest) !== null) fail('mapping values are not allowed in this context');
        key = this.parseFlowOrScalar(rest);
        const colon = this.peekLine();
        if (colon !== null && colon.indent === indent && colon.line.slice(indent).startsWith(':')) {
          valueText = colon.line.slice(indent + 1).trim();
          this.pos = colon.index + 1;
        } else {
          // An explicit key with no ':' entry has a null value (!!set).
          value = resolvePlain('');
        }
      } else {
        key = this.parseFlowOrScalar(keyText);
      }
      if (value === null) {
        value = valueText === ''
          ? this.parseNested(indent)
          : this.parseInlineText(valueText, indent);
      }
      this.addEntry(entries, seen, key, value);
    }
    if (entries.length === 0) fail('did not find expected key');
    return { kind: 'map', entries };
  }

  addEntry(entries, seen, key, value) {
    if (key.kind === 'scalar' && key.raw === '<<') {
      if (seen.has('<<')) fail('mapping key "<<" already defined');
      seen.set('<<', { index: -1, explicit: true });
      this.mergeInto(entries, seen, value);
      return;
    }
    const id = keyId(key);
    const prior = seen.get(id);
    if (key.kind === 'scalar' && prior?.explicit) {
      fail(`mapping key "${key.raw}" already defined`);
    }
    if (prior !== undefined && key.kind === 'scalar') {
      // An explicit key overrides a merged one, wherever it stands.
      entries[prior.index] = [key, value];
      prior.explicit = true;
      return;
    }
    seen.set(id, { index: entries.length, explicit: true });
    entries.push([key, value]);
  }

  mergeInto(entries, seen, value) {
    const sources = value.kind === 'seq' ? value.items : [value];
    for (const source of sources) {
      if (source.kind !== 'map') fail('cannot merge a non-mapping');
      for (const [k, v] of source.entries) {
        const id = keyId(k);
        if (!seen.has(id)) {
          seen.set(id, { index: entries.length, explicit: false });
          entries.push([k, v]);
        }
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
    const [anchor, tag, rest] = this.properties(text);
    let node;
    if (rest === '' || rest.startsWith('#')) {
      node = this.parseNested(parentIndent);
    } else if (rest.startsWith('|') || rest.startsWith('>')) {
      const value = this.parseBlockScalar(rest, parentIndent);
      node = { kind: 'scalar', tag: 'str', value, raw: value };
    } else if (rest.startsWith('*')) {
      const name = rest.slice(1).split(/\s/)[0];
      if (!this.anchors.has(name)) fail(`unknown anchor '${name}' referenced`);
      node = this.anchors.get(name);
    } else if (rest.startsWith('[') || rest.startsWith('{') || rest.startsWith('"') || rest.startsWith("'")) {
      node = this.parseFlowOrScalar(this.gatherFlow(rest));
    } else {
      node = this.parsePlainScalar(rest, parentIndent, ownIndent);
    }
    return this.finish(node, anchor, tag);
  }

  parsePlainScalar(rest, parentIndent, ownIndent) {
    if (/^[-?:](\s|$)/.test(rest) || '%@`,'.includes(rest[0])) {
      fail('found character that cannot start any token');
    }
    // A plain scalar; more-indented lines that open no entry fold into it,
    // a blank line between them becoming a newline.
    let value = stripComment(rest).trim();
    for (;;) {
      const next = this.peekLine();
      if (next === null || next.indent <= parentIndent) break;
      const content = next.line.slice(next.indent);
      if (this.mappingKey(content) !== null && next.indent === ownIndent) break;
      if (content === '-' || content.startsWith('- ')) break;
      const blanks = next.index - this.pos;
      this.pos = next.index + 1;
      value += blanks === 0
        ? ` ${stripComment(content).trim()}`
        : `${'\n'.repeat(blanks)}${stripComment(content).trim()}`;
    }
    if (value.includes(': ')) fail('mapping values are not allowed in this context');
    return resolvePlain(value);
  }

  parseFlowOrScalar(text) {
    const [anchor, tag, rest] = this.properties(text);
    let node;
    if (rest === '') node = resolvePlain('');
    else if (!'[{\'"*'.includes(rest[0])) node = resolvePlain(stripComment(rest).trim());
    else {
      const flow = new FlowParser(rest, this.anchors);
      node = flow.parseNode();
      flow.skipSpace();
      if (!flow.atEnd()) fail('did not find expected node content');
    }
    return this.finish(node, anchor, tag);
  }
}

export function parseYaml(text) {
  if (text.includes('\ufeff')) fail('found character that cannot start any token');
  if (text.includes('\t')) {
    for (const line of text.split('\n')) {
      if (/^\s*\t/.test(line) || line.startsWith('\t')) fail('found a tab character that violates indentation');
    }
  }
  return new Parser(text).parse();
}
