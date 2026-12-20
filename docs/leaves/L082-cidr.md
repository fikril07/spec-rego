# L082-cidr

`net.cidr_is_valid`, `net.cidr_contains` and
`net.cidr_intersects` follow Go's `net.ParseCIDR` and
`net.ParseIP`: dotted quads refuse leading zeros, a zone is
refused, and the mask is decimal digits within the address width.
The first operand must be a CIDR; the second of `cidr_contains`
may be a CIDR or a bare address, while `cidr_intersects` needs
two CIDRs. An IPv4-mapped network or address with a prefix of 96
or more compares as IPv4, so `::/0` holds no IPv4 network and a
mapped `/95` holds no IPv4 address. `net.cidr_is_valid` answers
false for a non-string instead of failing. The shared address
arithmetic in `cidr/ip.js` serves the later `net.cidr_*` leaves.
