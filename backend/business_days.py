"""Business-day arithmetic for reporting clocks, skipping weekends and Australian public holidays."""
from datetime import date, datetime, timedelta

NATIONAL = {"2026-01-01", "2026-01-26", "2026-04-03", "2026-04-06", "2026-04-25", "2026-12-25", "2026-12-28",
            "2027-01-01", "2027-01-26", "2027-03-26", "2027-03-29", "2027-04-26", "2027-12-27", "2027-12-28"}
STATE = {
    "NSW": {"2026-04-04", "2026-06-08", "2026-10-05", "2027-06-14", "2027-10-04"},
    "VIC": {"2026-03-09", "2026-04-04", "2026-06-08", "2026-09-25", "2026-11-03", "2027-03-08", "2027-06-14", "2027-11-02"},
    "QLD": {"2026-05-04", "2026-10-05", "2027-05-03", "2027-10-04"},
    "SA": {"2026-03-09", "2026-06-08", "2026-10-05", "2027-03-08", "2027-06-14", "2027-10-04"},
    "WA": {"2026-03-02", "2026-06-01", "2026-09-28", "2027-03-01", "2027-06-07", "2027-09-27"},
    "TAS": {"2026-02-09", "2026-06-08", "2027-02-08", "2027-06-14"},
    "ACT": {"2026-03-09", "2026-06-01", "2026-06-08", "2026-10-05", "2027-03-08", "2027-05-31", "2027-06-14", "2027-10-04"},
    "NT": {"2026-05-04", "2026-06-08", "2026-08-03", "2027-05-03", "2027-06-14", "2027-08-02"},
}


def is_business_day(d: date, state: str = "NSW") -> bool:
    iso = d.isoformat()
    return d.weekday() < 5 and iso not in NATIONAL and iso not in STATE.get((state or "NSW").upper(), set())


def add_business_days(start: datetime, n: int, state: str = "NSW") -> datetime:
    """The same clock time n business days after start; a start on a non-business day counts from the next business day."""
    cur = start
    added = 0
    while added < n:
        cur += timedelta(days=1)
        if is_business_day(cur.date(), state):
            added += 1
    return cur
