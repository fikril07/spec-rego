// The YAML flow reader: [a, b], {k: v}, quoted and plain scalars inside
// them, anchors, aliases and merge keys.

import {
  applyTag, decodeDoubleQuoted, decodeSingleQuoted, fail, resolvePlain,
} from './yaml-scalars.js';

export class FlowParser {
  constructor(text, anchors) {
    this.text = text;
    this.i = 0;
    this.anchors = anchors;
  }

  atEnd() { return this.i >= this.text.length; }

  skipSpace() {
    for (;;) {
      while (!this.atEnd() && ' \t\n'.includes(this.text[this.i])) this.i += 1;
      if (this.text[this.i] === '#') {
        while (!this.atEnd() && this.text[this.i] !== '\n') this.i += 1;
        continue;
      }
      return;
    }
  }

  parseNode() {
    this.skipSpace();
    let anchor = null;
    let tag = null;
    for (;;) {
      const m = /^(&[^\s[\]{},]+|![^\s[\]{},]*)\s+/.exec(this.text.slice(this.i));
      if (m === null) break;
      if (m[1].startsWith('&')) anchor = m[1].slice(1);
      else tag = m[1];
      this.i += m[0].length;
      this.skipSpace();
    }
    let node;
    const ch = this.text[this.i];
    if (ch === '[') node = this.parseSeq();
    else if (ch === '{') node = this.parseMap();
    else if (ch === '"') {
      const [value, end] = decodeDoubleQuoted(this.text, this.i);
      this.i = end;
      node = { kind: 'scalar', tag: 'str', value, raw: value };
    } else if (ch === "'") {
      const [value, end] = decodeSingleQuoted(this.text, this.i);
      this.i = end;
      node = { kind: 'scalar', tag: 'str', value, raw: value };
    } else if (ch === '*') {
      const m = /^\*([^\s[\]{},]+)/.exec(this.text.slice(this.i));
      if (m === null || !this.anchors.has(m[1])) fail(`unknown anchor '${m?.[1]}' referenced`);
      this.i += m[0].length;
      node = this.anchors.get(m[1]);
    } else {
      node = resolvePlain(this.parsePlain());
    }
    if (tag !== null && node.kind === 'scalar') node = applyTag(tag, node);
    if (anchor !== null) this.anchors.set(anchor, node);
    return node;
  }

  parsePlain() {
    const start = this.i;
    while (!this.atEnd()) {
      const ch = this.text[this.i];
      if (ch === ',' || ch === ']' || ch === '}') break;
      if (ch === ':' && ' ,]}'.includes(this.text[this.i + 1] ?? ' ')) break;
      if (ch === '#' && this.text[this.i - 1] === ' ') break;
      this.i += 1;
    }
    const raw = this.text.slice(start, this.i).trim().replace(/\s*\n\s*/g, ' ');
    if (raw === '' && this.text[this.i] !== ':' && this.text[this.i] !== ',') {
      fail('did not find expected node content');
    }
    return raw;
  }

  parseSeq() {
    this.i += 1;
    const items = [];
    this.skipSpace();
    if (this.text[this.i] === ']') { this.i += 1; return { kind: 'seq', items }; }
    for (;;) {
      this.skipSpace();
      if (this.text[this.i] === ',' || this.text[this.i] === ']') items.push(resolvePlain(''));
      else {
        // A single-pair mapping inside a flow sequence: [key: value].
        const save = this.i;
        const first = this.parseNode();
        this.skipSpace();
        if (this.text[this.i] === ':') {
          this.i += 1;
          const value = this.parseNode();
          items.push({ kind: 'map', entries: [[first, value]] });
        } else {
          void save;
          items.push(first);
        }
      }
      this.skipSpace();
      if (this.text[this.i] === ',') { this.i += 1; continue; }
      if (this.text[this.i] === ']') { this.i += 1; return { kind: 'seq', items }; }
      fail("did not find expected ',' or ']'");
    }
  }

  parseMap() {
    this.i += 1;
    const entries = [];
    const seen = new Set();
    this.skipSpace();
    if (this.text[this.i] === '}') { this.i += 1; return { kind: 'map', entries }; }
    for (;;) {
      this.skipSpace();
      let key;
      let value;
      if (this.text[this.i] === '?') {
        this.i += 1;
        key = this.parseNode();
        this.skipSpace();
        if (this.text[this.i] !== ':') fail("did not find expected ':'");
        this.i += 1;
        value = this.parseNode();
      } else {
        key = this.parseNode();
        this.skipSpace();
        if (this.text[this.i] === ':') {
          this.i += 1;
          this.skipSpace();
          value = ',}'.includes(this.text[this.i] ?? '}') ? resolvePlain('') : this.parseNode();
        } else value = resolvePlain('');
      }
      this.addEntry(entries, seen, key, value);
      this.skipSpace();
      if (this.text[this.i] === ',') { this.i += 1; continue; }
      if (this.text[this.i] === '}') { this.i += 1; return { kind: 'map', entries }; }
      fail("did not find expected ',' or '}'");
    }
  }

  addEntry(entries, seen, key, value) {
    const id = key.kind === 'scalar' ? `${key.tag}:${String(key.value)}` : key.kind;
    if (key.kind === 'scalar' && key.raw === '<<') {
      const sources = value.kind === 'seq' ? value.items : [value];
      for (const source of sources) {
        if (source.kind !== 'map') fail('cannot merge a non-mapping');
        for (const [k, v] of source.entries) {
          const kid = k.kind === 'scalar' ? `${k.tag}:${String(k.value)}` : k.kind;
          if (!seen.has(kid)) { seen.add(kid); entries.push([k, v]); }
        }
      }
    } else {
      if (key.kind === 'scalar' && seen.has(id)) fail(`mapping key "${key.raw}" already defined`);
      seen.add(id);
      entries.push([key, value]);
    }
  }
}
