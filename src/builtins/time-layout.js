// L091-time-layout: `time.parse_ns` and `time.format` with Go's
// reference layouts, in UTC. A layout argument that names one of
// OPA's known layouts (ANSIC, UnixDate, RubyDate, RFC822, RFC822Z,
// RFC850, RFC1123, RFC1123Z, RFC3339, RFC3339Nano) stands for that
// layout; any other text is the layout itself. `time.format` takes a
// nanosecond time as a number, [ns, tz] or [ns, tz, layout], with
// RFC3339Nano the default layout; only UTC (or the empty zone) is
// read here, and another zone name is refused as unknown.

import { num, toBigInt } from '../core/number.js';
import { builtinError, operandError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { isNumber, typeName } from '../core/value.js';
import { civilOf } from './time-rfc3339.js';
import { formatWithLayout } from './time-layout/format.js';
import { layoutOf } from './time-layout/layout.js';
import { LayoutParseError, parseWithLayout } from './time-layout/parse.js';

const MIN_NS = -(2n ** 63n);
const MAX_NS = 2n ** 63n - 1n;

// The [ns, tz, layout] operand of time.format, with OPA's checks in
// OPA's order: the shape and element types first, then the zone, then
// the timestamp's range. Extra array elements are ignored.
function formatOperand(value) {
  const name = 'time.format';
  let nsValue = value;
  let tz = '';
  let layout = '';
  if (Array.isArray(value) && value.length > 0) {
    [nsValue] = value;
    if (!isNumber(nsValue)) {
      throw operandError(name, 1, `must be number but got ${typeName(nsValue)}`);
    }
    if (value.length > 1) {
      tz = value[1];
      if (typeof tz !== 'string') {
        throw operandError(name, 1, `must be string but got ${typeName(tz)}`);
      }
    }
    if (value.length > 2) layout = value[2];
  } else if (!isNumber(value)) {
    throw operandError(
      name, 1,
      'must be either number (ns) or [number (ns), string (tz)] '
      + `but got ${typeName(value)}`,
    );
  }
  if (tz !== '' && tz !== 'UTC' && tz !== 'Local') {
    throw builtinError(name, `unknown time zone ${tz}`);
  }
  if (typeof layout !== 'string') {
    throw operandError(name, 1, `must be string but got ${typeName(layout)}`);
  }
  const ns = toBigInt(nsValue);
  if (ns === null || ns < MIN_NS || ns > MAX_NS) {
    throw builtinError(name, 'timestamp too big');
  }
  return { ns, layout };
}

defineBuiltin('time.parse_ns', {
  fn: ([layout, value]) => {
    operandOf('time.parse_ns', 1, layout, 'string');
    operandOf('time.parse_ns', 2, value, 'string');
    try {
      return num(parseWithLayout(layoutOf(layout), value));
    } catch (err) {
      if (err instanceof LayoutParseError) {
        throw builtinError('time.parse_ns', err.message);
      }
      throw err;
    }
  },
});

defineBuiltin('time.format', {
  fn: ([value]) => {
    const { ns, layout } = formatOperand(value);
    const effective = layout === '' ? 'RFC3339Nano' : layout;
    return formatWithLayout(layoutOf(effective), civilOf(ns));
  },
});
