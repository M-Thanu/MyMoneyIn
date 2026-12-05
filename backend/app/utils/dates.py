from datetime import date
from calendar import monthrange


def month_end(value: date, offset: int = 0) -> date:
    year, month = divmod(value.year * 12 + value.month - 1 + offset, 12)
    return date(year, month + 1, monthrange(year, month + 1)[1])
