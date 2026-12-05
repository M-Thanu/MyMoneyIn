from datetime import date

from fastapi import APIRouter, Depends

from ..dependencies import get_market
from ..schemas.market import Market

router = APIRouter(prefix="/market", tags=["Market"])


@router.get("", response_model=Market)
def latest(market=Depends(get_market)):
    return market.bundle(latest=True)


@router.get("/history", response_model=Market)
def history(
    start_date: date | None = None,
    end_date: date | None = None,
    market=Depends(get_market),
):
    return market.bundle(start_date, end_date)
