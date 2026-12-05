from fastapi import APIRouter, Depends

from ..dependencies import get_data, get_predictions
from ..schemas.comparison import Comparison, ComparisonRequest
from ..services.comparison_service import compare

router = APIRouter(tags=["Comparisons"])


@router.post("/compare", response_model=Comparison)
def comparison(
    body: ComparisonRequest,
    data=Depends(get_data),
    predictions=Depends(get_predictions),
):
    return compare(data, predictions, body.fund_ids, body.observation_date)
