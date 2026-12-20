# L054-types: Type predicates and type_name

`is_array`, `is_boolean`, `is_null`, `is_number`, `is_object`, `is_set`, `is_string` and
`type_name`, as OPA v1.23.0's type builtins: each takes any one value and answers for every
value — a predicate the boolean of whether the value is of its type, `type_name` one of
`"array"`, `"boolean"`, `"null"`, `"number"`, `"object"`, `"set"`, `"string"`. None is ever
undefined and none errors, in strict mode either; an undefined operand makes the call
undefined before the builtin runs. The types are told apart by the core value representation
(`src/core/value.js`), so a set is never an array, an empty set (`set()`) is a set and not an
object, and an object keyed by non-string values is still an object. Registered as plain
value builtins (`{fn}`) over the core's own `isArray`/`isBoolean`/`isNumber`/`isObject`/
`isSet`/`isString`/`typeName` helpers.
