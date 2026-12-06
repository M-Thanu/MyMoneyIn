# MyMoneyIn backend migration handoff

This handoff records the pre-implementation boundary. The [final application report](MYMONEYIN_FINAL_APPLICATION_REPORT.md) describes the completed integration.

## Current boundary

The new research is isolated on `feature/fund-behaviour-volatility`. Existing FastAPI routes and React screens continue to use their original model files. The next stage can reuse the historical fund directory and charts, layered FastAPI services, chronological lookup, response validation and SHAP presentation. Update product terminology and schemas only after review. See [experiment results](MYMONEYIN_ML_IMPLEMENTATION_REPORT.md) for the evidence and the [architecture audit](MYMONEYIN_ARCHITECTURE_AUDIT.md) for the existing dependency map.

For the backend cutover, verify access to the authorized dataset and fitted exports, add XGBoost with its exact compatible version, and use the manifest to verify a read-only release before deserializing trusted objects. Run both readiness paths independently, regenerate the OpenAPI client, then update comparisons, research metadata, cache keys and end-to-end tests. Archived artifacts can support rollback during the transition. Do not expose data-backed endpoints before verifying redistribution and access conditions.

## Artifacts and dependencies

| Location under `artifacts/behaviour_volatility/` | Contents |
| --- | --- |
| `manifest.json`, `data_quality.json` | Version, hashes, configuration, source CSV fingerprints, package versions and eligibility counts |
| `clustering/` | GMM, fitted scaler, profile feature order, ID-to-name mapping, cohorts and metrics |
| `regression/` | Three separately serialized preprocessing/estimator objects, ensemble weights, ordered features, validation/evaluation predictions and score tables |
| `explainability/` | Model-specific background, global and local SHAP exports, bin-conditioned summaries and reconstruction tolerance |
| `figures/` | Research plots |

The active models remain under the original `artifacts/` paths. The old release is separately archived in `ml_research/archive/legacy_nav_downside/`. The new runtime needs the research package importable alongside the serving app so Joblib can resolve `ml_research.regression.Fitted`. `ml_research/requirements.txt` records research pins. The serving subset needs the existing numerical/model dependencies plus XGBoost 3.1.3. Notebook tooling and plotting can stay outside the serving image. The feature builder reads `data/processed/integrated_fund_panel.csv`; forecasting also reads the macro and benchmark CSVs. After verifying the manifest once at startup, load only the files required for the requested task and cache process-local read-only fitted objects.

## Python integration contracts

```python
from pathlib import Path
from ml_research.inference import profile_fund, profile_snapshot, forecast_volatility
from ml_research.run import verify

data_dir = Path("data")
release = Path("artifacts/behaviour_volatility")
verify(release)
profiles = profile_snapshot(data_dir, release, "2025-10-31")
profile = profile_fund(data_dir, release, profiles[0]["fund_id"], "2025-10-31")
forecast = forecast_volatility(data_dir, release, "asiasecuritiesdynamicincomefund",
                              "2026-10-31", include_shap=True)
```

- Profiling requires an available month-end at or after the GMM fit date and six consecutive historical returns. Returns a fund ID, observation date, component identifier, descriptive label, component probability map, as-of features, fitted-snapshot profile and version. Profile statistics describe the frozen fitted cluster. The same function can retrieve all available profiles for the selected month. Probability is a membership estimate.
- Forecasting requires an open-ended income classification at the requested month-end, at or after the release origin. Three consecutive historical returns are required. Forward observations are excluded from feature construction. Forecast horizon comprises t+1 through t+4, with changes ending at t+2/t+3/t+4. Values are unannualized percentage points of monthly-return volatility.
- `forecast_volatility` returns prediction, previous three-month volatility, their difference, dates, model version, evaluation summary, data-quality details and optional SHAP. SHAP contributors are signed in percentage points, with observed value, feature name, direction, background expectation, prediction, reconstruction error and tolerance. Explanations describe model output and can be disabled independently. Verify additivity before returning results.
- `IneligibleObservation` signals scope, invalid date or insufficient history. Use well-defined HTTP 422/404 error codes with machine-readable reasons, and 503 when artifacts are unavailable or fail verification. For older forecast origins, expose stored walk-forward predictions as historical evaluation rather than rolling the deployed artifact backwards.

## Proposed API compatibility

| Proposed route | Contract |
| --- | --- |
| GET `/api/v2/funds/{fund_id}/profile?observation_date=YYYY-MM-DD` | One GMM profile |
| GET `/api/v2/profiles?observation_date=YYYY-MM-DD` | Eligible profile list |
| POST `/api/v2/volatility/predict` | `{fund_id, observation_date, include_shap?}` → one independent volatility prediction |
| GET `/api/v2/models` and `/api/v2/metrics` | Separate task availability and versioned evaluation contracts |

Use model versions and independently fingerprinted input snapshots in cache keys. Existing profile-agnostic fund browsing and indexed NAV charts are reusable. Comparison should expose a volatility field only where a fund is eligible and keep historical comparisons available across categories. Existing prediction/explanation fields use different targets and units; a versioned frontend/API migration should retire those contracts separately. The current prototype recomputes feature frames per request and reloads its selected artifacts. For API integration, add a startup cache and observation-indexed historical frame without changing the as-of masking semantics.

## Review gate

The artifacts and independent Python functions are ready for **backend integration review**. The ensemble's historical RMSE beat persistence while EWMA remained stronger. A single expanded LightGBM also had lower validation RMSE, and there is no untouched later test set in the current archive. Review the modelling choice, research-only presentation, allowed distribution and deployment data workflow before turning on any public serving.
