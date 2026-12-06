# MyMoneyIn

**Know Your Funds Better.** MyMoneyIn is a CM3720 Machine Learning research application for Sri Lankan unit trusts. Discover funds, read a historical intelligence report, compare similar funds, and explore three-month volatility forecasts for eligible open-ended income funds. The [user experience report](MYMONEYIN_USER_EXPERIENCE_REPORT.md) documents the redesigned journey and verification.

The [final refinement report](MYMONEYIN_FINAL_REFINEMENT_REPORT.md) covers the interactive home-page clustering, Discover Funds dashboard and dedicated forecasting workflow.

The [MLOps readiness report](MYMONEYIN_MLOPS_READINESS_REPORT.md) documents local MLflow, the code-only container, CI, and the inactive Azure release templates.

## Run locally

Use Python 3.12 and Node.js 22.12 or later. From the repository root in PowerShell:

```powershell
python -m venv .venv
.venv/Scripts/python -m pip install -r backend/requirements-dev.txt
.venv/Scripts/python -m ml_research.activate
.venv/Scripts/python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

Activation requires the authorized local data and archived behaviour/volatility research bundle. It verifies the research artifacts and writes application artifacts under `artifacts/behaviour_volatility/application/`. Skip activation when the validated application bundle is already provisioned. For Linux and macOS, use `.venv/bin/python`.

In a second terminal:

```powershell
cd frontend
npm ci
npm run dev
```

The UI opens at [127.0.0.1:5173](http://127.0.0.1:5173). FastAPI exposes [Swagger](http://127.0.0.1:8000/docs) and [ReDoc](http://127.0.0.1:8000/redoc). See the [backend API](backend/README.md), [frontend guide](frontend/README.md) and [application report](MYMONEYIN_FINAL_APPLICATION_REPORT.md).

## Repository

| Path | Contents |
| --- | --- |
| `backend/app/` | Data, clustering, forecast and explanation services and APIs |
| `frontend/src/` | React pages, charts and generated API types |
| `ml_research/` | Reproducible research and activation source |
| `data/processed/` | Authorized historical fund and market observations |
| `data/documentation/` | Provenance, data cards and dictionaries |
| `artifacts/behaviour_volatility/` | Research and application manifests and local model bundles |
| `notebooks/` | Historical research notebook |
| `backend/tests/`, `frontend/e2e/` | API integration and browser tests |

Historical performance relies on published NAV changes and may omit distributions. Forecasts are experimental estimates of variability and use an approximated publication lag. The provider redistribution position remains unresolved. Keep restricted files local or in authorized storage.
