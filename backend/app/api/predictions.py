from fastapi import APIRouter, Depends

from ..dependencies import get_predictions
from ..schemas.prediction import Prediction, PredictionRequest

router = APIRouter(tags=["Predictions"])


@router.post("/predict", response_model=Prediction)
def predict(body: PredictionRequest, predictions=Depends(get_predictions)):
    return predictions.predict(body.fund_id, body.observation_date)
