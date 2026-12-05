from fastapi import APIRouter, Depends, Request

from ..dependencies import get_data
from ..schemas.fund import Overview
from ..services.data_service import LIMITATIONS

router = APIRouter(tags=["Overview"])


@router.get("/overview", response_model=Overview)
def overview(request: Request, data=Depends(get_data)):
    return {
        **data.coverage(),
        "model_available": request.app.state.model is not None,
        "methodology": "Historical fund and economic observations feed fitted tree ensembles.",
        "limitations": LIMITATIONS,
    }
