# MyMoneyIn final application report

## Application architecture

MyMoneyIn serves two independent research functions through FastAPI and a React/TypeScript interface. At startup the backend validates the fund and market tables, checks SHA-256 manifests and loads fitted artifacts. The browser reads typed JSON through TanStack Query. Recharts renders snapshot, time-series, baseline and explanation charts. TanStack Query manages remote state, and the application keeps filters and selected dates in page state or route parameters.

- **Fund behaviour.** `backend/app/services/intelligence.py` builds six consecutive monthly NAV changes from seven positive month-end observations. A frozen scaler and two-component Gaussian mixture model assign membership from mean monthly change, sample volatility and maximum drawdown. The fit used the October 2025 cross-section. Later profiles reuse the fitted mixture. Category and manager describe members and are excluded from GMM inputs.
- **Income volatility.** The same module serves separate fitted LightGBM pipelines and EWMA references to eligible open-ended income funds. Historical demonstrations load fits frozen at their origin. The independent statistical reference derives from observed monthly NAV changes. Forecasts, explanations and both kinds of comparison have distinct endpoints.
- **Explainability.** `ml_research/explain.py` runs seeded permutation SHAP against the served, inverse-transformed and nonnegative output in percentage points. The masker uses a reproducible sample of up to 16 earlier training rows. The expected output and signed contributions must reconstruct the served forecast within 0.000001 pp. Release global importance averages absolute contributions across the eligible release rows. Local contributions explain model behaviour.
- **Data.** The integrated panel has 2,717 rows, 48 columns, 98 fund keys, 12 categories and 19 management companies across 33 months from 31 January 2024 to 31 October 2026. January 2025 fund observations are missing. Reconstructed August 2025 macro values and affected changes are masked for model use. The market interface labels reconstructed observations. The latest GMM snapshot includes 84 funds, and the volatility API lists 22 eligible income funds across supported origins.

## Model selection and evaluation

The active model is **Expanded-feature LightGBM**, version `1.0.0-expanded-lightgbm`, trained on open-ended income funds with uniform weights and a log-transformed target. Activation reproduced the archived validation and historical prediction vectors and aggregate RMSE to a numerical tolerance of 1e-10. The selected model achieved **0.2070 pp validation RMSE** versus **0.2176 pp** for the archived LightGBM–XGBoost research blend across the same 35 validation observations. The research blend remains available in the research bundle and metrics.

At observation month t, the engine uses observed NAV features and lagged macroeconomic inputs. Month t+1 is a buffer. The label is the sample standard deviation of three simple NAV changes ending at t+2, t+3 and t+4. Inputs include historical returns, dispersion, drawdown, fund characteristics and lagged economic data. Training uses only labels observable by each cutoff, and each fit uses preprocessing learned from its own training data. Calendar gaps are preserved.

### GMM evaluation

| Snapshot | Funds | Silhouette | Davies–Bouldin | Calinski–Harabasz | AIC | BIC |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 2025-10-31 fitted | 75 | 0.7860 | 0.4446 | 112.19 | -127.63 | -83.59 |
| 2025-12-31 later | 76 | 0.5866 | 0.7670 | 40.78 | 1,624.32 | 1,668.60 |
| 2026-03-31 later | 83 | 0.6699 | 0.4300 | 135.16 | 35,232.67 | 35,278.63 |
| 2026-06-30 later | 84 | 0.6313 | 0.4746 | 135.93 | 30,467.51 | 30,513.70 |
| 2026-10-31 later | 84 | 0.6808 | 0.4563 | 147.02 | 25,389.56 | 25,435.74 |

The two latest profiles contain 50 and 34 funds. Their median historical volatilities are 0.0580 pp and 2.0303 pp. Information criteria on later snapshots summarize frozen-model likelihood and are sensitive to changes in the evaluated population.

### Volatility and baselines

Historical evaluation covers five origins from December 2025 through June 2026 and 96 fund-months per model. Validation and historical evaluation sample sizes and periods differ.

