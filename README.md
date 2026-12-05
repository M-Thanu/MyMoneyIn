# MyMoneyIn

**Beyond Historical Returns.** CM3720 Machine Learning project.

MyMoneyIn explores whether historical Sri Lankan unit trust observations and macroeconomic indicators can forecast later changes in net asset value (NAV) per unit and identify downside events. It serves the supplied research models through a read-only financial data API and exposes the methodology, held-out metrics, and local SHAP explanations.

## Repository

| Path | Contents |
| --- | --- |
| `backend/app/` | FastAPI routes, typed response schemas, data validation and inference services |
| `backend/tests/` | API and ML integration tests with the supplied artifact |
| `data/processed/` | Fund panel, macroeconomic observations and market benchmarks |
| `data/documentation/` | Data card, dictionaries and original report manifest |
| `data/research/` | Extracted preparation files and historical training table |
| `artifacts/` | Original model export and SHA-256 manifest |
| `notebooks/` | Copy of the research notebook |
| `scripts/` | Workspace preparation, artifact verification and HTTP smoke test |
| `.github/workflows/backend-ci.yml` | Python 3.12 CI |
| `frontend/` | React application, browser tests and Vercel configuration |

## Run locally

From the repository root in PowerShell with Python 3.12:

```powershell
python scripts/prepare_workspace.py
python -m venv .venv
.venv/Scripts/python -m pip install -r backend/requirements-dev.txt
.venv/Scripts/python scripts/verify_artifacts.py --check-archive
.venv/Scripts/python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

The preparation script copies named members from the two supplied archives and checks any existing copies byte-for-byte. On macOS or Linux, use `.venv/bin/python`.

Open [Swagger](http://127.0.0.1:8000/docs) or [ReDoc](http://127.0.0.1:8000/redoc). See the [frontend guide](frontend/README.md) to start the React application. In a separate terminal, run:

```powershell
.venv/Scripts/python scripts/smoke_test.py
.venv/Scripts/python -m pytest -q
.venv/Scripts/ruff check backend scripts
```

## Architecture and research

FastAPI loads validated Pandas CSV tables and Joblib pipelines during startup. Synchronous route functions run inference off the event loop. Pydantic documents and validates requests and responses. NumPy blends the fitted model outputs, while bounded in-process caches reuse predictions and explanations. SHAP uses a deterministic sample of up to 30 earlier observations from the purged training partition, preserving original values through the fitted preprocessors.

The regression blend assigns CatBoost depth 5 a weight of 1.0 and LightGBM 0.0. The classifier blends LightGBM and CatBoost depth 3 at 0.8 and 0.2. It uses a 0.05 cutoff on the class-1 model score. The downside event is a NAV change of ?2% or less during the forecast period. The model uses observations from month t and predicts the change between the month-ends of t+1 and t+2.

The held-out observation months run from May through August 2026. The regression ensemble has lower MAE than the naive baseline, alongside higher RMSE and negative R?. The classifier improves F1 over its individual components and the baselines. LightGBM alone has higher ROC-AUC and average precision, and CatBoost alone has a slightly lower Brier score. The API reads the exact results from the exported CSV.

The dataset joins custom extracts from Sri Lankan secondary publications. See the [data card](data/documentation/DATA_CARD.md) for provenance, coverage and known data gaps. The service displays historical data for experimental research. Reporting lags and revisions are unverified, NAV change excludes unverified dividend adjustments, and classifier calibration remains unverified. Future research can audit point-in-time provenance, validate adjusted return targets, and evaluate calibration on an independent period.

Technical references include [FastAPI](https://fastapi.tiangolo.com/), [scikit-learn](https://scikit-learn.org/), [CatBoost](https://arxiv.org/abs/1706.09516), [LightGBM](https://proceedings.neurips.cc/paper/2017/hash/6449f44a102fde848669bdd9eb6b76fa1-Abstract.html), and [SHAP](https://arxiv.org/abs/1705.07874).

## Deployment

Build and run the container from the repository root once the authorized inputs are available locally.

```sh
docker build -f backend/Dockerfile -t mymoneyin .
docker run --rm -p 8000:8000 mymoneyin
```

Render uses the Dockerfile, platform `PORT`, and `/health` readiness endpoint. Render's Docker build context must include the authorized model and CSVs. The local ignore rules exclude raw datasets and the binary model from routine Git staging. CI runs lint and compilation from source and runs real-artifact checks when the authorized inputs are present in a trusted checkout. See the [backend guide](backend/README.md) for configuration and API examples.

Dataset publication URL and deployed service URL are pending. Verify dataset redistribution permissions before publishing any data or making it available through a public service.
