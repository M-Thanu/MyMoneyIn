from fastapi import HTTPException, Request

from . import config


class ServingDisabled(Exception):
    """Data serving is intentionally off until authorization is confirmed."""


def service(name):
    def resolve(request: Request):
        if not config.SERVING_AUTHORIZED:
            raise ServingDisabled()
        value = getattr(request.app.state, name, None)
        if value is None:
            raise HTTPException(503, detail=f"{name.capitalize()} service unavailable")
        return value

    return resolve


get_data = service("data")
get_market = service("market")
get_model = service("model")
get_predictions = service("predictions")
get_explanations = service("explanations")
