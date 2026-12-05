# Backend API

See the [project README](../README.md) for setup and deployment. API routes use `/api/v1`, apart from health and documentation.

| Method | Route | React use |
| --- | --- | --- |
| GET | `/health` | Model, data, market and explanation readiness |
| GET | `/api/v1/overview` | Fund and category counts and historical coverage |
| GET | `/api/v1/funds` | Search, filter, sort and paginate latest observations |
| GET | `/api/v1/funds/categories` | Category filter options |
| GET | `/api/v1/funds/managers` | Manager filter options |
| GET | `/api/v1/funds/{fund_id}` | Fund profile and latest eligible date |
| GET | `/api/v1/funds/{fund_id}/history` | NAV and trailing 1-, 3- and 6-month change series |
| GET | `/api/v1/funds/{fund_id}/observation-dates` | Exact eligible prediction dates |
| POST | `/api/v1/predict` | Predict future NAV change and downside score |
| POST | `/api/v1/explain` | Load local SHAP when requested in the interface |
| POST | `/api/v1/compare` | Compare 2?5 funds at a shared month with indexed NAV history |
| GET | `/api/v1/market` | Latest macroeconomic and benchmark observations |
| GET | `/api/v1/market/history` | Market charts with source references |
| GET | `/api/v1/models` | Components, weights, split dates, features and hashes |
| GET | `/api/v1/metrics` | Held-out evaluation rows and baseline comparisons |
| GET | `/api/v1/dataset` | Dataset dimensions, gaps, missingness, and source manifest |

Example lookup:

```http
GET /api/v1/funds?search=arpico&page=1&page_size=20&sort_by=nav_per_unit&sort_order=desc
```

Use the returned `fund_id` as a stable key. Send an optional ISO date to predict or compare. Including a date requires an exact eligible observation. Use inclusive `start_date` / `end_date` filters for histories.

```json
{"fund_id":"arpicoataraxiacmtcashmanagementtrust","observation_date":"2026-10-31"}
```

The response includes the observation month-end, November 30 and December 31 forecast boundaries, `regression_nav_change_pct`, `classification_downside_score`, the decision and cutoff, component outputs and weights, and data freshness and limitations. A zero-weight component has a null output.

Abbreviated response from the supplied models for the example observation:

```json
{
  "fund_id": "arpicoataraxiacmtcashmanagementtrust",
  "observation_date": "2026-10-31",
  "forecast_start_date": "2026-11-30",
  "forecast_end_date": "2026-12-31",
  "regression_nav_change_pct": 0.41639343827225916,
  "classification_downside_score": 0.007797024973630601,
  "classification_decision_threshold": 0.05,
  "predicted_downside_event": false
}
```

For SHAP, send the same body plus `"task":"regression"` or `"task":"classification"`. Display the absolute leading contributions from the sorted list, their units, and the additivity error. A successful HTTP response may carry `status: "unavailable"` when the explanation cannot be verified. Early observations may have insufficient prior training examples. Retrospective predictions still use the exported model, which was fitted on the full training partition.

Compare with `{"fund_ids":["<first ID>","<second ID>"]}`. Charts use dates shared by all selected funds at or before the prediction month. Each fund starts at 100. Handle comparison warnings and show missing values as gaps. GET routes return 404 for unknown funds, 422 for invalid input and 503 when a required service is unavailable. Requested unavailable prediction dates return 404. Comparison without a common eligible date returns 422.

## Environment

| Variable | Meaning |
| --- | --- |
| `DATA_DIR` | Root containing `processed/`, `documentation/`, and `research/training_table.csv` |
| `ARTIFACT_DIR` | Directory containing the trusted local exported files |
| `APP_ENV` | `development` allows the default localhost React origins |
| `ALLOWED_ORIGINS` | Comma-delimited explicit CORS origins |
| `LOG_LEVEL` | Python log level, default `INFO` |
| `EXPLANATION_CACHE_SIZE` | Number of explanation entries, 0?256, default 64 |
| `PORT` | HTTP listen port used by the deployment command |

Export variables in the shell or set them on the host. The provided example lists the supported variables. The request API accepts fund IDs and dates. Artifact paths are configured by the operator. Only load the supplied trusted export. The export contains four fitted CatBoost and LightGBM pipelines. The backend pins their original package versions. Interpret, APLR, and NGBoost were notebook experiment dependencies and are omitted from the serving environment.
