# L065-json-marshal

`json.marshal(x)` is OPA's encoding of a value as JSON text, in
`src/builtins/json-marshal.js`.

- A number keeps its own text: `1.0`, `1E+06`, `-0` and a 30-digit integer
  all stand exactly as written or computed.
- A set becomes an array of its elements in compare() order.
- An object's keys become strings: a string key itself, a number, boolean
  or null key its text, and a composite key (array, object, set) its own
  compact encoding. The entries then stand in byte order of those key
  strings, and when two keys encode to the same string the entry later in
  compare() order wins, so `{1: "num", "1": "str"}` encodes as
  `{"1":"str"}` and `{[1, 2]: "arr", {1, 2}: "set"}` as `{"[1,2]":"set"}`.
- Strings escape as Go's encoder escapes them, HTML characters included:
  `<`, `>` and `&` become `\u003c`, `\u003e` and `\u0026`, U+2028 and
  U+2029 are escaped, `\b`, `\t`, `\n`, `\f` and `\r` keep their short
  forms, every other control character is `\u00XX`, DEL and other
  characters stand as themselves, and a lone surrogate reads as U+FFFD.

The walk is iterative, so a value nested thousands of levels deep encodes
without running out of call stack. There is no error case: every Rego
value encodes.
