# L092-time-parts

`time.date`, `time.clock` and `time.weekday` read a nanosecond time
in UTC, given as a number or `[ns, tz]`: the `[year, month, day]`,
the `[hour, minute, second]` and the weekday's English name. Only
UTC (or the empty zone) is read; another zone name is refused as
unknown, and a timestamp that is not an int64 count of nanoseconds is
`timestamp too big`.