| Model | Validation RMSE (pp) | Historical MAE (pp) | Historical RMSE (pp) | Historical MSE (pp²) | Historical R² |
| --- | ---: | ---: | ---: | ---: | ---: |
| **Expanded LightGBM** | **0.2070** | **0.2696** | **0.7643** | **0.5842** | **0.3477** |
| Archived LightGBM–XGBoost ensemble | 0.2176 | 0.3098 | 0.7635 | 0.5830 | 0.3490 |
| Original-feature LightGBM | 0.2393 | 0.3459 | 0.8260 | 0.6823 | 0.2380 |
| Original-feature XGBoost | 0.3306 | 0.3481 | 0.8191 | 0.6709 | 0.2508 |
| Expanded CatBoost | 0.2515 | 0.2620 | 0.8215 | 0.6748 | 0.2464 |
| Historical median | 0.3206 | 0.3208 | 0.9864 | 0.9731 | -0.0866 |
| Persistence | 1.3540 | 0.2962 | 0.8431 | 0.7109 | 0.2061 |
| EWMA | 1.1039 | 0.2708 | 0.7104 | 0.5046 | 0.4365 |

The active model's historical RMSE was **7.59% higher than EWMA's**. The active model was 9.35% lower in RMSE than persistence and had slightly lower MAE than EWMA. Historical LightGBM mean signed error was -0.1721 pp. Monthly performance varied, and negative R² indicates worse squared error than predicting the observed mean within the evaluated subset.

## API and screens

The inference endpoints for the earlier NAV-change and downside models have been retired. All paths in the first six rows use `/api/v1`. Request examples and response details are in the [backend API documentation](backend/README.md).

| Method and group | Paths |
| --- | --- |
| GET fund directory | `/overview`, `/funds`, `/funds/categories`, `/funds/managers`, `/funds/{fund_id}`, `/funds/{fund_id}/history`, `/funds/{fund_id}/observation-dates` |
| GET fund research | `/funds/{fund_id}/profile`, `/funds/{fund_id}/volatility-history` |
| GET clustering | `/clusters`, `/clusters/observation-dates`, `/clusters/metrics`, `/clusters/{cluster_id}/funds` |
| GET volatility | `/volatility/funds`, `/volatility/observation-dates`, `/volatility/metrics` |
| POST forecasting and comparisons | `/volatility/predict`, `/volatility/explain`, `/volatility/compare`, `/compare` |
| GET market and metadata | `/market`, `/market/history`, `/models`, `/dataset` |
| GET health and documentation | `/health`, `/openapi.json`, `/docs`, `/redoc` |

| Screen | Route | Local screenshot |
| --- | --- | --- |
| Home | `/` | [Home](frontend/test-results/screenshots/01-home.png) |
| Explore Funds | `/funds` | [Explore Funds](frontend/test-results/screenshots/02-explore.png) |
| Fund Behaviour | `/behaviour` | [Fund Behaviour](frontend/test-results/screenshots/03-behaviour.png) |
| Volatility Forecast and income comparison | `/volatility` | [Volatility Forecast](frontend/test-results/screenshots/04-volatility.png) |
| Market Insights | `/market` | [Market Insights](frontend/test-results/screenshots/05-market.png) |
| Methodology | `/methodology` | [Methodology](frontend/test-results/screenshots/06-methodology.png) |
| Fund Details | `/funds/:fundId` | [Fund Details](frontend/test-results/screenshots/07-fund-details.png) |
| Historical Comparison | `/compare` | [Historical Comparison](frontend/test-results/screenshots/08-historical-comparison.png) |
| Mobile | `/`, `/behaviour` | [Home](frontend/test-results/screenshots/09-mobile-home.png), [Behaviour](frontend/test-results/screenshots/10-mobile-behaviour.png) |

The prior `/intelligence` and `/research` URLs also resolve to Behaviour and Methodology. Screenshots are local test outputs containing observed fund data.

## Observed API examples

These excerpts came from the live local application.

**GMM profile, GET `/api/v1/funds/arpicoataraxiacmtcashmanagementtrust/profile`**

