# L093-time-arith

`time.add_date(ns, years, months, days)` adds calendar units the way
Go's AddDate does: months normalise into years, then a day past the
end of its month rolls into the next month, so 31 January plus a
month is 3 March. Counts must be integers; a result outside the
int64 nanosecond range is refused. `time.diff(a, b)` answers the
`[years, months, days, hours, minutes, seconds]` between two
nanosecond times, borrowing from the earlier time's month when the
days run short; the order of the two times does not matter.
