from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, Query

from ..dependencies import get_data
from ..schemas.fund import FundDetail, FundHistory, FundId, FundPage, ObservationDates
from ..services.data_service import LIMITATIONS, select_dates

router = APIRouter(prefix="/funds", tags=["Funds"])
SortField = Literal[
    "fund_name",
    "date",
    "nav_per_unit",
    "total_nav_reported",
    "unit_holders",
    "return_1m_pct",
    "return_3m_pct",
    "return_6m_pct",
]


@router.get("", response_model=FundPage)
def funds(
    search: str = Query("", max_length=120),
    category: str | None = Query(None, max_length=160),
    manager: str | None = Query(None, max_length=160),
    sort_by: SortField = "fund_name",
    sort_order: Literal["asc", "desc"] = "asc",
    page: int = Query(1, ge=1, le=10000),
    page_size: int = Query(20, ge=1, le=100),
    data=Depends(get_data),
):
    frame = data.latest
    if search.strip():
        matches = frame.fund_name.str.contains(
            search.strip(), case=False, regex=False, na=False
        ) | frame.management_company.str.contains(
            search.strip(), case=False, regex=False, na=False
        )
        frame = frame[matches]
    for column, value in (("fund_category", category), ("management_company", manager)):
        if value is not None:
            frame = frame[frame[column].str.casefold() == value.strip().casefold()]
    frame = frame.sort_values(
        [sort_by, "fund_id"], ascending=[sort_order == "asc", True]
    )
    start = (page - 1) * page_size
    return {
        "items": data.fund_records(frame.iloc[start : start + page_size]),
        "page": page,
        "page_size": page_size,
        "total": len(frame),
    }


@router.get("/categories", response_model=list[str])
def categories(data=Depends(get_data)):
    return sorted(data.latest.fund_category.dropna().unique())


@router.get("/managers", response_model=list[str])
def managers(data=Depends(get_data)):
    return sorted(data.latest.management_company.dropna().unique())


@router.get("/{fund_id}", response_model=FundDetail)
def detail(fund_id: FundId, data=Depends(get_data)):
    history = data.group(fund_id)
    eligible = data.eligible_groups.get(fund_id)
    return {
        "latest_record": data.fund_records(history.tail(1))[0],
        "first_observation_date": history.date.min(),
        "observation_count": len(history),
        "latest_eligible_observation_date": eligible.date.max()
        if eligible is not None
        else None,
        "limitations": LIMITATIONS,
    }


@router.get("/{fund_id}/history", response_model=FundHistory)
def history(
    fund_id: FundId,
    start_date: date | None = None,
    end_date: date | None = None,
    data=Depends(get_data),
):
    frame = select_dates(data.group(fund_id), start_date, end_date)
    return {"fund_id": fund_id, "observations": data.fund_records(frame)}


@router.get("/{fund_id}/observation-dates", response_model=ObservationDates)
def dates(fund_id: FundId, data=Depends(get_data)):
    data.group(fund_id)
    group = data.eligible_groups.get(fund_id, data.eligible.iloc[:0])
    return {"fund_id": fund_id, "observation_dates": group.date.tolist()}
