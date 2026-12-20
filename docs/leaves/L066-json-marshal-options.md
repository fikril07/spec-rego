# L066-json-marshal-options

`json.marshal_with_options(x, options)` is `json.marshal` with a
pretty-printing options object, in `src/builtins/json-marshal-options.js`.
The value encodes exactly as `json.marshal` encodes it — a number keeps
its own text, a set becomes an array in compare() order, an object's keys
become strings (a composite key its own compact encoding) standing in
byte order of those key strings with a later entry in compare() order
winning a collision, and strings escape with Go's HTML escaping — so this
leaf stands on its own and needs no other leaf's encoding.

The options object has three keys:

- `"pretty"` (boolean): pretty-print or not. It defaults to true exactly
  when `"prefix"` or `"indent"` is present, and to false otherwise, so
  `{}` is compact and `{"indent": ""}` is pretty with no indentation.
- `"indent"` (string, default a tab): one copy per nesting level.
- `"prefix"` (string, default nothing): at the head of every line,
  including the first.

A pretty encoding writes each container item on its own line as
`prefix + indent × depth`, separates a key from its value with `": "`,
and keeps an empty container inline (`[]`, `{}`); a scalar or empty
container at the top level is just the prefix and the value. A compact
encoding (`"pretty": false`, or no option that turns pretty on) ignores
prefix and indent altogether.

OPA checks the options in its own order, and so does this leaf: operand 2
must be an object, then the `"indent"` cast, the `"prefix"` cast and the
`"pretty"` cast, then every key in compare() order — a non-string key is
refused with `failed to stringify key <key> at index <i>` and an unknown
string key with `object contained unknown key "<key>"`, both
`eval_type_error` (undefined instead when builtin errors are not strict).

The walk is iterative, so a value nested thousands of levels deep encodes
without running out of call stack.
