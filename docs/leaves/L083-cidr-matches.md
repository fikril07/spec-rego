# L083-cidr-matches

`net.cidr_contains_matches` takes two operands that are each a
string, an array, a set or an object whose elements (or values)
are strings or non-empty arrays whose first element is the
string, and answers the set of `[key, key]` pairs whose CIDR
contains the second entry's address or CIDR. An array key is its
index, an object key is its key, and a set or string key is the
entry itself. Any other operand shape is an empty list of
entries, and an empty first operand answers the empty set
without looking at the second.
