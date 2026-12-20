# L091-time-layout

`time.parse_ns(layout, value)` and `time.format` use Go's
reference-time layouts in UTC. A layout that names one of OPA's known
layouts (ANSIC, UnixDate, RubyDate, RFC822, RFC822Z, RFC850, RFC1123,
RFC1123Z, RFC3339, RFC3339Nano) stands for that layout; any other
text is the layout itself, literal text included. Parsing follows
Go's `time.Parse`: fields the layout omits default to year 0, January
and day 1, a fractional second may follow the seconds, a zone
abbreviation reads at offset zero, and refusals are builtin errors in
Go's ParseError words. `time.format` takes a nanosecond time as a
number, `[ns, tz]` or `[ns, tz, layout]`, defaulting to RFC3339Nano;
only UTC (or the empty zone) is read, and another zone name is
refused as unknown.