```json
{
  "fund_id": "arpicoataraxiacmtcashmanagementtrust",
  "observation_date": "2026-10-31",
  "cluster_id": 0,
  "cluster_name": "Lower historical volatility",
  "membership": {"0": 0.9999999958226233, "1": 4.17737679219434e-9},
  "mean_return_pct": 0.7694245242659418,
  "volatility_pp": 0.06915234558644007,
  "drawdown_pct": 0.0
}
```

**Forecast, POST `/api/v1/volatility/predict`**

```json
{
  "fund_id": "asiasecuritiesdynamicincomefund",
  "observation_date": "2026-10-31",
  "buffer_month": "2026-11-30",
  "forecast_start": "2026-12-31",
  "forecast_end": "2027-02-28",
  "historical_volatility_pp": 0.05735994695857885,
  "predicted_volatility_pp": 0.0663032718007732,
  "ewma_volatility_pp": 0.0765897383039003,
  "historical_demonstration": false
}
```

**SHAP, POST `/api/v1/volatility/explain` with the same fund and date**

```json
{
  "expected_value_pp": 0.38576688243227636,
  "prediction_pp": 0.0663032718007732,
  "reconstruction_error": 2.7755575615628914e-17,
  "contributions": [
    {
      "feature": "return_lag_3m",
      "feature_value": 0.8795074758135568,
      "contribution_pp": -0.06401429490173263,
      "direction": "reduced"
    }
  ]
}
```

## Verification

| Check | Result |
| --- | --- |
| Backend and research pytest | 26 passed. Starlette emitted one deprecation warning and LightGBM emitted 23 feature-name warnings. |
| Ruff and Python dependency check | Passed. |
| Live HTTP | Health, GMM membership, income eligibility, forecasting and output-scale SHAP reconstruction verified. |
| Artifact integrity | Research manifest verified at application startup and 15 selected application artifacts verified on activation. |
| Frontend | 6 Vitest tests and 5 Playwright journeys passed. TypeScript, ESLint and npm dependency tree checks passed. Vite production build succeeded; Rollup removed two annotation comments from Zod. |
| Docker | Configuration updated. The image was later built, verified in CI and published to GHCR; see the [Azure deployment report](MYMONEYIN_AZURE_DEPLOYMENT_REPORT.md). |

## Files and deployment

- Added the intelligence API, service and schemas, application activation entry point, GMM/volatility pages and shared research charts. Application activation writes six fitted models, six SHAP backgrounds, metrics, importance, an example explanation and a checksum manifest into an ignored local directory.
- Updated backend startup, metadata, historical comparison, tests, smoke check, deployment container and CI. Updated the frontend routes, home, market, fund detail, comparison, methodology, TypeScript API contracts and test journeys.
- Retired the previous prediction UI components and public prediction and explanation routes. The original data, notebook, earlier fitted exports and research ensemble are retained. Restricted CSVs, Joblib files and generated screenshots are kept in local ignored directories.
- Render retains the Docker configuration and health route. Vercel retains the SPA rewrite. CI can run source-only checks from a normal checkout. Full artifact tests require authorized fixtures. Docker requires an authorized build context containing the data and model manifests. Configure `ALLOWED_ORIGINS` and `VITE_API_URL` for the intended deployment.

The forecast is experimental. Its evaluation uses limited monthly history, overlapping target windows and repeated funds. Publication dates and revisions are unverified, dividend-adjusted returns are unavailable, and future market relationships may change. No untouched future-period evaluation has been completed. Confirm source redistribution permission and verify the container in the authorized deployment environment before public release. There was no push, upload or deployment.

### Local startup

```powershell
# Repository root, first terminal
python -m venv .venv
.venv/Scripts/python -m pip install -r backend/requirements-dev.txt
.venv/Scripts/python -m ml_research.activate
.venv/Scripts/python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

If the validated application bundle is already present, skip activation. Activation requires the authorized local research bundle and data.

```powershell
# Repository root, second terminal
cd frontend
npm ci
npm run dev
```

Open [MyMoneyIn](http://127.0.0.1:5173) or [Swagger](http://127.0.0.1:8000/docs).
