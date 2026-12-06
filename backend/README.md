# MyMoneyIn API

Startup instructions are in the [project README](../README.md). Request and response schemas are available through local `/openapi.json`, `/docs` and `/redoc`.

Use `/live` to check whether the process responds and `/ready` to verify the data and model services are ready. In production, provision authorized data and artifacts as read-only runtime inputs. `SERVING_AUTHORIZED` defaults to disabled in production. The image installs `requirements-serving.txt`, a pinned subset of `requirements.txt` without the research-only XGBoost and CatBoost; a test keeps the two pin lists consistent.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | Startup and model readiness |
| GET | `/api/v1/overview` | Data coverage and service summary |
| GET | `/api/v1/funds` | Filtered and paginated fund observations |
| GET | `/api/v1/funds/categories` | Fund categories |
| GET | `/api/v1/funds/managers` | Management companies |
| GET | `/api/v1/funds/{fund_id}` | Fund detail and current eligibility |
| GET | `/api/v1/funds/{fund_id}/history` | Observed NAV and trailing changes |
| GET | `/api/v1/funds/{fund_id}/observation-dates` | Legacy panel observation-date availability |
| GET | `/api/v1/funds/{fund_id}/profile` | GMM profile, historical features and membership probabilities |
| GET | `/api/v1/funds/{fund_id}/peers` | Same-date historical profile, group medians and up to five closest funds in the fitted scaler's feature space |
| GET | `/api/v1/funds/{fund_id}/volatility-history` | Rolling volatility and drawdown |
| GET | `/api/v1/clusters` | GMM snapshot and member data, optionally for an exact observation date |
| GET | `/api/v1/clusters/observation-dates` | Available profile dates |
| GET | `/api/v1/clusters/metrics` | Configuration and stability metrics |
| GET | `/api/v1/clusters/{cluster_id}/funds` | Member funds in one profile |
| GET | `/api/v1/volatility/funds` | Eligible open-ended income funds and dates |
| GET | `/api/v1/volatility/observation-dates` | Supported dates, optionally filtered by fund |
| GET | `/api/v1/volatility/metrics` | Chronological validation, historical evaluation and global SHAP |
| POST | `/api/v1/volatility/predict` | ML and EWMA estimates, forecast window, history and interpretation |
| POST | `/api/v1/volatility/explain` | Exact prediction, signed SHAP contributions and reconstruction check |
| POST | `/api/v1/volatility/compare` | Compare forecasts for two to five eligible income funds at an exact shared date |
| POST | `/api/v1/compare` | Compare historical characteristics and indexed NAV for two to five funds |
| GET | `/api/v1/market` | Latest market and economic values |
| GET | `/api/v1/market/history` | Market history and source references |
| GET | `/api/v1/models` | Active model metadata, research alternatives and artifact hashes |
| GET | `/api/v1/dataset` | Dataset dimensions, missingness and provenance |

Send JSON to the forecast or SHAP endpoints:

```json
{"fund_id":"asiasecuritiesdynamicincomefund","observation_date":"2026-10-31"}
```

Omitting the date uses the most recent eligible release for the fund. Comparison accepts a `fund_ids` array and `observation_date` (required for the volatility comparison). Dates use ISO YYYY-MM-DD. A bad identifier, date or unsupported fund returns a JSON error with `detail`. Review the scoped date endpoints before submitting a prediction. Volatility is expressed in percentage points of monthly NAV change. The past and future volatility windows each use three monthly changes. The future window uses returns ending at t+2, t+3 and t+4, after a t+1 buffer.

```powershell
.venv/Scripts/python scripts/smoke_test.py
.venv/Scripts/python -m pytest backend/tests ml_research/tests -q
.venv/Scripts/ruff check backend scripts ml_research
.venv/Scripts/python -m pip check
```
