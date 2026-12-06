# MyMoneyIn architecture audit

This pre-migration audit records the original application. See the [final application report](MYMONEYIN_FINAL_APPLICATION_REPORT.md) for the current architecture and API.

**Audit date:** 6 December 2026  
**Scope:** Read-only inspection of the application, local dataset files, notebook, fitted export, configuration and tests. The proposed GMM and volatility tasks are design options. No new models, labels, routes or deployment settings were implemented.

## 1. Project overview

MyMoneyIn is a research application for Sri Lankan unit trusts. It offers a searchable fund directory, historical NAV and market charts, forecasts for selected fund-months, local SHAP explanations, common-date fund comparisons, and a research page exposing the dataset and published evaluation metrics. It has no training endpoint, database or live market feed in this checkout.

| Layer | Verified versions and dependencies |
| --- | --- |
| Frontend | React and React DOM 19.1.1, TypeScript 5.9.3, Vite 7.3.8, React Router 7.18.7, TanStack Query 5.90.2, Recharts 3.3.0, Motion 12.23.24, Tailwind CSS 4.3.5, Lucide 0.468.0 and Zod 4.6.7. Node engine >=22.12. |
| Frontend tests and tooling | Vitest 5.1.2, React Testing Library 16.3.0, Playwright 1.56.1, jsdom 27.0.0, ESLint 9.37.0, Prettier 3.6.2, openapi-typescript 7.10.1. |
| Backend | Python 3.12 deployment target, FastAPI 0.115.12, Pydantic 2.11.4, Uvicorn 0.34.2, pandas 2.2.3 and NumPy 2.4.6. |
| ML and checks | scikit-learn 1.6.1, CatBoost 1.2.10, LightGBM 4.6.0, SHAP 0.54.1, Joblib 1.6.0, pytest 8.3.5, httpx 0.28.1 and Ruff 0.11.13. XGBoost is absent from the serving requirements. |

```mermaid
flowchart LR
    A[UTASL fund and benchmark reports] --> C[Prepared local CSV bundle]
    B[CBSL macro reports and policy workbook] --> C
    C --> N[Offline notebook: time splits and model fitting]
    N --> J[Joblib pipelines, metadata and metrics]
    C --> D[FastAPI data and market services]
    C --> S[Historical SHAP background]
    J --> M[FastAPI model service]
    D --> P[Fund lookup, prediction and comparison]
    M --> P
    M --> S
    P --> F[React pages and charts]
    S --> F
    D --> F
```

The ML data flow is one-way from offline research to serving. Public inference selects a stored observation by fund key and date. Training and feature construction run outside the web server. The checked-in application uses local files loaded into process memory.

## 2. Project directory structure

