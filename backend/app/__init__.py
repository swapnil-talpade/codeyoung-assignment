"""Trial class booking backend."""

import zoneinfo

# Use only the tzdata package pinned in uv.lock, never the operating system's copy of the
# time zone database. Two machines with different OS updates would otherwise convert the
# same instant differently. This runs when the package is first imported, before any
# ZoneInfo is built; the cache is cleared in case something imported earlier built one.
zoneinfo.reset_tzpath(to=[])
zoneinfo.ZoneInfo.clear_cache()
