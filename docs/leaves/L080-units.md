# L080-units

`units.parse` and `units.parse_bytes` read an amount with a
unit: double quotes are removed, a space is refused, and the
amount may carry an exponent. `units.parse` units are milli
`m`, the decimal k/K, M, G, T, P, E and the binary Ki, Mi, Gi,
Ti, Pi, Ei, read with the first byte kept and the rest lowered;
`units.parse_bytes` lowers the whole string and takes k/kb,
ki/kib and so on, with `m` mega. An amount whose decimal
exponent is outside -30103..30102 is `exponent too large`. A
whole-number result is exact, however large, except a milli
result, which is multiplied by the double nearest 0.001; any
other result is the exact product rounded to ten decimal
places and written with exactly those ten places.
`units.parse_bytes` truncates toward zero a 64-bit-mantissa
product of amount and unit.
