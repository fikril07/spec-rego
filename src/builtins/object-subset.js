// L053-object-subset: object.subset (OPA v1.23.0).
//
// object.subset(super, sub) answers whether sub is contained in super. The
// containment is read by the shape of the two operands:
//
//   object / object  every entry of sub is present in super under an equal
//                    key, and the value under it is itself contained in
//                    super's value under that key, recursively. This is the
//                    one place the test descends: a nested object, array or
//                    set under a key is tested against the value under the
//                    same key, while a nested scalar must simply be equal,
//                    and values of different shapes (an array against a set,
//                    a scalar against an object) are never contained.
//   array / array    sub occurs in super as one contiguous run, element for
//                    element, in order. The elements themselves must be
//                    exactly equal; an element that is an object, array or
//                    set is not matched by a smaller one of the same shape.
//   set / set        every element of sub is an element of super, exactly.
//   array / set      OPA counts, with multiplicity, how many elements of
//                    the array belong to the set, and answers true once
//                    that count reaches the set's size. Repeats in the
//                    array therefore count again: [1, 1] contains {1, 2}
//                    and even {1, 3}, while [1, 2] does not contain
//                    {1, 3}. The empty array contains not even the empty
//                    set, which any non-empty array does contain.
//
// An empty sub of a matching shape is always contained. Equality is by
// value throughout, so 1 and 1.0 are the same element and the sets {1, 2}
// and {2, 1} are the same element. Any other pairing at the top level --
// two scalars, an object against an array or set, a set against an array --
// is OPA's eval_type_error, in OPA's words below; whether that stops the
// query or leaves the call undefined is the evaluator's strictness, never
// this leaf's. A mismatched pair nested under an object key is not an
// error: it is simply not contained, so the answer is false.

import { CODES, regoError } from '../core/errors.js';
import { defineBuiltin } from '../core/registry.js';
import { equal, isArray, isObject, isSet, keyOf } from '../core/value.js';

// Whether `sub` occurs in `sup` as one contiguous run of exactly equal
// elements. The empty run occurs everywhere, including in the empty array.
function runIn(sup, sub) {
  if (sub.length === 0) return true;
  const wanted = sub.map((value) => keyOf(value));
  const present = sup.map((value) => keyOf(value));
  for (let start = 0; start + wanted.length <= present.length; start += 1) {
    if (wanted.every((key, offset) => present[start + offset] === key)) return true;
  }
  return false;
}

// Whether every element of the set `sub` is present, exactly, among the
// elements of the set `sup`.
function membersIn(sup, sub) {
  const keys = new Set(sup.values().map((value) => keyOf(value)));
  return sub.values().every((value) => keys.has(keyOf(value)));
}

// Whether the set `sub` is contained in the array `sup`, in OPA's counting
// sense (the header): elements of the array that belong to the set are
// counted with multiplicity, and the answer turns true the moment the
// count reaches the set's size -- which, for the empty set, is the first
// element of a non-empty array, and never happens for the empty array.
function countedIn(sup, sub) {
  const wanted = new Set(sub.values().map((value) => keyOf(value)));
  let count = 0;
  for (const value of sup) {
    if (wanted.has(keyOf(value))) count += 1;
    if (count >= sub.size) return true;
  }
  return false;
}

// Whether the object `sub` is contained in the object `sup`, value by value
// under equal keys. The descent is an explicit stack of value pairs still to
// test, so nesting depth is bounded by memory, not by the call stack.
function objectIn(sup, sub) {
  const pending = [[sup, sub]];
  while (pending.length > 0) {
    const [above, below] = pending.pop();
    for (const [key, wanted] of below.entries()) {
      if (!above.has(key)) return false;
      const held = above.get(key);
      if (isObject(held) && isObject(wanted)) pending.push([held, wanted]);
      else if (isArray(held) && isArray(wanted)) {
        if (!runIn(held, wanted)) return false;
      } else if (isSet(held) && isSet(wanted)) {
        if (!membersIn(held, wanted)) return false;
      } else if (!equal(held, wanted)) return false;
    }
  }
  return true;
}

function subset([sup, sub]) {
  if (isObject(sup) && isObject(sub)) return objectIn(sup, sub);
  if (isArray(sup) && isArray(sub)) return runIn(sup, sub);
  if (isSet(sup) && isSet(sub)) return membersIn(sup, sub);
  if (isArray(sup) && isSet(sub)) return countedIn(sup, sub);
  throw regoError(
    CODES.evalType,
    'object.subset: both arguments object.subset must be of the same type or array and set',
  );
}

defineBuiltin('object.subset', { fn: subset });
