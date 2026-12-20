// The block-structure half of the YAML reader (see yaml.js): line
// peeking, block sequences, anchor/tag properties, flow gathering and
// block scalars. The Parser in yaml.js extends this with documents,
// block mappings and inline values, which these methods call back into.

import { applyTag, fail, flowBalanced, resolvePlain } from './yaml-scalars.js';

export const indentOf = (line) => /^ */.exec(line)[0].length;
const isBlank = (line) => line.trim() === '' || line.trimStart().startsWith('#');
const PROPERTY_RE = /^(&[^\s[\]{},]+|!<[^>]*>|![^\s[\]{},]*)(?:\s+|$)/;

export class BlockReader {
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
      } else if (rest === '-' || rest.startsWith('- ')) {
        this.lines[next.index] = ' '.repeat(restIndent) + rest;
        items.push(this.parseSeq(restIndent));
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

  // Anchor/tag properties at the head of `text`: [anchor, tag, rest].
  properties(text) {
    let rest = text;
    let anchor = null;
    let tag = null;
    for (;;) {
      const m = PROPERTY_RE.exec(rest);
      if (m === null) break;
      if (m[1].startsWith('&')) {
        anchor = m[1].slice(1);
        if (!/^[A-Za-z0-9_-]+$/.test(anchor)) fail('found character that cannot start any token');
      } else tag = m[1];
      rest = rest.slice(m[0].length);
    }
    return [anchor, tag, rest];
  }

  finish(node, anchor, tag) {
    let out = node;
    if (tag !== null && out.kind === 'scalar') out = applyTag(tag, out);
    if (anchor !== null) this.anchors.set(anchor, out);
    return out;
  }

  // Flow/quoted text may run over following lines until it balances.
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
      // Folded: a break between plain lines is a space, but a break next
      // to a blank or more-indented line stays a newline.
      const more = (line) => line.startsWith(' ');
      body = '';
      collected.forEach((line, i) => {
        if (i === 0) body = line;
        else if (line === '') body += '\n';
        else if (collected[i - 1] === '') body += line;
        else if (more(line) || more(collected[i - 1])) body += `\n${line}`;
        else body += ` ${line}`;
      });
    }
    if (chomp === '-') return body;
    if (chomp === '+') return body === '' ? '\n'.repeat(trailing) : `${body}\n${'\n'.repeat(trailing)}`;
    return body === '' ? '' : `${body}\n`;
  }
}
