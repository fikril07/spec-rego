// L073-re2 character classes: the Unicode group names Go's regexp
// accepts (categories, scripts, Any, ASCII, Assigned), the ASCII
// POSIX and Perl classes, and a predicate for a parsed class. Go
// folds a group name by dropping spaces, underscores and hyphens
// and lowering case, so `\p{Uppercase Letter}`, `\p{uppercaseletter}`
// and `\p{Lu}` are one group. The predicate is a JavaScript RegExp
// over one code point, which is also where case folding comes from:
// its `i` flag folds by the same simple-fold orbits Go uses
// (k/K/Kelvin, s/S/long-s, sigma's three forms).

const CATEGORIES = {
  c: 'C', cc: 'Cc', cf: 'Cf', cn: 'Cn', co: 'Co', cs: 'Cs',
  l: 'L', ll: 'Ll', lm: 'Lm', lo: 'Lo', lt: 'Lt', lu: 'Lu',
  m: 'M', mc: 'Mc', me: 'Me', mn: 'Mn',
  n: 'N', nd: 'Nd', nl: 'Nl', no: 'No',
  p: 'P', pc: 'Pc', pd: 'Pd', pe: 'Pe', pf: 'Pf', pi: 'Pi', po: 'Po', ps: 'Ps',
  s: 'S', sc: 'Sc', sk: 'Sk', sm: 'Sm', so: 'So',
  z: 'Z', zl: 'Zl', zp: 'Zp', zs: 'Zs',
  letter: 'Letter', mark: 'Mark', number: 'Number', punctuation: 'Punctuation',
  symbol: 'Symbol', separator: 'Separator', other: 'Other',
  casedletter: 'Cased_Letter',
  lowercaseletter: 'Lowercase_Letter', modifierletter: 'Modifier_Letter',
  otherletter: 'Other_Letter', titlecaseletter: 'Titlecase_Letter',
  uppercaseletter: 'Uppercase_Letter',
  enclosingmark: 'Enclosing_Mark', nonspacingmark: 'Nonspacing_Mark',
  spacingmark: 'Spacing_Mark',
  decimalnumber: 'Decimal_Number', letternumber: 'Letter_Number',
  othernumber: 'Other_Number', digit: 'Nd',
  closepunctuation: 'Close_Punctuation', connectorpunctuation: 'Connector_Punctuation',
  dashpunctuation: 'Dash_Punctuation', finalpunctuation: 'Final_Punctuation',
  initialpunctuation: 'Initial_Punctuation', openpunctuation: 'Open_Punctuation',
  otherpunctuation: 'Other_Punctuation',
  currencysymbol: 'Currency_Symbol', mathsymbol: 'Math_Symbol',
  modifiersymbol: 'Modifier_Symbol', othersymbol: 'Other_Symbol',
  lineseparator: 'Line_Separator', paragraphseparator: 'Paragraph_Separator',
  spaceseparator: 'Space_Separator',
  control: 'Control', format: 'Format', privateuse: 'Private_Use',
  surrogate: 'Surrogate', unassigned: 'Unassigned',
};

const SCRIPTS = (
  'Adlam Ahom Anatolian_Hieroglyphs Arabic Armenian Avestan Balinese Bamum '
  + 'Bassa_Vah Batak Bengali Beria_Erfe Bhaiksuki Bopomofo Brahmi Braille '
  + 'Buginese Buhid Canadian_Aboriginal Carian Caucasian_Albanian Chakma Cham '
  + 'Cherokee Chorasmian Common Coptic Cuneiform Cypriot Cypro_Minoan Cyrillic '
  + 'Deseret Devanagari Dives_Akuru Dogra Duployan Egyptian_Hieroglyphs '
  + 'Elbasan Elymaic Ethiopic Garay Georgian Glagolitic Gothic Grantha Greek '
  + 'Gujarati Gunjala_Gondi Gurmukhi Gurung_Khema Han Hangul Hanifi_Rohingya '
  + 'Hanunoo Hatran Hebrew Hiragana Imperial_Aramaic Inherited '
  + 'Inscriptional_Pahlavi Inscriptional_Parthian Javanese Kaithi Kannada '
  + 'Katakana Kawi Kayah_Li Kharoshthi Khmer Khojki Khudawadi Kirat_Rai Lao '
  + 'Latin Lepcha Limbu Linear_A Linear_B Lisu Lycian Lydian Mahajani '
  + 'Malayalam Mandaic Manichaean Marchen Masaram_Gondi Medefaidrin '
  + 'Meetei_Mayek Mende_Kikakui Meroitic_Cursive Meroitic_Hieroglyphs Miao '
  + 'Modi Mongolian Mro Multani Myanmar Nabataean Nag_Mundari Nandinagari '
  + 'New_Tai_Lue Newa Nko Nushu Ogham Ol_Chiki Ol_Onal Old_Hungarian '
  + 'Old_Italic Old_North_Arabian Old_Permic Old_Persian Old_South_Arabian '
  + 'Old_Turkic Oriya Osage Osmanya Palmyrene Pau_Cin_Hau Phags_Pa '
  + 'Phoenician Psalter_Pahlavi Rejang Runic Samaritan Saurashtra Sharada '
  + 'Shavian Siddham Sidetic SignWriting Sinhala Sogdian Sora_Sompeng '
  + 'Soyombo Sundanese Sunuwar Syloti_Nagri Syriac Tagalog Tagbanwa Tai_Le '
  + 'Tai_Tham Tai_Viet Takri Tamil Tangut Telugu Thaana Thai Tifinagh '
  + 'Tirhuta Todhri Tolong_Siki Tulu_Tigalari Ugaritic Vai Vithkuqi Wancho '
  + 'Warang_Citi Yi Zanabazar_Square'
).split(' ');

