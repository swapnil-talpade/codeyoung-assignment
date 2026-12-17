"""Pure booking rules: no database, no HTTP, and no reading of the clock.

Functions here take the current time as an argument, so tests can run them "as if" it were
any date, such as the week of a clock change.
"""
