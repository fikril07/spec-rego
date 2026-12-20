// The YAML flow reader: [a, b], {k: v}, quoted and plain scalars inside
// them, anchors, aliases and merge keys.

import {
  applyTag, decodeDoubleQuoted, decodeSingleQuoted, fail, keyId, resolvePlain,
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

  // Anchor/tag properties: [anchor, tag, emptyNode], where emptyNode is
  // the null node an anchor alone stands for, else null.
  properties() {
    let anchor = null;
    let tag = null;
    for (;;) {
      const m = /^(&[^\s[\]{},]+|!<[^>]*>|![^\s[\]{},]*)(?=[\s[\]{},]|$)/
        .exec(this.text.slice(this.i));
      if (m === null) return [anchor, tag, null];
      if (m[1].startsWith('&')) {
        anchor = m[1].slice(1);
        if (!/^[A-Za-z0-9_-]+$/.test(anchor)) fail('found character that cannot start any token');
      } else tag = m[1];
      this.i += m[0].length;
      this.skipSpace();
      // An anchor with nothing after it anchors a null node; a tag alone
      // in flow is malformed.
      if (this.atEnd() || ',]}'.includes(this.text[this.i])) {
        if (tag !== null) fail('did not find expected node content');
        const node = resolvePlain('');
        if (anchor !== null) this.anchors.set(anchor, node);
        return [anchor, tag, node];
      }
    }
  }

  parseNode() {
    this.skipSpace();
    const [anchor, tag, empty] = this.properties();
    if (empty !== null) return empty;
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
      // A colon ends a plain scalar only before a space: {a:} keys on "a:".
      if (ch === ':' && ' \t\n'.includes(this.text[this.i + 1] ?? ' ')) break;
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
      let explicit = true;
      if (this.text[this.i] === ',' || this.text[this.i] === ']') {
        items.push(resolvePlain(''));
        explicit = false;
      } else {
        // A single-pair mapping inside a flow sequence: [key: value].
        const first = this.parseNode();
        this.skipSpace();
        if (this.text[this.i] === ':') {
          this.i += 1;
          const value = this.parseNode();
          items.push({ kind: 'map', entries: [[first, value]] });
        } else {
          items.push(first);
        }
      }
      this.skipSpace();
      if (this.text[this.i] === ',') {
        this.i += 1;
        this.skipSpace();
        // A trailing comma after a real entry adds nothing.
        if (explicit && this.text[this.i] === ']') {
          this.i += 1;
          return { kind: 'seq', items };
        }
        continue;
      }
      if (this.text[this.i] === ']') { this.i += 1; return { kind: 'seq', items }; }
      fail("did not find expected ',' or ']'");
    }
  }

  parseMap() {
    this.i += 1;
    const entries = [];
    const seen = new Map();
    this.skipSpace();
    if (this.text[this.i] === '}') { this.i += 1; return { kind: 'map', entries }; }
    for (;;) {
      this.skipSpace();
      if (this.text[this.i] === ':') fail('did not find expected node content');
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
      if (this.text[this.i] === ',') {
        this.i += 1;
        this.skipSpace();
        if (key.raw !== '' && this.text[this.i] === '}') {
          this.i += 1;
          return { kind: 'map', entries };
        }
        continue;
      }
      if (this.text[this.i] === '}') { this.i += 1; return { kind: 'map', entries }; }
      fail("did not find expected ',' or '}'");
    }
  }

  addEntry(entries, seen, key, value) {
    if (key.kind === 'scalar' && key.raw === '<<') {
      if (seen.has('<<')) fail('mapping key "<<" already defined');
      seen.set('<<', { index: -1, explicit: true });
      const sources = value.kind === 'seq' ? value.items : [value];
      for (const source of sources) {
        if (source.kind !== 'map') fail('cannot merge a non-mapping');
        for (const [k, v] of source.entries) {
          const kid = keyId(k);
          if (!seen.has(kid)) {
            seen.set(kid, { index: entries.length, explicit: false });
            entries.push([k, v]);
          }
        }
      }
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
}
