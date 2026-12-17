"""Test suite.

The machine's time zone is set here, before pytest imports conftest or any app module, to
the Chatham Islands (UTC+12:45, with its own clock changes). A result that depended on the
server's zone would then show up. Settings that could leak in from the developer's shell
are cleared, so each test sees only what it passes in.
"""

import os
import time

os.environ["TZ"] = "Pacific/Chatham"
time.tzset()
for _name in (
    "DATABASE_URL",
    "SLOT_MINUTES",
    "MIN_NOTICE_MINUTES",
    "HORIZON_DAYS",
    "MAX_CLASSES_PER_DAY",
    "DEMO_NOW",
    "CLASS_LINK_BASE",
    "CORS_ORIGINS",
):
    os.environ.pop(_name, None)
