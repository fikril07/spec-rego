// L073-re2 engine: the AST compiled to a small instruction list
// and run as a Pike VM, so matching is linear in the subject (the
// RE2 guarantee a backtracker cannot make: `(a+)+$` against thirty
// a's and a b answers at once) and leftmost-first, with capture
// slots for the leaves that read submatches. Threads are kept in
// priority order; when a thread reaches the match instruction the
// lower-priority threads are cut, which is what makes alternation
// and greediness mean what Go's regexp means by them.

const WORD = /[0-9A-Za-z_]/;

function compile(ast) {
  const prog = [];
  const emit = (instr) => prog.push(instr) - 1;

  function walk(item) {
    switch (item.k) {
      case 'empty':
        break;
      case 'char':
        emit({ op: 'char', test: item.test });
        break;
      case 'assert':
        emit({ op: 'assert', kind: item.kind });
        break;
      case 'concat':
        for (const child of item.items) walk(child);
        break;
      case 'alt': {
        const jumps = [];
        item.branches.forEach((branch, index) => {
          if (index === item.branches.length - 1) {
            walk(branch);
          } else {
            const split = emit({ op: 'split', x: prog.length + 1, y: 0 });
            walk(branch);
            jumps.push(emit({ op: 'jmp', x: 0 }));
            prog[split].y = prog.length;
          }
        });
        for (const jump of jumps) prog[jump].x = prog.length;
        break;
      }
      case 'capture':
        emit({ op: 'save', slot: item.index * 2 });
        walk(item.child);
        emit({ op: 'save', slot: item.index * 2 + 1 });
        break;
      case 'repeat':
        repeat(item);
        break;
      default:
        break;
    }
  }

  function star(child, greedy) {
    const split = emit({ op: 'split', x: 0, y: 0 });
    const body = prog.length;
    walk(child);
    emit({ op: 'jmp', x: split });
    prog[split].x = greedy ? body : prog.length;
    prog[split].y = greedy ? prog.length : body;
  }


  function repeat(item) {
    for (let k = 0; k < item.min; k += 1) walk(item.child);
    if (item.max === -1) {
      star(item.child, item.greedy);
    } else {
      // Nested optionals: a{2,4} is aa(a(a)?)?, so a shorter match
      // never skips a copy a longer one took.
      const extra = item.max - item.min;
      const splits = [];
      for (let k = 0; k < extra; k += 1) {
        const split = emit({ op: 'split', x: 0, y: 0 });
        splits.push(split);
        const body = prog.length;
        walk(item.child);
        prog[split].x = item.greedy ? body : -1;
        prog[split].y = item.greedy ? -1 : body;
      }
      for (const split of splits) {
        if (prog[split].x === -1) prog[split].x = prog.length;
        if (prog[split].y === -1) prog[split].y = prog.length;
      }
    }
  }

  emit({ op: 'save', slot: 0 });
  walk(ast);
  emit({ op: 'save', slot: 1 });
  emit({ op: 'match' });
  return prog;
}

function assertionHolds(kind, points, pos) {
  switch (kind) {
    case 'beginText': return pos === 0;
    case 'endText': return pos === points.length;
    case 'beginLine': return pos === 0 || points[pos - 1] === '\n';
    case 'endLine': return pos === points.length || points[pos] === '\n';
    default: {
      const before = pos > 0 && WORD.test(points[pos - 1]);
      const after = pos < points.length && WORD.test(points[pos]);
      return kind === 'wordB' ? before !== after : before === after;
    }
  }
}

/**
 * A compiled pattern: `test(subject)`, `exec(subject, from)` for
 * the leftmost-first match at or after code-point offset `from`
 * (null when none), `matchAt(subject, from)` anchored there, and
 * `findAll(subject)` walking the non-overlapping matches as Go's
 * regexp does, empty matches included. A match is
 * {index, end, groups} in UTF-16 offsets, groups[0] the whole
 * match and a group that did not take part null.
 */
