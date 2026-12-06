from fastapi import APIRouter, Depends

from ..dependencies import get_data
from ..schemas.comparison import Comparison, ComparisonRequest
from ..services.comparison_service import compare

router = APIRouter(tags=["Comparisons"])


@router.post("/compare", response_model=Comparison)
def comparison(
    body: ComparisonRequest,
    data=Depends(get_data),
):
    return compare(data, body.fund_ids, body.observation_date)
