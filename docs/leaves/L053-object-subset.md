# L053-object-subset

`object.subset(super, sub)`, following OPA v1.23.0: whether `sub` is
contained in `super`, answered as a boolean.

Containment is read by the shape of the two operands:

- **Object in object** — every entry of `sub` is present in `super` under
  an equal key, and the value under it is itself contained in `super`'s
  value under that key, recursively. This is the one place the test
  descends: a nested object, array or set under a key is tested against
  the value under the same key, a nested scalar must simply be equal, and
  values of different shapes (an array against a set, a scalar against an
  object, even an empty set against an array) are never contained.
- **Array in array** — `sub` occurs in `super` as one contiguous run,
  element for element, in order: `[3, 4]` is contained in `[1, 2, 3, 4]`,
  `[1, 1]` is not contained in `[1, 2, 1]`. Elements must be exactly
  equal; an element that is an object, array or set is not matched by a
  smaller one of the same shape.
- **Set in set** — every element of `sub` is an element of `super`,
  exactly; a nested set matches only the identical set.
- **Set in array** — OPA counts, with multiplicity, how many elements of
  the array belong to the set, and answers `true` once that count reaches
  the set's size. Repeats in the array therefore count again: `[1, 1]`
  contains `{1, 2}` and even `{1, 3}`, while `[1, 2]` does not contain
  `{1, 3}`. The empty array contains not even the empty set, which any
  non-empty array does contain. The reverse pairing, an array in a set,
  is not allowed.

An empty `sub` of a matching shape is contained, except that the empty
array does not contain the empty set (above). Equality is by
value throughout, so `1` and `1.0` are the same element or key and the
sets `{1, 2}` and `{2, 1}` are the same element.

Any other pairing at the top level — two scalars, an object against an
array or set, a set against an array — is an `eval_type_error` with OPA's
message `object.subset: both arguments object.subset must be of the same
type or array and set`. As with every builtin, the error leaves the call
undefined unless strict builtin errors are on. A mismatched pair nested
under an object key is not an error: it is simply not contained, so the
answer is `false`.
