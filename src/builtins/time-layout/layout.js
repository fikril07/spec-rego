// Go's reference-time layout chunks (time/format.go's nextStdChunk):
// a layout is literal text interleaved with the pieces of
// `Mon Jan 2 15:04:05 2006` and their variants. The short alphabetic
// chunks (Jan, Mon) are not recognised when a lowercase letter
// follows them, so `Janx` is literal text while `Januaryx` is the long
// month and a literal x. Zone chunks come in numeric (-0700 and its
// colon/second forms) and ISO (Z0700, where Z stands for UTC) shapes,
// and a point or comma followed by a run of 0s or 9s is a fractional
// second of that width.

export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December',
];
export const WEEKDAYS = [
  'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday',
  'Saturday',
];

export const NAMED_LAYOUTS = {
  ANSIC: 'Mon Jan _2 15:04:05 2006',
  UnixDate: 'Mon Jan _2 15:04:05 MST 2006',
  RubyDate: 'Mon Jan 02 15:04:05 -0700 2006',
  RFC822: '02 Jan 06 15:04 MST',
  RFC822Z: '02 Jan 06 15:04 -0700',
  RFC850: 'Monday, 02-Jan-06 15:04:05 MST',
  RFC1123: 'Mon, 02 Jan 2006 15:04:05 MST',
  RFC1123Z: 'Mon, 02 Jan 2006 15:04:05 -0700',
  RFC3339: '2006-01-02T15:04:05Z07:00',
  RFC3339Nano: '2006-01-02T15:04:05.999999999Z07:00',
};

/** The layout a name stands for, or the text itself as a layout. */
export function layoutOf(text) {
  return Object.hasOwn(NAMED_LAYOUTS, text) ? NAMED_LAYOUTS[text] : text;
}

const ZONE_FORMS = ['07:00:00', '070000', '07:00', '0700', '07'];
const ZERO_CHUNKS = {
  1: 'zeroMonth', 2: 'zeroDay', 3: 'zeroHour12',
  4: 'zeroMinute', 5: 'zeroSecond', 6: 'year',
};

function isLower(ch) {
  return ch >= 'a' && ch <= 'z';
}

function word(rest, text, std, guarded) {
  if (!rest.startsWith(text)) return null;
  if (guarded && isLower(rest[text.length] ?? '')) return null;
  return { std, text };
}

// The alphabetic chunks: month and weekday names, MST, PM/pm.
function alphaChunk(rest, ch) {
  switch (ch) {
    case 'J':
      return word(rest, 'January', 'longMonth') ?? word(rest, 'Jan', 'month', true);
    case 'M':
      return word(rest, 'Monday', 'longWeekday') ?? word(rest, 'Mon', 'weekday', true)
        ?? word(rest, 'MST', 'tzName');
    case 'P':
      return word(rest, 'PM', 'PM');
    case 'p':
      return word(rest, 'pm', 'pm');
    default:
      return null;
  }
}

// The numeric chunks, and the underscore day/year-day forms.
function digitChunk(rest, ch) {
  switch (ch) {
    case '0': {
      if (rest.startsWith('002')) return { std: 'zeroYearDay', text: '002' };
      const std = ZERO_CHUNKS[rest[1]];
      return std === undefined ? null : { std, text: rest.slice(0, 2) };
    }
    case '1':
      return rest.startsWith('15')
        ? { std: 'hour', text: '15' }
        : { std: 'numMonth', text: '1' };
    case '2':
      return rest.startsWith('2006')
        ? { std: 'longYear', text: '2006' }
        : { std: 'day', text: '2' };
    case '_':
      if (rest.startsWith('_2006')) return null;
      return rest.startsWith('__2')
        ? { std: 'yearDay', text: '__2' }
        : word(rest, '_2', 'underDay');
    case '3':
      return { std: 'hour12', text: '3' };
    case '4':
      return { std: 'minute', text: '4' };
    case '5':
      return { std: 'second', text: '5' };
    default:
      return null;
  }
}

// A zone chunk (-0700 / Z0700 shapes) or a fractional-second chunk.
function zoneOrFractionChunk(rest, ch) {
  if (ch === '-' || ch === 'Z') {
    for (const form of ZONE_FORMS) {
      const text = ch + form;
      if (rest.startsWith(text)) {
        return { std: ch === 'Z' ? 'isoTZ' : 'numTZ', text, form };
      }
    }
    return null;
  }
  if (ch === '.' || ch === ',') {
    const run = /^[.,](0+|9+)/.exec(rest);
    if (run === null) return null;
    return {
      std: run[1][0] === '0' ? 'frac0' : 'frac9',
      text: run[0],
      form: { sep: ch, width: run[1].length },
    };
  }
  return null;
}

// The chunk starting at layout[i], as {std, text, form}, or null when
// the text there is literal. `form` carries a zone chunk's shape or a
// fraction chunk's separator and width.
function chunkAt(layout, i) {
  const rest = layout.slice(i);
  const ch = layout[i];
  if ('JMPp'.includes(ch)) return alphaChunk(rest, ch);
  if ('012345_'.includes(ch)) return digitChunk(rest, ch);
  return zoneOrFractionChunk(rest, ch);
}

/**
 * The next piece of a layout: {prefix, chunk, suffix}, where prefix is
 * the literal text before the chunk (the whole layout when chunk is
 * null) and suffix is the layout after the chunk.
 */
export function nextChunk(layout) {
  for (let i = 0; i < layout.length; i += 1) {
    const chunk = chunkAt(layout, i);
    if (chunk !== null) {
      return {
        prefix: layout.slice(0, i),
        chunk,
        suffix: layout.slice(i + chunk.text.length),
      };
    }
  }
  return { prefix: layout, chunk: null, suffix: '' };
}

/** Whether a layout contains a fractional-second chunk anywhere. */
export function hasFraction(layout) {
  let rest = layout;
  for (;;) {
    const { chunk, suffix } = nextChunk(rest);
    if (chunk === null) return false;
    if (chunk.std === 'frac0' || chunk.std === 'frac9') return true;
    rest = suffix;
  }
}
