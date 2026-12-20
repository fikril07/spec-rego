# L042-bits

`bits.and`, `bits.or`, `bits.xor`, `bits.negate`, `bits.lsh` and
`bits.rsh` over arbitrary-precision integers, matching OPA's use of
Go's `math/big`: shifts never overflow at a machine width, and a right
shift of a negative value sign-extends.

Every operand must be an integer number. A fractional number is
refused with `operand <pos> must be integer number but got
floating-point number`; a value of any other type with `operand <pos>
must be integer but got <type>`. A shift count must also be unsigned:
a negative count is refused with `operand 2 must be an unsigned
integer number but got a negative integer`. Operands are checked left
to right. Spellings such as `7.0` and `1e3` are integers.