export function compileEngine(ast, groupCount, groupNames, pattern) {
  const prog = compile(ast);
  const slots = (groupCount + 1) * 2;

  function run(points, from, anchored) {
    let current = [];
    let matched = null;
    const seen = new Set();

    // Iterative epsilon closure in priority (depth-first) order, so
    // a long alternation's split chain cannot exhaust the JS stack.
    function add(list, pc, caps, pos) {
      const stack = [[pc, caps]];
      while (stack.length > 0) {
        const [at, threadCaps] = stack.pop();
        if (seen.has(at)) continue;
        seen.add(at);
        const instr = prog[at];
        if (instr.op === 'jmp') {
          stack.push([instr.x, threadCaps]);
        } else if (instr.op === 'split') {
          stack.push([instr.y, threadCaps]);
          stack.push([instr.x, threadCaps]);
        } else if (instr.op === 'save') {
          const next = threadCaps.slice();
          next[instr.slot] = pos;
          stack.push([at + 1, next]);
        } else if (instr.op === 'assert') {
          if (assertionHolds(instr.kind, points, pos)) {
            stack.push([at + 1, threadCaps]);
          }
        } else {
          list.push({ pc: at, caps: threadCaps });
        }
      }
    }

    for (let pos = from; pos <= points.length; pos += 1) {
      if (matched === null && (!anchored || pos === from)) {
        seen.clear();
        for (const thread of current) seen.add(thread.pc);
        const fresh = [];
        add(fresh, 0, new Array(slots).fill(-1), pos);
        current = current.concat(fresh);
      }
      if (current.length === 0 && (matched !== null || anchored)) break;
      const next = [];
      seen.clear();
      for (const thread of current) {
        const instr = prog[thread.pc];
        if (instr.op === 'match') {
          matched = thread.caps;
          break;
        }
        if (pos < points.length
          && instr.test(points[pos].codePointAt(0), points[pos])) {
          add(next, thread.pc + 1, thread.caps, pos + 1);
        }
      }
      current = next;
      if (pos === points.length) {
        // Threads added at the end may already match.
        for (const thread of current) {
          if (prog[thread.pc].op === 'match') {
            matched = thread.caps;
            break;
          }
        }
      }
    }
    return matched;
  }

  function toMatch(subject, points, caps) {
    const offsets = [0];
    for (const ch of points) offsets.push(offsets[offsets.length - 1] + ch.length);
    const groups = [];
    for (let index = 0; index <= groupCount; index += 1) {
      const start = caps[index * 2];
      const end = caps[index * 2 + 1];
      if (start === -1 || end === -1) {
        groups.push(null);
      } else {
        groups.push({
          index: offsets[start],
          end: offsets[end],
          text: subject.slice(offsets[start], offsets[end]),
        });
      }
    }
    return { index: groups[0].index, end: groups[0].end, groups };
  }

  function search(subject, from, anchored) {
    const points = [...subject];
    const caps = run(points, from, anchored);
    return caps === null ? null : toMatch(subject, points, caps);
  }

  return {
    pattern,
    groupCount,
    groupNames,
    test: (subject) => search(subject, 0, false) !== null,
    exec: (subject, from = 0) => search(subject, from, false),
    matchAt: (subject, from = 0) => search(subject, from, true),
    findAll(subject) {
      const points = [...subject];
      const matches = [];
      let pos = 0;
      let previousEnd = -1;
      while (pos <= points.length) {
        const caps = run(points, pos, false);
        if (caps === null) break;
        const match = toMatch(subject, points, caps);
        const startCp = caps[0];
        const endCp = caps[1];
        if (startCp === endCp && endCp === previousEnd) {
          pos = endCp + 1;
          continue;
        }
        matches.push(match);
        previousEnd = endCp;
        pos = endCp === startCp ? endCp + 1 : endCp;
      }
      return matches;
    },
  };
}
