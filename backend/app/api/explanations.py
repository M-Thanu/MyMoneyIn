from fastapi import APIRouter, Depends

from ..dependencies import get_explanations
from ..schemas.explanation import Explanation, ExplanationRequest

router = APIRouter(tags=["Explanations"])


@router.post("/explain", response_model=Explanation)
def explain(body: ExplanationRequest, explanations=Depends(get_explanations)):
    return explanations.explain(body.fund_id, body.observation_date, body.task)
