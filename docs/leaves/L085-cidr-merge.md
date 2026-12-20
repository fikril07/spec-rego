# L085-cidr-merge

`net.cidr_merge` is the smallest set of CIDRs covering the same
addresses as the array or set of CIDR strings given. A bare IPv4
(or mapped) address is its classful network — `/8` below 128,
`/16` below 192, else `/24` — and a lone such address keeps its
host bits; a bare IPv6 address is refused with `IPv6 invalid:
needs prefix length`. An IPv4-mapped network of prefix 96 or
more merges as IPv4. Overlapping and adjacent ranges merge, and
each merged range is written as its minimal CIDR decomposition.
An IPv6 range covering the whole IPv4-mapped space absorbs every
IPv4 entry.
