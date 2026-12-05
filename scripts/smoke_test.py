import argparse
import json
from urllib.request import Request, urlopen


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--base-url", default="http://127.0.0.1:8000")
    args = parser.parse_args()

    def get(path, payload=None):
        body = json.dumps(payload).encode() if payload else None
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
    funds = get("/api/v1/funds?page_size=10")["items"]
    for fund in funds:
        fund_id = fund["fund_id"]
        dates = get(f"/api/v1/funds/{fund_id}/observation-dates")["observation_dates"]
        if dates:
            prediction = get(
                "/api/v1/predict", {"fund_id": fund_id, "observation_date": dates[-1]}
            )
            print(json.dumps({"health": health, "prediction": prediction}, indent=2))
            return
    raise RuntimeError("No eligible predictions found in the first page")


if __name__ == "__main__":
    main()