The [inventory appendix](#appendix-a-workspace-inventory) enumerates relevant files, including local ignored inputs. Excluded items include Git internals, dependency installations, generated caches, browser outputs and local environment files.

| Path | Purpose |
| --- | --- |
| `backend/app/main.py`, `config.py`, `dependencies.py` | Lifespan, service initialization, routes, CORS, settings and dependency access. |
| `backend/app/api/`, `schemas/`, `services/`, `utils/` | HTTP handlers, typed contracts, data and ML logic, dates, conversion and validation. |
| `backend/tests/`, `frontend/src/tests/`, `frontend/e2e/` | Backend unit/integration checks, frontend component checks and live browser journey. |
| `frontend/src/pages/`, `components/`, `hooks/`, `services/`, `types/`, `styles/` | Six product areas and shared layout, data fetching, generated API contracts and design system. |
| `data/processed/`, `documentation/`, `research/` | Runtime datasets, provenance/dictionaries, original intermediate extracts and training inputs. |
| `notebooks/MyMoneyIn_ML_Research.ipynb` | Notebook source for data loading, experiments, evaluation, explanation and export. A root copy is also present. |
| `artifacts/` | Local Joblib model, task metadata, metrics, dependency record and checksum manifest. |
| `scripts/` | Workspace preparation, verification and live smoke test. Current application contains no standalone end-to-end training command. |
| `render.yaml`, `backend/Dockerfile`, `frontend/vercel.json`, `.github/workflows/backend-ci.yml` | Hosting, container and CI definitions. |

## 3. Dataset and data pipeline

### Inventory and coverage

| Path relative to `data/` | Rows × columns | Observation coverage | Distinct fund keys |
| --- | ---: | --- | ---: |
| `research/fund_performance.csv` | 2,750 × 16 | Jan 2024–Oct 2026, 33 months | 99 |
| `research/fund_features_and_targets.csv` | 2,717 × 28 | Jan 2024–Oct 2026, 33 months | 98 |
| `processed/integrated_fund_panel.csv` | 2,717 × 48 | Jan 2024–Oct 2026, 33 months | 98 |
| `research/prototype_training.csv` | 1,998 × 28 | Apr 2024–Aug 2026, 25 months | 95 |
| `research/InvestSense_ML_Dataset.csv` | 1,998 × 48 | Apr 2024–Aug 2026, 25 months | 95 |
| `research/training_table.csv` | 1,923 × 33 | Apr 2024–Aug 2026, 24 months | 95 |
| `processed/macroeconomic_indicators.csv` | 46 × 21 | Jan 2023–Oct 2026, 46 months | — |
| `processed/market_benchmarks.csv` | 66 × 6 | Jan 2024–Oct 2026, 33 months, two series | — |
| `documentation/source_manifest.csv` | 33 × 5 | Jan 2024–Oct 2026, 33 reports | — |
| `research/model_features.csv` | 28 × 1 | Ordered feature names | — |
| `documentation/data_dictionary.csv`, `macro_data_dictionary.csv` | 28 × 2, 20 × 2 | Field descriptions | — |

[Appendix B](#appendix-b-column-dictionary) documents columns, CSV-inferred types and missingness. Fund keys are normalized names. No duplicate fund-month key was found in the inspected fund tables. Across all historical rows, two identifiers have multiple category labels. Counts by historical category can therefore overlap. The latest-row directory and historical category universe also differ.

| Exact category value | Historical funds / rows | Currently eligible funds / rows | Latest-row funds |
| --- | ---: | ---: | ---: |
| CLOSE-ENDED INCOME FUNDS | 3 / 69 | 3 / 67 | 3 |
| OPEN ENDED SHARIAH MONEY MARKET FUNDS | 3 / 75 | 3 / 73 | 3 |
| OPEN-END EQUITY INDEX/SECTOR FUNDS | 4 / 132 | 4 / 128 | 4 |
| OPEN-ENDED BALANCED FUNDS (EQUITY & FIXED INCOME) | 13 / 338 | 13 / 328 | 13 |
| OPEN-ENDED EQUITY AND FIXED INCOME FUND | 1 / 24 | 1 / 23 | 0 |
| OPEN-ENDED GILT-EDGED FUNDS | 11 / 313 | 11 / 303 | 10 |
| OPEN-ENDED GILT-EDGED MONEY-MARKET FUNDS | 1 / 4 | 1 / 4 | 1 |
| OPEN-ENDED GROWTH FUNDS (EQUITY) | 14 / 381 | 14 / 369 | 14 |
| OPEN-ENDED INCOME FUNDS | **24 / 634** | **24 / 615** | **24** |
| OPEN-ENDED IPO FUND | 1 / 31 | 1 / 30 | 1 |
| OPEN-ENDED MONEY-MARKET FUNDS | 25 / 683 | 25 / 662 | 24 |
| OPEN-ENDED SHARIAH FUNDS - EQUITY | 1 / 33 | 1 / 32 | 1 |

“Currently eligible” means the existing `DataService.eligible` filter, which requires positive NAV per unit and excludes reconstructed macro rows. It yields 2,634 rows overall. The existing labelled training export has 446 qualifying rows for 22 open-ended income fund keys, using the old target. The 615 count is a serving-eligibility count and does not establish target availability for the proposed volatility forecast. An illustrative read-only check found 491 observations across 23 fund keys with all four NAVs present at t, t+1, t+2 and t+3, using serving eligibility and the category at t. The anchor dates range from January 2024 through July 2026. This count uses one candidate calendar window and does not apply additional lookback, vintage, future category or split requirements.

### Sources, preparation and missing data

- `data/research/build.py` documents the historical UTASL PDF extraction with Poppler layout text, fund/benchmark detection, normalized keys, report pages, USD exclusion, rejection of ambiguous duplicate keys and positive NAV filtering. It writes the fund performance, manifest, benchmark and prototype files. The final archive documents the later CBSL merge in `data/research/FINAL_README.md`. The checked-in raw preparation script covers the UTASL stage. Original PDF/workbook vintages and a complete original macro extraction script are unavailable in the application checkout. [UTASL monthly reports](https://www.utasl.lk/performance-reports/) · [CBSL monthly indicators](https://www.cbsl.gov.lk/statistics/economic-indicators/monthly-indicators) · [CBSL monetary tables](https://www.cbsl.gov.lk/en/statistics/statistical-tables/monetary-sector)
- Fund lags match exact calendar months for the same key. A trailing return is 100 × (current NAV / lagged NAV − 1). ASPI and S&P Sri Lanka 20 report first-column year-to-date changes. The panel joins by observation month to macro inputs. The policy proxy uses the SDFR/SLFR midpoint before the OPR regime and uses OPR when available. Monthly index and exchange-rate changes use the previous calendar month.
- January 2025 fund reports are absent from the archive. The 83 August 2025 fund rows have the reconstruction flag, and 75 are in the labelled extract. CBSL macro observations for that month use a later report's prior-year comparison, with inflation derived from rounded indices. Training removes those August rows and blanks the three dependent September month-on-month inputs on 76 rows. The API excludes August from eligible date selection and applies the September mask on its serving feature frame. Historical market data retains the provenance flags.
- The integrated panel has 11,721 missing cells. Key gaps include 60 holder counts, 654 each for six-month NAV lag and return, 358 unavailable targets, 777 OPR blanks, and more than 2,300 blanks per flow field. The model-ready table has 1,133 missing cells. Macro OPR is missing in 22 months before November 2024. Amounts and NAV history are as reported, without verified dividend/distribution adjustments. Source release timestamps, revisions, fund reclassifications and active status are unverified.

### Target and leakage controls

The old target bridges t+1 to t+2. The notebook joins `training_table.csv` to the continuous label from `InvestSense_ML_Dataset.csv` strictly one-to-one on date and fund key. That yields 1,923 × 34 with both task labels. The allowlist excludes future NAV, target values, outcome dates, labels, source identifiers and fund keys. The backend drops future outcomes from the public fund data and only selects metadata feature names for inference. The split purges overlapping target windows and fits preprocessing inside each training fold. Label chronology is verified in the code. Actual point-in-time availability of the original reports remains unresolved.

## 4. Existing machine learning implementation

### Models and features

Notebook cell indices (zero-based) 8, 20, 29, 32, 35–53, 56, 59 and 65 cover data, preprocessing, time splits, baselines, model selection, evaluation, SHAP, optional NGBoost and export. The supplied notebook has no saved execution outputs. The fitted object and metrics CSV are direct evidence of the exported configuration. The serving loader was exercised during the audit.

| Joblib key | Estimator and exported settings | Weight |
| --- | --- | ---: |
| `("reg", "CatBoost depth 5")` | CatBoostRegressor, depth 5, RMSE loss, 150 iterations, learning rate 0.05, seed 42, two threads | 1.0 |
| `("reg", "LightGBM")` | LGBMRegressor, GBDT, 150 estimators, 15 leaves, no explicit depth limit (`-1`), 20 min child samples, learning rate 0.05, seed 42, two jobs | 0.0 |
| `("cls", "LightGBM")` | LGBMClassifier, same listed structural settings, no explicit class weight | 0.8 |
| `("cls", "CatBoost depth 3")` | CatBoostClassifier, depth 3, 150 iterations, learning rate 0.05, seed 42, two threads. The serialized constructor does not explicitly set a loss or class weights. | 0.2 |

Shared exported preprocessing is a scikit-learn `Pipeline(prep, est)` with a `ColumnTransformer`. Numeric columns get median imputation with `keep_empty_features=True`; fund category and manager get most-frequent imputation and dense one-hot encoding with unknown categories ignored. Exported tree models use the raw numeric mode, without scaling or binning in that preprocessing step. The notebook investigated optional APLR, EBM, and NGBoost (experiment export pins interpret 0.7.8, APLR 10.27.0 and NGBoost 0.6.1), class weighting, CatBoost depths and preprocessing variants. Those experiments are outside the serving artifact.

**Complete feature order** from metadata, verified against the fitted pipelines and `model_features.csv`:

```text
fund_category, management_company, total_nav_reported, nav_per_unit, unit_holders,
nav_lag_1m, return_1m_pct, nav_lag_3m, return_3m_pct, nav_lag_6m, return_6m_pct,
aspi_ytd_pct, sp_sl20_ytd_pct, ccpi_index, ccpi_yoy_pct, core_ccpi_index,
core_ccpi_yoy_pct, tbill_91d_pct, tbill_182d_pct, tbill_364d_pct, sdfr_pct,
slfr_pct, policy_proxy_pct, policy_regime, usd_lkr_avg, ccpi_index_mom_pct,
core_ccpi_index_mom_pct, usd_lkr_avg_mom_pct
```

Regression learns `target_return_pct = 100 × (NAV[t+2] / NAV[t+1] − 1)`. Classification learns `risk_label_2pct`, equal to 1 when the return is ≤ −2%. The separate −5% exploratory target is unused. The backend combines class-1 scores with soft voting and flags a score ≥ 0.05. This cutoff is on the score scale. Calibration is unverified.

### Validation and performance

The chronological holdout is May–August 2026, 340 observations with 65 positive events. The final fit uses 1,415 rows through February 2026, including 100 positive events, and drops 168 March–April rows with overlapping outcome windows. `oof` fits each candidate independently on historical folds and concatenates validation predictions. Validation windows are grouped in blocks of up to three observation months after the first seven training observation months. `choose` ranks candidates, selects the best model from a second family, and searches blend weights in 0.1 increments. It minimizes MAE for regression and maximizes average precision for classification. The classifier threshold maximizes validation F1 over 0.05–0.95 in 0.05 steps.

| Validation dates | Prior fitted rows | Validation rows | Validation positive events |
| --- | ---: | ---: | ---: |
| Feb to May 2025 | 536 | 242 | 6 |
| Jun to Sep 2025 | 698 | 232 | 4 |
| Oct to Dec 2025 | 934 | 237 | 10 |
| Jan to Feb 2026 | 1,087 | 168 | 29 |

| Regression | MAE | MSE | RMSE | R² |
| --- | ---: | ---: | ---: | ---: |
| CatBoost depth 5 / deployed blend | 1.2771 | 3.9097 | 1.9773 | −0.2102 |
| LightGBM | 2.1704 | 13.1867 | 3.6314 | −3.0817 |
| Ridge baseline | 8.4826 | 84.6236 | 9.1991 | −25.1934 |
| Zero-return baseline | 1.3427 | 3.2688 | 1.8080 | −0.0118 |

| Classification | Accuracy | Precision | Recall | F1 | Average precision | ROC-AUC | Brier |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Deployed blend | .8265 | .5319 | .7692 | .6289 | .4414 | .8550 | .1688 |
| LightGBM | .8206 | .5227 | .7077 | .6013 | .4587 | .8619 | .1732 |
| CatBoost depth 3 | .7941 | .4775 | .8154 | .6023 | .4228 | .8406 | .1680 |
| Balanced logistic baseline | .2647 | .2063 | 1.0000 | .3421 | .5144 | .7358 | .5374 |
| Training-prevalence baseline | .1912 | .1912 | 1.0000 | .3210 | .1912 | .5000 | .1691 |

Regression improved MAE against the zero-return baseline while baseline RMSE was lower. Classification produced the best F1 among those rows, while LightGBM ranked better by ROC-AUC and logistic regression led average precision. These are historical scores for the old targets and cannot benchmark volatility or clustering.

`artifacts/models.joblib` stores four fitted pipelines. `metadata.json` supplies task pairs, weights, feature order, cutoff and dates; `metrics.csv` holds test scores; `requirements.txt` documents the original runtime and research packages. `SHA256.json` records fingerprints. `ModelService` hashes the model and metadata to derive model version `fb4bd71e67b00348`. It loads a trusted local pickle-based artifact and validates estimator feature order and class 1. `scripts/verify_artifacts.py` compares expected file hashes and performs sample inference. The API startup hash calculation identifies the version but is distinct from the script’s manifest check.

## 5. Backend architecture

`main.py::lifespan` loads data, market and models through `load`, stores them on `app.state`, and constructs prediction and explanation services when the required dependencies are available. `dependencies.py::service` resolves each service for the handlers. Routes use synchronous inference handlers so heavy work is dispatched through FastAPI’s threadpool. An unavailable dependency produces 503. The health response reports individual component status and returns 503 in degraded state. Dataset `NotFound` maps to 404, `InvalidRequest` maps to 422, and FastAPI validates typed requests. Unexpected failures return a generic 500 and log the exception. CORS is configured from an environment allowlist. There is no repository-defined auth guard on the data or prediction routes.

| Method and path | Handler | Inputs → response |
| --- | --- | --- |
| GET `/health` | `main.health` | None → `Health`, also on 503 |
| GET `/api/v1/overview` | `overview.overview` | None → `Overview` |
| GET `/api/v1/funds` | `funds.funds` | Search, category, manager, pagination, sort field/order → `FundPage` |
| GET `/api/v1/funds/categories` | `funds.categories` | None → string array |
| GET `/api/v1/funds/managers` | `funds.managers` | None → string array |
| GET `/api/v1/funds/{fund_id}` | `funds.detail` | Fund key → `FundDetail` |
| GET `/api/v1/funds/{fund_id}/history` | `funds.history` | Fund key and optional date bounds → `FundHistory` |
| GET `/api/v1/funds/{fund_id}/observation-dates` | `funds.dates` | Fund key → `ObservationDates` |
| POST `/api/v1/predict` | `predictions.predict` | `PredictionRequest` → `Prediction` |
| POST `/api/v1/explain` | `explanations.explain` | `ExplanationRequest` → `Explanation` |
| POST `/api/v1/compare` | `comparisons.comparison` | `ComparisonRequest` → `Comparison` |
| GET `/api/v1/market` | `market.latest` | None → `Market` |
| GET `/api/v1/market/history` | `market.history` | Optional date bounds → `Market` |
| GET `/api/v1/models` | `research.models` | None → `Models` |
| GET `/api/v1/metrics` | `research.metrics` | None → `Metrics` |
| GET `/api/v1/dataset` | `research.dataset` | None → `Dataset` |

FastAPI also supplies `/openapi.json`, `/docs`, `/docs/oauth2-redirect` and `/redoc`. [Appendix C](#appendix-c-openapi-contracts) lists typed query parameters and schema fields from the app’s generated OpenAPI document.

- `DataService` in `services/data_service.py` uses `read_monthly` to validate required columns, month-end dates and unique keys. It keeps an internal predictor allowlist, public-field projection, per-fund groups, latest records and eligibility groups. `observation` selects an exact supplied date or latest eligible row. The training table is also loaded for metrics and the explanation background, coupling historical availability to ML data files.
- `MarketService` reads macro and benchmark CSVs independently, validates numeric data, and groups latest benchmark observations. `utils/validation.py::features_from` enforces feature columns/order and conversions. `utils/serialization.py` maps missing values to JSON null. `utils/dates.py::month_end` implements calendar horizons.
- `ModelService.evaluate` runs only nonzero-weight components and combines predictions. `PredictionService.predict` uses a 512-entry process-local LRU keyed by fund/date. `_predict` computes both legacy outputs and packages horizon dates, score decision, weights, warnings and model freshness. There is no retraining on request.
- `comparison_service.compare` chooses a common eligible month across two to five unique fund IDs, then runs the full legacy prediction for each fund. It intersects available positive NAV history and indexes each series to 100 at the first common date. Historical comparison and legacy online predictions are coupled by its schema and dependency chain.
- `research.py` exposes the model metadata, metrics and dataset facts. Its `models` and `metrics` responses are shaped for exactly the old regression/classification tasks. `Dataset` and `Overview` can remain useful if their availability fields and eligibility claims are updated.

## 6. Explainable AI

The notebook’s cell 56 uses `shap.PermutationExplainer` over the blended prediction function and samples up to 30 training rows. In the online `ExplanationService`, the background is restricted first to the purged training partition and then to rows strictly earlier than the requested observation. A deterministic sample uses seed 42. Features are factorized to reversible numeric codes, including missing values, so masking can evaluate the real pipelines on their original input scale. The independent masker substitutes background values. This can mix correlated fund and macro inputs across observed contexts, which limits interpretation. The explainer explains local model behaviour. [SHAP permutation documentation](https://shap.readthedocs.io/en/latest/generated/shap.PermutationExplainer.html)

`ExplanationService._explain` evaluates the weighted model output, requests a permutation budget of `3 × (2 × feature_count + 1)`, and checks `abs(base + sum(contributions) − prediction) ≤ 1e-6`. It sorts signed contributions by magnitude. The explanation cache is keyed by fund/date/task and accesses it under a lock. No preceding training sample or a failed explanation can yield an unavailable response with a reason.

`POST /api/v1/explain` expects fund ID, explicit observation date, and a task of `regression` or `classification`. It returns status, units, base value, prediction, signed/ranked per-feature entries, background size, error, model version, method and limitations. `frontend/src/components/predictions/ExplanationPanel.tsx` switches between two legacy tabs and renders observed values, signed bars and background/prediction summary. The frontend displays the top ten contributions and links their units to the selected task.

## 7. Frontend architecture

`frontend/src/main.tsx` provides the React root, router, Motion preferences and TanStack Query client. `App.tsx` renders a shared `Layout` with nested routes. Home loads eagerly and the other page modules load lazily. `Layout.tsx` contains desktop/mobile navigation, skip link, route indicators, footer and keyboard escape handling.

| Browser routes | Components and data dependencies |
| --- | --- |
| `/` | `HomePage`, `Hero`, market snapshot and links to product areas. API reads market data. |
| `/funds` | `ExploreFundsPage` supports URL filters, debounced search and pagination. `FundTable` renders historical figures. |
| `/funds/:fundId`, `/intelligence` | `FundIntelligencePage` uses `FundPicker`, fund detail/history, `FinancialChart`, `Forecast` and `ExplanationPanel`. |
| `/compare` | `CompareFundsPage` selects common dates and uses indexed NAV with legacy forecast and downside columns. |
| `/market` | `MarketInsightsPage` draws macro and benchmark trends, and identifies reconstructed observations. |
| `/research` | `ResearchPage` and `components/research/Evaluation.tsx` bind architecture text and charts to legacy models and metric keys. |
| `*` | `NotFoundPage` fallback. |

`services/api.ts::request` uses `VITE_API_URL`, JSON, query parameters and cancellation. `hooks/queries.ts` provides TanStack cached reads and mutations, including `usePrediction`, `useExplanation`, `useComparison`, and `useDates`. URL search params and component state hold filters and selections. `types/openapi.ts` is generated from the backend contract; `types/index.ts` exposes the schema aliases. `FinancialChart` renders area, line and bar charts, while `Display.tsx` supplies reusable sections, stats, notices, loading states and range controls.

`styles/main.css` uses a light ivory background, dark forest/green surfaces, sage UI accents and brass/gold emphasis. CSS tokens specify forest `#153e30`, deep forest `#0d3024`, green `#285b45`, gold `#b88a36`, light gold `#e8c77a`, ivory `#f8f5ef`, sage `#dfe7d5`, ink `#17251e`, muted text `#59675e`, and border `#e2e5dc`. Heading typography is Playfair Display, with Inter for interface and tabular numbers. Shared heroes, cards, breakpoints, motion and locally stored WebP illustrations establish the visual system. The most directly coupled UI is `Forecast.tsx`, `ExplanationPanel.tsx`, the comparison result table, `ResearchPage.tsx`, and `Evaluation.tsx`. Home and fund pages also contain legacy terminology or eligibility assumptions.

## 8. Testing and verification

**Audit rerun:** 11 backend tests passed in 7.66 seconds. Eight warnings concern Starlette test-client deprecation and LightGBM feature names. The real pipelines and SHAP additivity tests passed. The run disabled the pytest cache and Python bytecode writes.

- `backend/tests/test_utils.py` checks feature order/coercion, null handling and date arithmetic. `backend/tests/test_backend.py` checks health/OpenAPI inventory, metadata validation, dataset/reconstruction guards, fund filters/history, requests and errors, real prediction parity with the saved notebook pipelines, comparison alignment, SHAP additivity for both tasks, market and metric exposure.
- `frontend/src/tests/api.test.ts` tests API query encoding, body shape, error handling and cancellation. `components.test.tsx` checks formatting, charts and navigation. `frontend/e2e/journey.spec.ts` covers desktop and mobile browser flows and unavailable API behaviour. The last documented frontend checks were 6 component/unit and 3 browser tests after the initial implementation, and 3 browser tests after the homepage correction. This audit did not rerun the frontend.
- `scripts/prepare_workspace.py` copies allowlisted archive entries and guards against overwriting differing contents. `scripts/verify_artifacts.py --check-archive` can check the file manifest and archive copies, then run predictions. `scripts/smoke_test.py` exercises the live backend health and forecast path. The prior separate rescoring reproduced saved-model and naive-baseline results against the metrics CSV. During this audit, the archive and SHA-256 verification command exited successfully and returned finite sample predictions.

## 9. Deployment and MLOps

| Area | Verified configuration |
| --- | --- |
| Container | `backend/Dockerfile` uses Python 3.12 slim and libgomp, installs backend requirements, copies app/artifacts/data from repository-root context, drops to an unprivileged user, and probes `/health`. Uvicorn starts from the container backend directory. |
| Render | `render.yaml` declares a Docker web service, root build context, the backend Dockerfile and the `/health` readiness route. Remote service and live deployment were outside audit scope. |
| Vercel | `frontend/vercel.json` uses Vite build output `dist` and an SPA fallback to `index.html`. The frontend subdirectory is the intended project root. |
| GitHub Actions | `.github/workflows/backend-ci.yml` defines checkout, Python 3.12, pip cache, lint, compilation and utility tests. Artifact verification and the backend suite require local fixture files and are skipped on pull-request events or missing fixtures. No frontend workflow is present. |
| Dependencies and artifacts | Backend serving and test pins are separate from the experiment export. Frontend uses `package-lock.json`. Dataset CSVs, model binary and archives are ignored by Git. A Git-only Render checkout does not contain required Docker build inputs. An authorized delivery path is a separate deployment prerequisite. |

**Environment variable names only:** `DATA_DIR`, `ARTIFACT_DIR`, `APP_ENV`, `LOG_LEVEL`, `ALLOWED_ORIGINS`, `EXPLANATION_CACHE_SIZE`, `PORT`, `PYTHONDONTWRITEBYTECODE`, `PYTHONUNBUFFERED`, `PYTHONPATH`, `VITE_API_URL`, `PLAYWRIGHT_CHANNEL`.

```powershell
.venv/Scripts/python scripts/prepare_workspace.py
.venv/Scripts/python -m pip install -r backend/requirements-dev.txt
.venv/Scripts/python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
.venv/Scripts/python -m pytest -q
cd frontend
npm.cmd ci
npm.cmd run dev
npm.cmd run build
npm.cmd test
npm.cmd run test:e2e
npm.cmd run types:api
```

The local branch is `main` and tracks `origin/main`; the existence of a configured remote does not establish hosting status. The runtime data is historical and local. Deployment needs a lawful distribution and access policy for the CSV-backed routes, plus independently verified service build and startup. No external deployment or destination was tested during this audit.

## 10. Migration impact analysis

The following proposals are **unimplemented**. Suggested names and routes describe possible boundaries. Exact profile definitions, features, eligibility, forecast formula, weights and scores remain research decisions.

| Disposition | Existing area | Proposed impact |
| --- | --- | --- |
| Retain | `routes` for fund listing, fund history and market data; `MarketService`; date and serialization utilities; frontend shell, filters, history charts and design system | Keep the historical product paths and reusable components. Confirm public schemas contain no future target data. |
| Modify | `DataService`, `read_monthly`, `utils/validation.py::FEATURES` and `features_from` | Separate general history, profile eligibility, volatility scoring eligibility and explanation background. Define independently versioned feature schemas. Preserve the fund-key mapping and historical category at the chosen reference date. |
| Modify | `main.lifespan`, `dependencies.service`, `Health`, `Overview`, `research.models`, `research.metrics`, `Dataset` | Load tasks separately and publish per-task availability. Split historical serving from ML artifact readiness. Give clustering and volatility distinct metrics, metadata schemas and versions. |
| Replace or deliberately version | `ModelService.evaluate`, `PredictionService._predict`, `POST /predict`, `POST /explain`, legacy `Prediction`, `Component`, `ExplanationRequest.task` | Remove class-1 lookup, downside cutoff and the old regression horizon from the new contract. Avoid reusing a stable response field for a different unit, and update caches to include task version and feature snapshots. |
| Modify | `comparison_service.compare`, `ComparedFund.prediction`, `CompareFundsPage` | Keep common-date/indexed historical charts. Make model output optional and task-specific so a non-income fund can still be compared historically. Avoid forcing a volatility date on cluster profiles. |
| Replace UI content | `Forecast.tsx`, `ExplanationPanel.tsx`, `Evaluation.tsx`, `ResearchPage.tsx`; modify `FundIntelligencePage.tsx`, `HomePage.tsx`, API hooks and generated types | Provide historical profiles for eligible categories and a separate volatility view for income funds. Change labels, plot units, eligibility messaging, and export contract. |
| Modify tests and MLOps | Backend OpenAPI route snapshot, integration suite, Playwright journey, artifact verifier, `requirements.txt`, Docker/CI | Test partial service failures, data eligibility, new horizons, SHAP additivity, and source-only deployment behaviour. Pin and verify the new XGBoost package and serialized artifacts in the target runtime. |

### GMM historical behaviour profiling

- Add a reproducible profile builder and an offline GMM training/evaluation entry point. Define whether a record represents a fund at a specific snapshot, a rolling fund-month profile, or a full historical aggregate. Fund-snapshot and rolling profiles require an explicit cutoff so future observations cannot change an as-of result.
- Start from historical return/dispersion features supported by coverage. Decide missingness thresholds, minimum history, scaling, outlier handling, and whether benchmark-relative features or category labels belong in the distance space. Raw NAV per unit, NAV size and shared macro inputs can dominate clustering without normalization. The data contain small categories, cross-category fund keys and a missing calendar month.
- Fit a distinct scaling/imputation pipeline and `GaussianMixture`, record the component count and covariance policy, and compare BIC/AIC, stability under resampling or adjacent snapshots, effective component sizes and interpretability. If training uses one row per fund, the historical panel has at most 98 distinct keys before history filters. If using multiple rows per fund, address unequal histories and serial dependence. Treat component IDs as artifact-scoped identifiers and membership probabilities as model assignments. Labels should describe observed profiles, with uncertainty shown for diffuse assignments. [scikit-learn Gaussian mixture documentation](https://scikit-learn.org/stable/modules/mixture.html)
- Proposed serving contracts could include `GET /api/v2/funds/{fund_id}/profile` and a profile summary route. Persist the fitted preprocessing, Gaussian parameters, profile feature order, data cutoff, component order and naming metadata. Add a profile service and UI for assignment probabilities, cluster descriptors and minimum-history exclusions. This task has no dependency on the volatility model.

### Three-month volatility forecasting

- Add an income-category target builder, temporal split generator, training entry point and separate inference service. Confirm the exact cohort using the historical `OPEN-ENDED INCOME FUNDS` category consistently. For funds with category changes, decide whether membership is determined at the serving observation or throughout the future target window.
- Define volatility before training. A possible monthly proxy is the standard deviation of three forward monthly NAV returns at t+1, t+2 and t+3, needing NAV at t through t+3. Decide simple versus log returns, sample versus population standard deviation, annualization, and whether the publication buffer shifts the window. These choices change date bounds, units, and sample size. The monthly CSV cannot directly supply daily realized volatility. Require consecutive observed months and never fill missing target returns using future or imputed NAV.
- Build targets from the integrated panel. The old training export is prefiltered for a different label and window. Keep per-feature and per-target date eligibility distinct. Purge all training labels whose new target windows overlap validation/test cutoffs. Use feasible rolling folds, a trailing-volatility or expanding-median baseline, and comparable MAE/RMSE on the same target and units. Fit LightGBM and XGBoost independently, select ensemble weights using validation only, and freeze them for the holdout. Use uncertainty and residual analysis by time/fund and record any non-negative prediction handling. No XGBoost version, hyperparameters or weights have been chosen. [XGBoost Python API](https://xgboost.readthedocs.io/en/stable/python/python_api.html)
- Proposed output includes fund ID, reference month, forecast start/end, predicted volatility with a declared unit, component estimates and weights, feature availability and artifact version. Use a route such as `POST /api/v2/volatility/predict` and task-specific date eligibility. Return an explicit out-of-scope or insufficient-history status for unsupported funds.

### SHAP and compatibility risks

- For volatility, the current permutation strategy can be adapted to a single task over the complete weighted function. Use earlier training observations from the income cohort, a declared background policy and units, and check additivity on the served output. TreeSHAP on both components is an option when features, masking semantics and baselines can be aligned. In a fixed linear blend, weighted component base values and contributions can be summed under the same attribution definition. If predictions are clipped, back-transformed or otherwise nonlinear after blending, explain the full output function or clearly label the model scale. [SHAP TreeExplainer documentation](https://shap.readthedocs.io/en/latest/generated/shap.TreeExplainer.html)
- Profile interpretation can display standardized feature summaries and membership probabilities. The volatility regression explainer cannot be reused as a causal or generic profile explanation. Preserve reproducible seeds, feature names and raw/transformed mappings.
- Main risks are a short month history and small income-fund cohort, overlapping windows, reconstructed or revised macro values, fund identity changes, unverified release dates and dividend adjustments, volatile estimates from only three monthly returns, category imbalance, schema drift in generated TypeScript, and rollout synchronization between API, artifacts and client. Pin the new dependencies and use versioned artifact manifests with integrity checks. Build/test with authorized data, keep old and new services independently deployable during any transition, then remove legacy endpoints and artifacts after compatibility checks.
- **Conclusion:** The existing CSV ingestion, FastAPI service pattern, React shell, historical views, validation utilities and SHAP workflow can support the migration. The current task contract, trained artifacts and target-generation assumptions need task-specific replacements. The architecture assessment does not establish that either proposed model will achieve acceptable out-of-time performance.

## Appendix A Workspace inventory

Tracked source and local research inputs. An unrelated untracked root file is outside the inventory.

```text
MyMoneyIn/
  .dockerignore
  .github/
    workflows/
      backend-ci.yml
  .gitignore
  InvestSense_Final_Integrated_Package.zip
  MYMONEYIN_ARCHITECTURE_AUDIT.md
  MyMoneyIn_ML_Research.ipynb
  README.md
  artifacts/
    SHA256.json
    metadata.json
    metrics.csv
    models.joblib
    requirements.txt
  backend/
    .env.example
    Dockerfile
    README.md
    app/
      __init__.py
      api/
        __init__.py
        comparisons.py
        explanations.py
        funds.py
        market.py
        overview.py
        predictions.py
        research.py
      config.py
      dependencies.py
      main.py
      schemas/
        __init__.py
        comparison.py
        explanation.py
        fund.py
        market.py
        prediction.py
        research.py
      services/
        __init__.py
        comparison_service.py
        data_service.py
        explanation_service.py
        market_service.py
        model_service.py
        prediction_service.py
      utils/
        __init__.py
        dates.py
        serialization.py
        validation.py
    requirements-dev.txt
    requirements.txt
    tests/
      test_backend.py
      test_utils.py
  data/
    documentation/
      DATA_CARD.md
      data_dictionary.csv
      macro_data_dictionary.csv
      source_manifest.csv
    processed/
      integrated_fund_panel.csv
      macroeconomic_indicators.csv
      market_benchmarks.csv
    research/
      FINAL_README.md
      InvestSense_ML_Dataset.csv
      README.md
      build.py
      fund_features_and_targets.csv
      fund_performance.csv
      model_features.csv
      prototype_training.csv
      training_table.csv
  frontend/
    .env.example
    .gitignore
    .gitkeep
    .prettierignore
    README.md
    e2e/
      journey.spec.ts
    eslint.config.js
    index.html
    package-lock.json
    package.json
    playwright.config.ts
    public/
      favicon.svg
      images/
        home.webp
        tiles.webp
    src/
      App.tsx
      components/
        charts/
          FinancialChart.tsx
        common/
          Display.tsx
        funds/
          FundPicker.tsx
          FundTable.tsx
        layout/
          Hero.tsx
          Layout.tsx
        predictions/
          ExplanationPanel.tsx
          Forecast.tsx
        research/
          Evaluation.tsx
        ui/
          Button.tsx
          Card.tsx
      hooks/
        queries.ts
      main.tsx
      pages/
        CompareFundsPage.tsx
        ExploreFundsPage.tsx
        FundIntelligencePage.tsx
        HomePage.tsx
        MarketInsightsPage.tsx
        NotFoundPage.tsx
        ResearchPage.tsx
      services/
        api.ts
      styles/
        main.css
      tests/
        api.test.ts
        components.test.tsx
        setup.ts
      types/
        index.ts
        openapi.ts
      utils/
        dates.ts
        formatting.ts
    tsconfig.json
    vercel.json
    vite.config.ts
  mymoneyin_artifacts.zip
  notebooks/
    MyMoneyIn_ML_Research.ipynb
  pyproject.toml
  render.yaml
  scripts/
    prepare_workspace.py
    smoke_test.py
    verify_artifacts.py
```

## Appendix B Column dictionary

Types use pandas CSV inference from each file. Dates and strings generally infer as `object`; the API parses selected dates and validates numeric fields separately. Counts are missing cells per column. Runtime field sources: [fund dictionary](data/documentation/data_dictionary.csv), [macro dictionary](data/documentation/macro_data_dictionary.csv), original preparation code, and CSV headers.

### data/documentation/data_dictionary.csv

28 rows, 2 columns, 0 exact duplicate rows.

| Column | Inferred type | Missing | Description |
| --- | --- | ---: | --- |
| `column` | `object` | 0 | Field name described by this dictionary. |
| `description` | `object` | 0 | Human-readable field definition. |

### data/documentation/macro_data_dictionary.csv

20 rows, 2 columns, 0 exact duplicate rows.

| Column | Inferred type | Missing | Description |
| --- | --- | ---: | --- |
| `column` | `object` | 0 | Field name described by this dictionary. |
| `description` | `object` | 0 | Human-readable field definition. |

### data/documentation/source_manifest.csv

33 rows, 5 columns, 0 exact duplicate rows.

| Column | Inferred type | Missing | Description |
| --- | --- | ---: | --- |
| `date` | `object` | 0 | Report month end |
| `source_pdf` | `object` | 0 | Original PDF filename |
| `fund_rows` | `int64` | 0 | Number of fund rows extracted from this source file before filtering. |
| `flow_columns_present` | `bool` | 0 | Flag indicating whether the report has flow columns. |
| `source_url` | `object` | 0 | Publisher source page. |

### data/processed/integrated_fund_panel.csv

2,717 rows, 48 columns, 0 exact duplicate rows.

| Column | Inferred type | Missing | Description |
| --- | --- | ---: | --- |
| `date` | `object` | 0 | Report month end |
| `fund_name` | `object` | 0 | Reported fund name |
| `fund_category` | `object` | 0 | Reported category |
| `management_company` | `object` | 0 | Reported manager |
| `total_nav_reported` | `float64` | 0 | Reported total NAV, currency as reported |
| `nav_per_unit` | `float64` | 0 | Reported NAV per unit |
| `unit_holders` | `float64` | 60 | Reported holders |
| `inflows` | `float64` | 2,315 | Reported inflows, limited months |
| `outflows` | `float64` | 2,318 | Reported outflows, limited months |
| `net_flow` | `float64` | 2,311 | Reported net flow, limited months |
| `currency` | `object` | 0 | Inferred currency label |
| `source_pdf` | `object` | 0 | Original PDF filename |
| `source_page` | `int64` | 0 | PDF page number |
| `fund_key` | `object` | 0 | Normalized name, not verified legal identifier |
| `nav_lag_1m` | `float64` | 179 | NAV per unit exactly 1 calendar months earlier |
| `return_1m_pct` | `float64` | 179 | NAV change over 1 months, percent |
| `nav_lag_3m` | `float64` | 372 | NAV per unit exactly 3 calendar months earlier |
| `return_3m_pct` | `float64` | 372 | NAV change over 3 months, percent |
| `nav_lag_6m` | `float64` | 654 | NAV per unit exactly 6 calendar months earlier |
| `return_6m_pct` | `float64` | 654 | NAV change over 6 months, percent |
| `future_nav_1m` | `float64` | 179 | Future NAV at t+1; never input |
| `future_nav_2m` | `float64` | 277 | Future NAV at t+2; never input |
| `target_return_pct` | `float64` | 358 | Future NAV change t+1 to t+2, percent; never input |
| `risk_label_5pct` | `float64` | 358 | Target: future NAV change <= -5%; never input |
| `risk_label_2pct` | `float64` | 358 | Alternative target: future NAV change <= -2%; never input |
| `target_end_date` | `object` | 0 | End of target window; never input |
| `aspi_ytd_pct` | `float64` | 0 | ASPI reported year-to-date return percent |
| `sp_sl20_ytd_pct` | `float64` | 0 | S&P SL20 reported year-to-date return percent |
| `macro_source_pdf` | `object` | 0 | CBSL PDF provenance |
| `ccpi_index` | `float64` | 0 | Headline CCPI, base 2021=100 |
| `ccpi_yoy_pct` | `float64` | 0 | Headline year-on-year inflation (%) |
| `core_ccpi_index` | `float64` | 0 | Core CCPI, base 2021=100 |
| `core_ccpi_yoy_pct` | `float64` | 0 | Core year-on-year inflation (%) |
| `tbill_91d_pct` | `float64` | 0 | 91-day Treasury bill last-week yield (%) |
| `tbill_182d_pct` | `float64` | 0 | 182-day Treasury bill last-week yield (%) |
| `tbill_364d_pct` | `float64` | 0 | 364-day Treasury bill last-week yield (%) |
| `sdfr_pct` | `float64` | 0 | Standing deposit facility rate (%) |
| `slfr_pct` | `float64` | 0 | Standing lending facility rate (%) |
| `usd_lkr_avg` | `float64` | 0 | Monthly average LKR per USD |
| `opr_pct` | `float64` | 777 | Overnight policy rate (%) when applicable |
| `inflation_yoy_derived` | `int64` | 0 | 1 if YoY calculated from rounded indices |
| `policy_source` | `object` | 0 | Policy rate source file |
| `policy_regime` | `int64` | 0 | 1 from November 2024, otherwise 0 |
| `policy_proxy_pct` | `float64` | 0 | OPR when available; otherwise midpoint of SDFR and SLFR (engineered proxy, not official rate) |
| `ccpi_index_mom_pct` | `float64` | 0 | Percentage change from previous calendar month |
| `core_ccpi_index_mom_pct` | `float64` | 0 | Percentage change from previous calendar month |
| `usd_lkr_avg_mom_pct` | `float64` | 0 | Percentage change from previous calendar month |
| `macro_reconstructed_later` | `int64` | 0 | 1 if prior-year values recovered from later report |

### data/processed/macroeconomic_indicators.csv

46 rows, 21 columns, 0 exact duplicate rows.

| Column | Inferred type | Missing | Description |
| --- | --- | ---: | --- |
| `date` | `object` | 0 | Report month end |
| `macro_source_pdf` | `object` | 0 | CBSL PDF provenance |
| `ccpi_index` | `float64` | 0 | Headline CCPI, base 2021=100 |
| `ccpi_yoy_pct` | `float64` | 0 | Headline year-on-year inflation (%) |
| `core_ccpi_index` | `float64` | 0 | Core CCPI, base 2021=100 |
| `core_ccpi_yoy_pct` | `float64` | 0 | Core year-on-year inflation (%) |
| `tbill_91d_pct` | `float64` | 0 | 91-day Treasury bill last-week yield (%) |
| `tbill_182d_pct` | `float64` | 0 | 182-day Treasury bill last-week yield (%) |
| `tbill_364d_pct` | `float64` | 0 | 364-day Treasury bill last-week yield (%) |
| `sdfr_pct` | `float64` | 0 | Standing deposit facility rate (%) |
| `slfr_pct` | `float64` | 0 | Standing lending facility rate (%) |
| `usd_lkr_avg` | `float64` | 0 | Monthly average LKR per USD |
| `opr_pct` | `float64` | 22 | Overnight policy rate (%) when applicable |
| `inflation_yoy_derived` | `int64` | 0 | 1 if YoY calculated from rounded indices |
| `policy_source` | `object` | 0 | Policy rate source file |
| `policy_regime` | `int64` | 0 | 1 from November 2024, otherwise 0 |
| `policy_proxy_pct` | `float64` | 0 | OPR when available; otherwise midpoint of SDFR and SLFR (engineered proxy, not official rate) |
| `ccpi_index_mom_pct` | `float64` | 1 | Percentage change from previous calendar month |
| `core_ccpi_index_mom_pct` | `float64` | 1 | Percentage change from previous calendar month |
| `usd_lkr_avg_mom_pct` | `float64` | 1 | Percentage change from previous calendar month |
| `macro_reconstructed_later` | `int64` | 0 | 1 if prior-year values recovered from later report |

### data/processed/market_benchmarks.csv

66 rows, 6 columns, 0 exact duplicate rows.

| Column | Inferred type | Missing | Description |
| --- | --- | ---: | --- |
| `date` | `object` | 0 | Report month end |
| `benchmark` | `object` | 0 | Name of the market index. |
| `reported_first_return_pct` | `float64` | 0 | First reported benchmark change, treated as year to date. |
| `performance_cells_raw` | `object` | 0 | Source performance cells in extraction order, as pipe-separated text. |
| `source_pdf` | `object` | 0 | Original PDF filename |
| `source_page` | `int64` | 0 | PDF page number |

### data/research/fund_features_and_targets.csv

2,717 rows, 28 columns, 0 exact duplicate rows.

| Column | Inferred type | Missing | Description |
| --- | --- | ---: | --- |
| `date` | `object` | 0 | Report month end |
| `fund_name` | `object` | 0 | Reported fund name |
| `fund_category` | `object` | 0 | Reported category |
| `management_company` | `object` | 0 | Reported manager |
| `total_nav_reported` | `float64` | 0 | Reported total NAV, currency as reported |
| `nav_per_unit` | `float64` | 0 | Reported NAV per unit |
| `unit_holders` | `float64` | 60 | Reported holders |
| `inflows` | `float64` | 2,315 | Reported inflows, limited months |
| `outflows` | `float64` | 2,318 | Reported outflows, limited months |
| `net_flow` | `float64` | 2,311 | Reported net flow, limited months |
| `currency` | `object` | 0 | Inferred currency label |
| `source_pdf` | `object` | 0 | Original PDF filename |
| `source_page` | `int64` | 0 | PDF page number |
| `fund_key` | `object` | 0 | Normalized name, not verified legal identifier |
| `nav_lag_1m` | `float64` | 179 | NAV per unit exactly 1 calendar months earlier |
| `return_1m_pct` | `float64` | 179 | NAV change over 1 months, percent |
| `nav_lag_3m` | `float64` | 372 | NAV per unit exactly 3 calendar months earlier |
| `return_3m_pct` | `float64` | 372 | NAV change over 3 months, percent |
| `nav_lag_6m` | `float64` | 654 | NAV per unit exactly 6 calendar months earlier |
| `return_6m_pct` | `float64` | 654 | NAV change over 6 months, percent |
| `future_nav_1m` | `float64` | 179 | Future NAV at t+1; never input |
| `future_nav_2m` | `float64` | 277 | Future NAV at t+2; never input |
| `target_return_pct` | `float64` | 358 | Future NAV change t+1 to t+2, percent; never input |
| `risk_label_5pct` | `float64` | 358 | Target: future NAV change <= -5%; never input |
| `risk_label_2pct` | `float64` | 358 | Alternative target: future NAV change <= -2%; never input |
| `target_end_date` | `object` | 0 | End of target window; never input |
| `aspi_ytd_pct` | `float64` | 0 | ASPI reported year-to-date return percent |
| `sp_sl20_ytd_pct` | `float64` | 0 | S&P SL20 reported year-to-date return percent |

### data/research/fund_performance.csv

2,750 rows, 16 columns, 0 exact duplicate rows.

| Column | Inferred type | Missing | Description |
| --- | --- | ---: | --- |
| `date` | `object` | 0 | Report month end |
| `fund_name` | `object` | 0 | Reported fund name |
| `fund_category` | `object` | 0 | Reported category |
| `management_company` | `object` | 0 | Reported manager |
| `total_nav_reported` | `float64` | 0 | Reported total NAV, currency as reported |
| `nav_per_unit` | `float64` | 0 | Reported NAV per unit |
| `unit_holders` | `float64` | 60 | Reported holders |
| `inflows` | `float64` | 2,343 | Reported inflows, limited months |
| `outflows` | `float64` | 2,346 | Reported outflows, limited months |
| `net_flow` | `float64` | 2,339 | Reported net flow, limited months |
| `performance_cells_raw` | `object` | 26 | Source performance cells in extraction order, as pipe-separated text. |
| `currency` | `object` | 0 | Inferred currency label |
| `source_pdf` | `object` | 0 | Original PDF filename |
| `source_page` | `int64` | 0 | PDF page number |
| `source_line` | `object` | 0 | Original extracted PDF table line, retained for provenance. |
| `fund_key` | `object` | 0 | Normalized name, not verified legal identifier |

### data/research/InvestSense_ML_Dataset.csv

1,998 rows, 48 columns, 0 exact duplicate rows.

| Column | Inferred type | Missing | Description |
| --- | --- | ---: | --- |
| `date` | `object` | 0 | Report month end |
| `fund_name` | `object` | 0 | Reported fund name |
| `fund_category` | `object` | 0 | Reported category |
| `management_company` | `object` | 0 | Reported manager |
| `total_nav_reported` | `float64` | 0 | Reported total NAV, currency as reported |
| `nav_per_unit` | `float64` | 0 | Reported NAV per unit |
| `unit_holders` | `float64` | 45 | Reported holders |
| `inflows` | `float64` | 1,764 | Reported inflows, limited months |
| `outflows` | `float64` | 1,765 | Reported outflows, limited months |
| `net_flow` | `float64` | 1,761 | Reported net flow, limited months |
| `currency` | `object` | 0 | Inferred currency label |
| `source_pdf` | `object` | 0 | Original PDF filename |
| `source_page` | `int64` | 0 | PDF page number |
| `fund_key` | `object` | 0 | Normalized name, not verified legal identifier |
| `nav_lag_1m` | `float64` | 81 | NAV per unit exactly 1 calendar months earlier |
| `return_1m_pct` | `float64` | 81 | NAV change over 1 months, percent |
| `nav_lag_3m` | `float64` | 0 | NAV per unit exactly 3 calendar months earlier |
| `return_3m_pct` | `float64` | 0 | NAV change over 3 months, percent |
| `nav_lag_6m` | `float64` | 351 | NAV per unit exactly 6 calendar months earlier |
| `return_6m_pct` | `float64` | 351 | NAV change over 6 months, percent |
| `future_nav_1m` | `float64` | 0 | Future NAV at t+1; never input |
| `future_nav_2m` | `float64` | 0 | Future NAV at t+2; never input |
| `target_return_pct` | `float64` | 0 | Future NAV change t+1 to t+2, percent; never input |
| `risk_label_5pct` | `int64` | 0 | Target: future NAV change <= -5%; never input |
| `risk_label_2pct` | `int64` | 0 | Alternative target: future NAV change <= -2%; never input |
| `target_end_date` | `object` | 0 | End of target window; never input |
| `aspi_ytd_pct` | `float64` | 0 | ASPI reported year-to-date return percent |
| `sp_sl20_ytd_pct` | `float64` | 0 | S&P SL20 reported year-to-date return percent |
| `macro_source_pdf` | `object` | 0 | CBSL PDF provenance |
| `ccpi_index` | `float64` | 0 | Headline CCPI, base 2021=100 |
| `ccpi_yoy_pct` | `float64` | 0 | Headline year-on-year inflation (%) |
| `core_ccpi_index` | `float64` | 0 | Core CCPI, base 2021=100 |
| `core_ccpi_yoy_pct` | `float64` | 0 | Core year-on-year inflation (%) |
| `tbill_91d_pct` | `float64` | 0 | 91-day Treasury bill last-week yield (%) |
| `tbill_182d_pct` | `float64` | 0 | 182-day Treasury bill last-week yield (%) |
| `tbill_364d_pct` | `float64` | 0 | 364-day Treasury bill last-week yield (%) |
| `sdfr_pct` | `float64` | 0 | Standing deposit facility rate (%) |
| `slfr_pct` | `float64` | 0 | Standing lending facility rate (%) |
| `usd_lkr_avg` | `float64` | 0 | Monthly average LKR per USD |
| `opr_pct` | `float64` | 536 | Overnight policy rate (%) when applicable |
| `inflation_yoy_derived` | `int64` | 0 | 1 if YoY calculated from rounded indices |
| `policy_source` | `object` | 0 | Policy rate source file |
| `policy_regime` | `int64` | 0 | 1 from November 2024, otherwise 0 |
| `policy_proxy_pct` | `float64` | 0 | OPR when available; otherwise midpoint of SDFR and SLFR (engineered proxy, not official rate) |
| `ccpi_index_mom_pct` | `float64` | 0 | Percentage change from previous calendar month |
| `core_ccpi_index_mom_pct` | `float64` | 0 | Percentage change from previous calendar month |
| `usd_lkr_avg_mom_pct` | `float64` | 0 | Percentage change from previous calendar month |
| `macro_reconstructed_later` | `int64` | 0 | 1 if prior-year values recovered from later report |

### data/research/model_features.csv

28 rows, 1 columns, 0 exact duplicate rows.

| Column | Inferred type | Missing | Description |
| --- | --- | ---: | --- |
| `feature` | `object` | 0 | Model input field name in the exported feature order. |

### data/research/prototype_training.csv

1,998 rows, 28 columns, 0 exact duplicate rows.

| Column | Inferred type | Missing | Description |
| --- | --- | ---: | --- |
| `date` | `object` | 0 | Report month end |
| `fund_name` | `object` | 0 | Reported fund name |
| `fund_category` | `object` | 0 | Reported category |
| `management_company` | `object` | 0 | Reported manager |
| `total_nav_reported` | `float64` | 0 | Reported total NAV, currency as reported |
| `nav_per_unit` | `float64` | 0 | Reported NAV per unit |
| `unit_holders` | `float64` | 45 | Reported holders |
| `inflows` | `float64` | 1,764 | Reported inflows, limited months |
| `outflows` | `float64` | 1,765 | Reported outflows, limited months |
| `net_flow` | `float64` | 1,761 | Reported net flow, limited months |
| `currency` | `object` | 0 | Inferred currency label |
| `source_pdf` | `object` | 0 | Original PDF filename |
| `source_page` | `int64` | 0 | PDF page number |
| `fund_key` | `object` | 0 | Normalized name, not verified legal identifier |
| `nav_lag_1m` | `float64` | 81 | NAV per unit exactly 1 calendar months earlier |
| `return_1m_pct` | `float64` | 81 | NAV change over 1 months, percent |
| `nav_lag_3m` | `float64` | 0 | NAV per unit exactly 3 calendar months earlier |
| `return_3m_pct` | `float64` | 0 | NAV change over 3 months, percent |
| `nav_lag_6m` | `float64` | 351 | NAV per unit exactly 6 calendar months earlier |
| `return_6m_pct` | `float64` | 351 | NAV change over 6 months, percent |
| `future_nav_1m` | `float64` | 0 | Future NAV at t+1; never input |
| `future_nav_2m` | `float64` | 0 | Future NAV at t+2; never input |
| `target_return_pct` | `float64` | 0 | Future NAV change t+1 to t+2, percent; never input |
| `risk_label_5pct` | `int64` | 0 | Target: future NAV change <= -5%; never input |
| `risk_label_2pct` | `int64` | 0 | Alternative target: future NAV change <= -2%; never input |
| `target_end_date` | `object` | 0 | End of target window; never input |
| `aspi_ytd_pct` | `float64` | 0 | ASPI reported year-to-date return percent |
| `sp_sl20_ytd_pct` | `float64` | 0 | S&P SL20 reported year-to-date return percent |

### data/research/training_table.csv

1,923 rows, 33 columns, 0 exact duplicate rows.

| Column | Inferred type | Missing | Description |
| --- | --- | ---: | --- |
| `date` | `object` | 0 | Report month end |
| `fund_key` | `object` | 0 | Normalized name, not verified legal identifier |
| `fund_category` | `object` | 0 | Reported category |
| `management_company` | `object` | 0 | Reported manager |
| `total_nav_reported` | `float64` | 0 | Reported total NAV, currency as reported |
| `nav_per_unit` | `float64` | 0 | Reported NAV per unit |
| `unit_holders` | `float64` | 43 | Reported holders |
| `nav_lag_1m` | `float64` | 81 | NAV per unit exactly 1 calendar months earlier |
| `return_1m_pct` | `float64` | 81 | NAV change over 1 months, percent |
| `nav_lag_3m` | `float64` | 0 | NAV per unit exactly 3 calendar months earlier |
| `return_3m_pct` | `float64` | 0 | NAV change over 3 months, percent |
| `nav_lag_6m` | `float64` | 350 | NAV per unit exactly 6 calendar months earlier |
| `return_6m_pct` | `float64` | 350 | NAV change over 6 months, percent |
| `aspi_ytd_pct` | `float64` | 0 | ASPI reported year-to-date return percent |
| `sp_sl20_ytd_pct` | `float64` | 0 | S&P SL20 reported year-to-date return percent |
| `ccpi_index` | `float64` | 0 | Headline CCPI, base 2021=100 |
| `ccpi_yoy_pct` | `float64` | 0 | Headline year-on-year inflation (%) |
| `core_ccpi_index` | `float64` | 0 | Core CCPI, base 2021=100 |
| `core_ccpi_yoy_pct` | `float64` | 0 | Core year-on-year inflation (%) |
| `tbill_91d_pct` | `float64` | 0 | 91-day Treasury bill last-week yield (%) |
| `tbill_182d_pct` | `float64` | 0 | 182-day Treasury bill last-week yield (%) |
| `tbill_364d_pct` | `float64` | 0 | 364-day Treasury bill last-week yield (%) |
| `sdfr_pct` | `float64` | 0 | Standing deposit facility rate (%) |
| `slfr_pct` | `float64` | 0 | Standing lending facility rate (%) |
| `policy_proxy_pct` | `float64` | 0 | OPR when available; otherwise midpoint of SDFR and SLFR (engineered proxy, not official rate) |
| `policy_regime` | `int64` | 0 | 1 from November 2024, otherwise 0 |
| `usd_lkr_avg` | `float64` | 0 | Monthly average LKR per USD |
| `ccpi_index_mom_pct` | `float64` | 76 | Percentage change from previous calendar month |
| `core_ccpi_index_mom_pct` | `float64` | 76 | Percentage change from previous calendar month |
| `usd_lkr_avg_mom_pct` | `float64` | 76 | Percentage change from previous calendar month |
| `target_end_date` | `object` | 0 | End of target window; never input |
| `risk_label_2pct` | `int64` | 0 | Alternative target: future NAV change <= -2%; never input |
| `risk_label_5pct` | `int64` | 0 | Target: future NAV change <= -5%; never input |

## Appendix C OpenAPI contracts

Generated from the current FastAPI application. Fields marked required must appear even where their values may be null. Additional runtime validation includes distinct comparison IDs and date eligibility.

### Path and query parameters

| Operation | Parameter | Location | Required | Schema |
| --- | --- | --- | --- | --- |
| GET `/api/v1/funds` | `search` | query | no | `string [maxLength=120] [default=]` |
| GET `/api/v1/funds` | `category` | query | no | `string [maxLength=160] or null` |
| GET `/api/v1/funds` | `manager` | query | no | `string [maxLength=160] or null` |
| GET `/api/v1/funds` | `sort_by` | query | no | `fund_name / date / nav_per_unit / total_nav_reported / unit_holders / return_1m_pct / return_3m_pct / return_6m_pct` |
| GET `/api/v1/funds` | `sort_order` | query | no | `asc / desc` |
| GET `/api/v1/funds` | `page` | query | no | `integer [minimum=1] [maximum=10000] [default=1]` |
| GET `/api/v1/funds` | `page_size` | query | no | `integer [minimum=1] [maximum=100] [default=20]` |
| GET `/api/v1/funds/{fund_id}` | `fund_id` | path | yes | `string [minLength=1] [maxLength=160]` |
| GET `/api/v1/funds/{fund_id}/history` | `fund_id` | path | yes | `string [minLength=1] [maxLength=160]` |
| GET `/api/v1/funds/{fund_id}/history` | `start_date` | query | no | `string (date) or null` |
| GET `/api/v1/funds/{fund_id}/history` | `end_date` | query | no | `string (date) or null` |
| GET `/api/v1/funds/{fund_id}/observation-dates` | `fund_id` | path | yes | `string [minLength=1] [maxLength=160]` |
| GET `/api/v1/market/history` | `start_date` | query | no | `string (date) or null` |
| GET `/api/v1/market/history` | `end_date` | query | no | `string (date) or null` |

### Request and response models

#### Benchmark

| Field | Required | Type and constraints |
| --- | --- | --- |
| `date` | yes | `string (date)` |
| `benchmark` | yes | `string` |
| `reported_first_return_pct` | yes | `number or null` |
| `source_pdf` | yes | `string` |
| `source_page` | yes | `number or null` |

#### ComparedFund

| Field | Required | Type and constraints |
| --- | --- | --- |
| `fund` | yes | `FundRecord` |
| `prediction` | yes | `Prediction` |
| `normalized_nav` | yes | `array of IndexPoint` |

#### Comparison

| Field | Required | Type and constraints |
| --- | --- | --- |
| `observation_date` | yes | `string (date)` |
| `common_history_dates` | yes | `array of string (date)` |
| `funds` | yes | `array of ComparedFund` |
| `warnings` | yes | `array of string` |

#### ComparisonRequest

| Field | Required | Type and constraints |
| --- | --- | --- |
| `fund_ids` | yes | `array of string [minLength=1] [maxLength=160] [minItems=2] [maxItems=5]` |
| `observation_date` | no | `string (date) or null` |

#### Component

| Field | Required | Type and constraints |
| --- | --- | --- |
| `model` | yes | `string` |
| `weight` | yes | `number` |
| `output` | yes | `number or null` |

#### Contribution

| Field | Required | Type and constraints |
| --- | --- | --- |
| `feature` | yes | `string` |
| `observed_value` | yes | `string or number or null` |
| `contribution` | yes | `number` |
| `units` | yes | `percentage_points / classification_score` |
| `direction` | yes | `increase / decrease / neutral` |

#### Dataset

| Field | Required | Type and constraints |
| --- | --- | --- |
| `fund_count` | yes | `integer` |
| `category_count` | yes | `integer` |
| `manager_count` | yes | `integer` |
| `first_observation_date` | yes | `string (date)` |
| `latest_observation_date` | yes | `string (date)` |
| `observation_months` | yes | `integer` |
| `dimensions` | yes | `map of integer` |
| `methodology` | yes | `string` |
| `sources` | yes | `map of string` |
| `fund_report_manifest` | yes | `array of map of string or integer or boolean or string (date) or null` |
| `missing_fund_months` | yes | `array of string (date)` |
| `reconstructed_macro_months` | yes | `array of string (date)` |
| `missing_feature_counts` | yes | `map of integer` |
| `limitations` | yes | `array of string` |

#### Explanation

| Field | Required | Type and constraints |
| --- | --- | --- |
| `fund_id` | yes | `string` |
| `observation_date` | yes | `string (date)` |
| `task` | yes | `regression / classification` |
| `units` | yes | `percentage_points / classification_score` |
| `status` | yes | `available / unavailable` |
| `base_value` | yes | `number or null` |
| `prediction` | yes | `number or null` |
| `additivity_error` | yes | `number or null` |
| `background_rows` | yes | `integer` |
| `contributions` | yes | `array of Contribution` |
| `model_version` | yes | `string` |
| `method` | yes | `string` |
| `limitations` | yes | `array of string` |
| `reason` | no | `string or null` |

#### ExplanationRequest

| Field | Required | Type and constraints |
| --- | --- | --- |
| `fund_id` | yes | `string [minLength=1] [maxLength=160]` |
| `observation_date` | yes | `string (date)` |
| `task` | yes | `regression / classification` |

#### Freshness

| Field | Required | Type and constraints |
| --- | --- | --- |
| `latest_dataset_observation_date` | yes | `string (date)` |
| `latest_eligible_fund_observation_date` | yes | `string (date)` |
| `observation_after_training` | yes | `boolean` |
| `training_last_observation_date` | yes | `string (date)` |
| `historical_dataset` | yes | `boolean` |

#### FundDetail

| Field | Required | Type and constraints |
| --- | --- | --- |
| `latest_record` | yes | `FundRecord` |
| `latest_eligible_observation_date` | yes | `string (date) or null` |
| `first_observation_date` | yes | `string (date)` |
| `observation_count` | yes | `integer` |
| `limitations` | yes | `array of string` |

#### FundHistory

| Field | Required | Type and constraints |
| --- | --- | --- |
| `fund_id` | yes | `string` |
| `observations` | yes | `array of FundRecord` |

#### FundPage

| Field | Required | Type and constraints |
| --- | --- | --- |
| `items` | yes | `array of FundRecord` |
| `page` | yes | `integer` |
| `page_size` | yes | `integer` |
| `total` | yes | `integer` |

#### FundRecord

| Field | Required | Type and constraints |
| --- | --- | --- |
| `fund_id` | yes | `string` |
| `fund_name` | yes | `string` |
| `fund_category` | yes | `string or null` |
| `management_company` | yes | `string or null` |
| `date` | yes | `string (date)` |
| `nav_per_unit` | yes | `number or null` |
| `total_nav_reported` | yes | `number or null` |
| `unit_holders` | yes | `number or null` |
| `return_1m_pct` | yes | `number or null` |
| `return_3m_pct` | yes | `number or null` |
| `return_6m_pct` | yes | `number or null` |
| `currency` | yes | `string or null` |
| `source_pdf` | yes | `string` |
| `source_page` | yes | `number` |
| `missing_fields` | yes | `array of string` |
| `active_status_verified` | yes | `boolean` |

#### HTTPValidationError

| Field | Required | Type and constraints |
| --- | --- | --- |
| `detail` | no | `array of ValidationError` |

#### Health

| Field | Required | Type and constraints |
| --- | --- | --- |
| `status` | yes | `string` |
| `data_available` | yes | `boolean` |
| `models_loaded` | yes | `boolean` |
| `explanations_available` | yes | `boolean` |
| `market_available` | yes | `boolean` |

#### IndexPoint

| Field | Required | Type and constraints |
| --- | --- | --- |
| `date` | yes | `string (date)` |
| `nav_index` | yes | `number` |

#### MacroRecord

| Field | Required | Type and constraints |
| --- | --- | --- |
| `date` | yes | `string (date)` |
| `ccpi_index` | yes | `number or null` |
| `ccpi_yoy_pct` | yes | `number or null` |
| `core_ccpi_index` | yes | `number or null` |
| `core_ccpi_yoy_pct` | yes | `number or null` |
| `tbill_91d_pct` | yes | `number or null` |
| `tbill_182d_pct` | yes | `number or null` |
| `tbill_364d_pct` | yes | `number or null` |
| `sdfr_pct` | yes | `number or null` |
| `slfr_pct` | yes | `number or null` |
| `usd_lkr_avg` | yes | `number or null` |
| `opr_pct` | yes | `number or null` |
| `policy_regime` | yes | `number or null` |
| `policy_proxy_pct` | yes | `number or null` |
| `ccpi_index_mom_pct` | yes | `number or null` |
| `core_ccpi_index_mom_pct` | yes | `number or null` |
| `usd_lkr_avg_mom_pct` | yes | `number or null` |
| `macro_source_pdf` | yes | `string` |
| `policy_source` | yes | `string or null` |
| `macro_reconstructed_later` | yes | `boolean` |
| `inflation_yoy_derived` | yes | `boolean` |
| `missing_fields` | yes | `array of string` |

#### Market

| Field | Required | Type and constraints |
| --- | --- | --- |
| `macro` | yes | `array of MacroRecord` |
| `benchmarks` | yes | `array of Benchmark` |
| `notes` | yes | `array of string` |

#### Metrics

| Field | Required | Type and constraints |
| --- | --- | --- |
| `records` | yes | `array of map of string or number or null` |
| `test_start` | yes | `string (date)` |
| `test_end` | yes | `string (date) or null` |
| `notes` | yes | `array of string` |

#### ModelComponent

| Field | Required | Type and constraints |
| --- | --- | --- |
| `model` | yes | `string` |
| `weight` | yes | `number` |

#### Models

| Field | Required | Type and constraints |
| --- | --- | --- |
| `features` | yes | `array of string` |
| `regression` | yes | `array of ModelComponent` |
| `classification` | yes | `array of ModelComponent` |
| `threshold` | yes | `number` |
| `training_last` | yes | `string (date)` |
| `test_start` | yes | `string (date)` |
| `target_definition` | yes | `string` |
| `downside_event_definition` | yes | `string` |
| `version` | yes | `string` |
| `sha256` | yes | `map of string` |
| `limitations` | yes | `array of string` |
| `notes` | yes | `array of string` |

#### ObservationDates

| Field | Required | Type and constraints |
| --- | --- | --- |
| `fund_id` | yes | `string` |
| `observation_dates` | yes | `array of string (date)` |

#### Overview

| Field | Required | Type and constraints |
| --- | --- | --- |
| `fund_count` | yes | `integer` |
| `category_count` | yes | `integer` |
| `manager_count` | yes | `integer` |
| `first_observation_date` | yes | `string (date)` |
| `latest_observation_date` | yes | `string (date)` |
| `observation_months` | yes | `integer` |
| `model_available` | yes | `boolean` |
| `methodology` | yes | `string` |
| `limitations` | yes | `array of string` |

#### Prediction

| Field | Required | Type and constraints |
| --- | --- | --- |
| `fund_id` | yes | `string` |
| `fund_name` | yes | `string` |
| `fund_category` | yes | `string or null` |
| `observation_date` | yes | `string (date)` |
| `forecast_start_date` | yes | `string (date)` |
| `forecast_end_date` | yes | `string (date)` |
| `target_definition` | yes | `string` |
| `regression_nav_change_pct` | yes | `number` |
| `classification_downside_score` | yes | `number` |
| `classification_decision_threshold` | yes | `number` |
| `predicted_downside_event` | yes | `boolean` |
| `downside_event_definition` | yes | `string` |
| `components` | yes | `map of array of Component` |
| `model_version` | yes | `string` |
| `missing_features` | yes | `array of string` |
| `limitations` | yes | `array of string` |
| `data_freshness` | yes | `Freshness` |

#### PredictionRequest

| Field | Required | Type and constraints |
| --- | --- | --- |
| `fund_id` | yes | `string [minLength=1] [maxLength=160]` |
| `observation_date` | no | `string (date) or null` |

#### ValidationError

| Field | Required | Type and constraints |
| --- | --- | --- |
| `loc` | yes | `array of string or integer` |
| `msg` | yes | `string` |
| `type` | yes | `string` |