const foldName = (name) => name.replace(/[\s_-]/g, '').toLowerCase();

const SCRIPT_BY_FOLD = new Map(SCRIPTS.map((name) => [foldName(name), name]));

/** A class-body fragment for the Unicode group `name`, or null. */
export function propertyFragment(name) {
  const key = foldName(name);
  if (key === 'any') return '\\u0000-\\u{10FFFF}';
  if (key === 'ascii') return '\\x00-\\x7F';
  if (key === 'assigned') return '\\P{Cn}';
  const category = CATEGORIES[key];
  if (category !== undefined) return `\\p{${category}}`;
  const script = SCRIPT_BY_FOLD.get(key);
  if (script !== undefined) return `\\p{Script=${script}}`;
  return null;
}

const esc = (cp) => `\\u{${cp.toString(16)}}`;
const rangeText = ([lo, hi]) => (lo === hi ? esc(lo) : `${esc(lo)}-${esc(hi)}`);

const ASCII_RANGES = {
  alnum: [[0x30, 0x39], [0x41, 0x5A], [0x61, 0x7A]],
  alpha: [[0x41, 0x5A], [0x61, 0x7A]],
  ascii: [[0x00, 0x7F]],
  blank: [[0x09, 0x09], [0x20, 0x20]],
  cntrl: [[0x00, 0x1F], [0x7F, 0x7F]],
  digit: [[0x30, 0x39]],
  graph: [[0x21, 0x7E]],
  lower: [[0x61, 0x7A]],
  print: [[0x20, 0x7E]],
  punct: [[0x21, 0x2F], [0x3A, 0x40], [0x5B, 0x60], [0x7B, 0x7E]],
  space: [[0x09, 0x0D], [0x20, 0x20]],
  upper: [[0x41, 0x5A]],
  word: [[0x30, 0x39], [0x41, 0x5A], [0x5F, 0x5F], [0x61, 0x7A]],
  xdigit: [[0x30, 0x39], [0x41, 0x46], [0x61, 0x66]],
};

/** A class-body fragment for `[:name:]` (or its negation), or null. */
export function posixFragment(name) {
  const ranges = ASCII_RANGES[name];
  if (ranges === undefined) return null;
  return ranges.map(rangeText).join('');
}

// Go's Perl classes are ASCII: \d is [0-9], \s is [\t\n\f\r ] (no
// vertical tab), \w is [0-9A-Za-z_]. The negated forms are the
// complements of those sets, not JavaScript's Unicode versions.
const PERL_RANGES = {
  d: ASCII_RANGES.digit,
  s: [[0x09, 0x0A], [0x0C, 0x0D], [0x20, 0x20]],
  w: ASCII_RANGES.word,
};

/** A class-body fragment for `\d`, `\D`, `\s`, `\S`, `\w` or `\W`. */
export function perlFragment(letter) {
  return PERL_RANGES[letter].map(rangeText).join('');
}

/**
 * The predicate of a parsed class: `ranges` of code points plus
 * set `items` ({fragment, negated}), the whole negated when
 * `negate`, folded when the `i` flag was in force where the class
 * was written. A negated item contributes the complement of the
 * fold closure of its set, as Go folds it: (?i)\P{Lu} rejects
 * both A and a, and (?i)[a\P{Lu}] still rejects α.
 */
export function classPredicate(ranges, items, negate, fold) {
  const flags = fold ? 'iu' : 'u';
  const positive = items.filter((item) => !item.negated).map((item) => item.fragment);
  const body = ranges.map(rangeText).join('') + positive.join('');
  const positiveRe = new RegExp(`^[${body}]$`, flags);
  const negatedRes = items
    .filter((item) => item.negated)
    .map((item) => new RegExp(`^[${item.fragment}]$`, flags));
  const cache = new Map();
  return (cp, ch) => {
    let hit = cache.get(cp);
    if (hit === undefined) {
      const base = positiveRe.test(ch) || negatedRes.some((re) => !re.test(ch));
      hit = negate ? !base : base;
      cache.set(cp, hit);
    }
    return hit;
  };
}

/** The predicate of one literal code point, folded or exact. */
export function literalPredicate(cp, fold) {
  if (!fold) return (other) => other === cp;
  const re = new RegExp(`^${esc(cp)}$`, 'iu');
  const cache = new Map();
  return (other, ch) => {
    let hit = cache.get(other);
    if (hit === undefined) {
      hit = re.test(ch);
      cache.set(other, hit);
    }
    return hit;
  };
}
