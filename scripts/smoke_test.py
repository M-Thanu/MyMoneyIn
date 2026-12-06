import argparse
import json
import math
from urllib.request import Request, urlopen


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--base-url", default="http://127.0.0.1:8000")
    args = parser.parse_args()

    def get(path, payload=None):
        body = json.dumps(payload).encode() if payload is not None else None
        request = Request(
            args.base_url.rstrip("/") + path,
            data=body,
            headers={"Content-Type": "application/json"} if body else {},
        )
        with urlopen(request, timeout=30) as response:
            return json.load(response)

    health = get("/health")
    if health["status"] != "ok":
        raise RuntimeError(f"Unhealthy service: {health}")
    snapshot = get("/api/v1/clusters")
    profile = get(f"/api/v1/funds/{snapshot['funds'][0]['fund_id']}/profile")
    if not math.isclose(sum(profile["membership"].values()), 1.0, abs_tol=1e-8):
        raise RuntimeError("GMM membership probabilities do not sum to one.")
    fund = get("/api/v1/volatility/funds")[0]
    payload = {"fund_id": fund["fund_id"], "observation_date": fund["dates"][0]}
    forecast = get("/api/v1/volatility/predict", payload)
    explanation = get("/api/v1/volatility/explain", payload)
    reconstructed = explanation["expected_value_pp"] + sum(
        item["contribution_pp"] for item in explanation["contributions"]
    )
    if not math.isclose(
        reconstructed, forecast["predicted_volatility_pp"], abs_tol=1e-8
    ):
        raise RuntimeError("SHAP does not reconstruct the served prediction.")
    print(
        json.dumps(
            {
                "health": health,
                "cluster_funds": snapshot["eligible_count"],
                "forecast_fund": fund["fund_id"],
                "volatility_pp": forecast["predicted_volatility_pp"],
                "shap_error_pp": explanation["reconstruction_error"],
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
