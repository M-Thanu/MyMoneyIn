from fastapi import APIRouter, Depends, Request

from ..dependencies import get_data
from ..schemas.fund import Overview
from ..services.data_service import LIMITATIONS

router = APIRouter(tags=["Overview"])


@router.get("/overview", response_model=Overview)
def overview(request: Request, data=Depends(get_data)):
    return {
        **data.coverage(),
        "model_available": request.app.state.volatility is not None
        and request.app.state.profiles is not None,
        "methodology": "Historical fund behaviour profiling and income-fund volatility forecasting.",
        "clustering_funds": request.app.state.profiles.at()["eligible_count"]
        if request.app.state.profiles
        else None,
        "income_funds": sum(
            request.app.state.volatility.release_date in item["dates"]
            for item in request.app.state.volatility.funds
        )
        if request.app.state.volatility
        else None,
        "limitations": LIMITATIONS,
    }
