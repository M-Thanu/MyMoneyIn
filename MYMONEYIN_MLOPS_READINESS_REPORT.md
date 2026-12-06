# MyMoneyIn MLOps readiness report

> **Deployment status update (6 December 2026):** the Azure plans below were superseded. Production runs in `env-mymoneyin-prod` / `mymoneyin-ml-api`; the `env-mymoneyin` staging environment was deleted. See the [Azure deployment report](MYMONEYIN_AZURE_DEPLOYMENT_REPORT.md).

Status as of 6 December 2026. The production work was merged into `main` through pull request #1 (merge commit `ba9160a`, CI passing). GHCR publication is prepared on `main` as uncommitted local changes (section 18). No container image has been published, nothing has been deployed, and no Azure resources exist.

## 1. Current repository status

| Item | State |
| --- | --- |
| Branch | `main` at `ba9160a`, identical to `origin/main` (merge of `feature/fund-behaviour-volatility` at `f9a9f07`) |
| Repository visibility | **Public** on GitHub. Anything committed is world-readable. |
| Working tree | GHCR preparation changes listed in section 18, uncommitted |
| Unrelated file | `tAPI backend and deployment configuration` (untracked file list from an earlier mistyped command). Left untouched. |
| Local-only ref | `refs/codex/turn-diffs/checkpoints/...` from the previous agent. Not on the remote. Left untouched. |
| Local Docker image | `mymoneyin-local:serving` (code-only production image) |

## 2. Previously completed work (Codex) and how it checked out

| Reported item | Finding |
| --- | --- |
| Serving gate (`SERVING_AUTHORIZED`, production default off), `/live` and `/ready` | Confirmed working in a real container |
| 77 artifact checksums, 3 dataset hashes, SHAP reconstruction, quartile/decile tables | Confirmed (`ml_research.provenance`) |
| Release manifest generator and MLflow importer | Present, but the importer had never run successfully (see below) |
| "Code-only" Docker build context | **Not true.** `!ml_research/` in `.dockerignore` re-included the whole folder, so the image contained `ml_research/archive/legacy_nav_downside/` (a notebook, `models.joblib`, `mymoneyin_artifacts.zip`) and the tests. The image was never published, so nothing was exposed. Fixed. |
| MLflow installation | Incomplete: pip resolved SQLAlchemy 2.1, which removed a class MLflow 3.5.1 imports. Fixed. |
| Static Web Apps routing, gateway error message, CI and Azure templates | Present; extended as described below |

## 3. Newly completed work

- **MLflow:** fixed the dependency break, rewrote the importer so headline metrics are correct, added a verifier, imported and verified 4 runs.
- **Docker:** rebuilt the image as genuinely code-only and CPU-only (760 MB to 160 MB compressed), pinned the base image by digest, and ran it with real inference under 0.5 vCPU / 1 GiB and 0.25 vCPU / 0.5 GiB limits.
- **Frontend cold starts:** errors fall into three classes:
  - **Gateway errors while the backend starts** (502, 504, or a 503 without the API's JSON body): retried after waits of 2, 4, 8, 15, 15, 15 and 15 s. That is at most 8 requests per call and about 74 s of waiting, inside the 60–90 s window measured for a scale-from-zero start. While these retries run, the page shows: "The MyMoneyIn ML service is starting after a period of inactivity. This can take up to a minute, and the page will update automatically."
  - **Intentionally disabled serving**: the API returns 503 with `code: "serving_disabled"`. This is never retried and shows "MyMoneyIn data is not available on this deployment yet."
  - **Permanent API errors** (for example unknown fund or invalid date): never retried and shown with the API's message.
  - **Network failures:** queries retry once, as before.
- **CI:** image-contents checks that catch the earlier leak, concurrency cancellation and timeouts.
- **Azure:** proposed names, measured sizing, registry and logging cost guidance in the Bicep template and README.
- **Governance:** full Git-history scan for data files and credentials.

## 4. Files created and modified

Created in this session:

- `backend/requirements-serving.txt`: pinned serving subset (no XGBoost, CatBoost or CUDA libraries).

Modified in this session (on top of the previous agent's uncommitted work):

| File | Change |
| --- | --- |
| `.dockerignore` | Real allow-list: only `backend/app/` code, `ml_research/*.py`, `ml_research/config.json` and the serving requirements |
| `backend/Dockerfile` | Base image pinned by digest; installs the serving requirements; copies only top-level `ml_research` code |
| `ml_research/regression.py` | XGBoost and CatBoost imported inside `fit()` only. No change to model parameters or fitted artifacts; the served LightGBM release no longer needs these libraries to unpickle. |
| `ml_research/provenance.py` | Importer rewritten (`run_specs`), `verify_mlflow` and `--verify-mlflow` added |
| `ml_research/requirements-mlflow.txt` | Added `sqlalchemy==2.0.59` |
| `backend/tests/test_production_gate.py` | Three tests: serving pins match, served model code imports without research libraries, MLflow headline metrics come from the overall rows |
| `frontend/src/services/api.ts`, `frontend/src/main.tsx` | `BackendStartingError`, `ServingDisabledError`, `ApiError`; bounded `retryPolicy` and `retryDelay` |
| `frontend/src/hooks/startup.ts`, `frontend/src/components/common/StartingNotice.tsx`, `frontend/src/components/layout/Layout.tsx` | "ML service is starting" status notice, using the existing `notice` style, shown only during cold-start retries |
| `backend/app/dependencies.py`, `backend/app/main.py` | Disabled serving returns 503 with `code: "serving_disabled"` |
| `frontend/src/tests/api.test.ts`, `frontend/src/tests/startup.test.tsx` | Error classification, the 60–90 s retry bound, and a QueryClient cold-start simulation (notice appears then clears, gives up after 8 requests, no retry when disabled) |
| `.github/workflows/backend-ci.yml` | Image-contents check, concurrency, timeouts, bundle API-origin check |
| `deploy/azure/main.bicep`, `deploy/azure/README.md` | Defaults for proposed names, CPU parameter with paired memory, port parameter, Static Web Apps region, optional registry credentials, outputs, cost guidance |
| `backend/README.md`, this report | Documentation |

Previous agent's uncommitted files (kept): `.gitignore`, `README.md`, `backend/.env.example`, `backend/app/config.py`, `backend/app/main.py`, `frontend/README.md`, `frontend/public/staticwebapp.config.json`, `deploy/azure/release.yml`.

## 5. MLflow configuration

- MLflow 3.5.1 in a separate virtual environment (`.mlops/venv`), because its dependencies differ from the serving stack.
- Local SQLite store `.mlops/mlflow.db` and file artifacts in `.mlops/mlflow-artifacts/`. Both are ignored by Git (`/.mlops/`). The importer refuses any tracking URI other than `sqlite:///`, so restricted outputs cannot be sent to a remote server by accident.
- One experiment, `MyMoneyIn verified historical research`, with one run per independent component: `gmm`, `lightgbm`, `ewma`, `archived_ensemble`.
- Every run is tagged `origin=imported_historical`, with the release fingerprint, dataset version, the three dataset SHA-256 values and the model version. Each run carries the note "No model was fitted or retrained during import."
- **Fix to metric logging.** The earlier importer logged every evaluation row as successive steps of the same metric, so MLflow's run table showed the *last* origin (for example LightGBM RMSE 0.306 for June 2026) instead of the overall result (0.764). Headline values are now `overall_*` (and `fit_*` for GMM). Per-origin values are logged as a `by_origin/*` series timestamped at each origin date.
- Each run logs its parameters, the full release manifest, a feature schema (GMM and LightGBM), its evaluation rows and its source artifacts. For the archived ensemble, that includes the training-feature percentile, conditional-SHAP quartile and decile tables.
- Re-import is idempotent: it matches the release fingerprint, run type and importer schema.

## 6. Actual experiment tracking results

Values are read back from MLflow. The LightGBM, EWMA and ensemble values are identical to `artifacts/behaviour_volatility/regression/metrics.csv` (checked to 1e-12). Volatility units are percentage points (pp), non-annualised, over 96 held-out fund-origin observations.

| Run | Headline metrics |
| --- | --- |
| `lightgbm` (1.0.0-expanded-lightgbm) | Overall RMSE 0.7643, MAE 0.2696, R² 0.3477; validation RMSE 0.2070; maximum SHAP reconstruction error 2.2 × 10⁻¹⁶ pp |
| `ewma` reference | Overall RMSE 0.7104, MAE 0.2708, R² 0.4365 |
| `archived_ensemble` (1.0.0) | Overall RMSE 0.7635, MAE 0.3098, R² 0.3490; 44 feature-percentile rows, 35 quartile rows, 71 decile rows |
| `gmm` (1.0.0) | Fit snapshot 31 October 2025: silhouette 0.786, BIC −83.59, Davies–Bouldin 0.445, 75 funds |

EWMA has a lower historical RMSE than the LightGBM model. The application presents EWMA as a statistical reference, and this result should be kept visible rather than implying that the ML forecast is more accurate.

`--verify-mlflow` checks the following against the verified release: exactly one labelled run per component, every parameter and headline metric, every per-origin series value, the logged manifest, and the SHA-256 of all 20 logged artifacts.

## 7. Model versioning implementation

`python -m ml_research.provenance` regenerates `.mlops/release-manifest.json` after checking all 77 artifact checksums, the three dataset hashes, the link between the research and application manifests, the saved SHAP reconstruction and the quantile tables. It contains the following:

| Required field | Source in the manifest |
| --- | --- |
| Model name and version | `gmm.name`/`version` (Fund Behaviour Profiling 1.0.0); `lightgbm.name`/`version` (Expanded-feature LightGBM 1.0.0-expanded-lightgbm) |
| Dataset version and hashes | `dataset_version` (SHA-256 of the input hashes, `1cd53f5f…`); `dataset_input_sha256` (3 files) |
| Artifact checksums | `artifact_sha256` (77); `release_version` = SHA-256 of the application manifest |
| Features | GMM: `mean_6m`, `volatility_6m`, `drawdown_6m`; LightGBM: 45 features |
| Target | GMM: none (unsupervised); LightGBM: sample standard deviation of monthly NAV returns over three months, after a one-month buffer |
| Training and evaluation periods | GMM: fitted 31 October 2025, evaluated at 4 later snapshots through 31 October 2026. LightGBM: training observations from 30 April 2024 to 30 April 2026, evaluated at 5 origins from December 2025 to June 2026. |
| Metrics, dependencies, limitations | `snapshot_metrics`, `evaluation`, `validation`; `library_versions`; `limitations` (4) |

**Independence.** The LightGBM features contain no cluster, profile or membership inputs, and the volatility service does not reference the profile service. **SHAP.** In the running container, the expected value plus contributions equals the served forecast to within 2.8 × 10⁻¹⁷ pp. Model parameters and artifacts are unchanged: all checksums still verify.

## 8. CI/CD workflow configuration

`.github/workflows/backend-ci.yml` (Application CI) runs on push, pull request and manual dispatch, and can be called by the publish workflow (`workflow_call`), on GitHub-hosted Ubuntu runners. Superseded runs are cancelled. It has three jobs:

- **backend:** pip install and `pip check`, Ruff, compile check, unit and production-gate tests. Authorized artifact, dataset-hash, SHAP and full inference tests run only when the restricted inputs are present. A public checkout never has them, so the workflow prints a notice and uploads nothing.
- **frontend:** `npm ci`, ESLint, `tsc`, Vitest, production build with a placeholder HTTPS API, a Static Web Apps configuration check and a check that the bundle uses the configured API origin.
- **docker:** builds the image and runs `scripts/verify_image.sh`, the same verifier the publish workflow uses (section 18).

Playwright browser tests need the authorized API and data, so they run locally only. There is no automatic deployment and no retraining. The manual Azure release workflow remains in `deploy/azure/release.yml`, outside `.github/workflows/`. It runs only on `main` and needs a typed `APPROVED`. It uses the protected `azure-production` environment and OIDC login, and deploys only a `ghcr.io/m-thanu/mymoneyin-api@sha256:` digest that was already published. It no longer builds or pushes images.

## 9. Docker build results

| | Before (previous context) | After |
| --- | --- | --- |
| Compressed image size | 760 MB | **160 MB** |
| Contents beyond app code | Legacy archive (notebook, `models.joblib`, artifact zip), tests | None |
| Research-only packages | CatBoost 269 MB, XGBoost 209 MB, CUDA `nvidia` libraries 417 MB (uncompressed) | None |
| Base image | `python:3.12-slim` (floating tag) | Pinned by digest (Python 3.12.16) |

The image runs as non-root UID 10001, uses a configurable `PORT`, exposes `/live`, `/ready` and `/health`, and reads CORS origins from configuration. It contains no credentials (the only key-like variable is the Python image's public `GPG_KEY`), and access logs are off. Restricted data reaches it only as read-only mounts at `/inputs/data` and `/inputs/artifacts`.

On this Windows machine, `.pytest_cache` and `.ruff_cache` are owned by the previous agent's `CodexSandboxOffline` account and cannot be read by the current account. That makes `docker build .` fail while the build context is being collected. The local build was therefore fed an explicit tar of the code files (command in section 16). CI is unaffected. To use the normal command locally, delete those two cache folders from an administrator prompt (they are disposable caches).

## 10. Container startup and memory measurements

Authorized inputs were bind-mounted read-only, with Docker `--cpus` and `--memory` limits on the 16-CPU host.

| Limit | Ready after container start | Peak memory (cgroup) | 118 uncached SHAP explanations, 16 concurrent | Result |
| --- | --- | --- | --- | --- |
| 0.5 vCPU / 1 GiB | **19.7 s** (8.7 s imports, 11 s loading and checksum verification) | **215 MiB** | p50 2.9 s, p95 3.5 s, all 200 | Sufficient |
| 0.25 vCPU / 0.5 GiB | 57.6 s | 214 MiB | p50 7.4 s, p95 11.3 s, all 200 | Works, but slow |

After startup the process used about 139 MiB. Single requests took 0.05–0.06 s for a forecast or uncached explanation and 0.007 s for the cluster snapshot. There were no OOM kills or restarts.

**Recommendation:** 0.5 vCPU / 1 GiB, as proposed. Memory leaves more than 4× headroom. CPU is the constraint under bursts: the cgroup recorded 423 throttling periods during the 16-way test. Azure scale-from-zero adds image pull and Azure Files mount time on top of the 20 s, which is well within the 120 s startup probe. 0.25 vCPU / 0.5 GiB is the smallest configuration verified to work correctly. Consider it only if the free grant becomes the constraint and a cold start of about one minute is acceptable.

## 11. Test results

| Check | Result |
| --- | --- |
| Backend and research tests (pytest) | **32 passed** (29 existing + 3 new) |
| Ruff, compile check, `pip check` (app and MLflow environments) | Passed |
| Artifact (77), dataset hash (3), SHAP reconstruction, quartile/decile/percentile verification | Passed |
| MLflow import, idempotent re-import, `--verify-mlflow` (4 runs, 20 artifacts), UI and REST | Passed |
| Frontend ESLint, TypeScript, Vitest | Passed, **17 tests** (12 existing + 5 new). Twice locally, a run started immediately after files were rewritten failed all suites with "Vitest failed to find the current suite". It did not recur in any later run, including three runs with a fresh Vite cache. |
| Production frontend build | Passed. The Static Web Apps configuration is copied; no localhost API URL (the only `localhost` strings are React Router's internal URL base). |
| Docker build | Passed |
| Container, gate closed | `/live` 200; `/ready` and `/health` 503; `/api/v1/*` 503 with `code: "serving_disabled"`; unlisted CORS origin gets no CORS header |
| Container, authorized | `/ready` 200; GMM (84 funds, memberships sum to 1); LightGBM forecast 0.0663 pp; EWMA reference returned; SHAP reconstruction 2.8 × 10⁻¹⁷ pp; 404/422 errors with clear messages; invalid JSON rejected |
| Playwright browser journeys against the production container | **4 passed** |
| Workflow YAML parsing | Passed |
| Bicep compile and what-if | **Not run.** Azure CLI and Bicep are not installed, and what-if needs a subscription. |

Quartile, decile and percentile analysis is research output (the notebook and the saved CSVs). The API does not serve it, so it is verified by `provenance` rather than through the container.

### GitHub Actions results

Commit `ee93ec1` was pushed to [`feature/fund-behaviour-volatility`](https://github.com/M-Thanu/MyMoneyIn/tree/feature/fund-behaviour-volatility). It triggered [Application CI run 47642527452](https://github.com/M-Thanu/MyMoneyIn/actions/runs/47642527452), which completed with **success** on GitHub-hosted Ubuntu.

| Job | Steps that ran and passed |
| --- | --- |
| backend | pip install, `pip check`, Ruff, compile check, unit and production-gate tests |
| frontend | `npm ci`, ESLint, TypeScript, Vitest, production build, Static Web Apps config present, bundle uses the configured API origin |
| docker | Image build from the normal build context, code-only and CPU-only image checks, startup with serving disabled (`/live` 200, `/ready` 503, `/api/v1/funds` 503 with `serving_disabled`) |

**Skipped in CI, not passed.** The step "Verify authorized artifacts, datasets, SHAP and real inference when available" reports success because it exits early with a notice: the restricted inputs are not in the repository. Artifact checksums, dataset hashes, SHAP reconstruction, quartile/decile checks, the full backend and research tests, and Playwright browser tests are verified **locally only**, using the commands in section 16. No restricted data was uploaded to make CI pass.

GitHub warns that `actions/checkout@v4` and `actions/setup-python@v5` target the deprecated Node.js 20 runtime and are forced onto Node.js 24. This does not affect the results. Update the action versions in a later change.

## 12. GitHub readiness

The production changes are merged into `main` (pull request #1, `ba9160a`). The CI workflow needs no secrets; publishing uses only the built-in `GITHUB_TOKEN`. Still to decide:

- The stray `tAPI backend and deployment configuration` file was left out of the commit and remains local.
- `render.yaml` still points at the Dockerfile. With the code-only image, a Render service would need authorized mounts and `SERVING_AUTHORIZED=true`, so it stays in a 503 state. Keep it or remove it deliberately.

## 13. Azure readiness

The templates are ready for review but not validated against Azure.

- `deploy/azure/main.bicep` defaults to `mymoneyin-api` and `mymoneyin-web`, with 0 to 1 replicas, 0.5 vCPU / 1 GiB (memory derived from CPU), target port 8000 and HTTPS only.
- Static Web Apps Free is set to `eastasia`.
- Probes: startup and liveness use `/live`, readiness uses `/ready`. `LOG_LEVEL=WARNING`.
- Registry credentials are optional, so a public code-only GHCR package needs no token and avoids the private-package transfer quota on Azure pulls.
- Defaults are **serving disabled and internal ingress**: external ingress needs both `externalIngress` and `servingAuthorized`.
- `deploy/azure/README.md` has the proposed `rg-mymoneyin` and `env-mymoneyin` commands, with logs destination `none` for minimal logging (built-in Azure Monitor metrics still available), and the cost guardrails.
- No VMs, Azure ML, GPUs, ACR, Log Analytics or paid plans are involved.

## 14. Data governance restrictions

- **Git history scan.** All refs and all revisions were checked. No CSV datasets, notebooks, model binaries, archives or database files were ever committed. The only tracked data-like file is `artifacts/metrics.csv` (legacy aggregate metrics). The two `.env.example` files contain only placeholders. No AWS keys, GitHub tokens, private keys, Azure storage keys, SAS signatures, client secrets or password literals were found. This is a pattern scan and cannot certify the absence of every possible secret.
- **Local restricted material.** It stays local and is Git-ignored: `data/**/*.csv`, `artifacts/behaviour_volatility/`, the notebooks, the zip archives, `ml_research/archive/` and `.mlops/`. The MLflow store contains copies of model artifacts and source-derived outputs, so keep it on this machine only.
- **Production image.** Now verifiably free of data. The serving gate is unchanged (`SERVING_AUTHORIZED` off by default in production).
- **Redistribution permission** for UTASL and CBSL-derived data remains **unresolved**. Until it is resolved, nothing should be uploaded to GHCR (beyond code), Azure Files, MLflow servers or a public API. CORS is not access control.

## 15. Remaining blockers

1. **Data redistribution and serving permission (UTASL, CBSL).** This blocks any public deployment that returns data or forecasts.
2. **Azure validation.** Install Azure CLI with Bicep, then run `az bicep build` and a what-if on an approved subscription. Measure scale-from-zero including image pull and file mount.
3. **Access model.** Decide whether the public Static Web App can call a public API at all. An internal-only API is unreachable from ordinary browsers.
4. **First GHCR publication.** The workflow is prepared but not committed or run. After it runs, choose the package visibility (section 18).
5. **Local permissions.** Optional: clear `.pytest_cache` and `.ruff_cache`, owned by `CodexSandboxOffline`, so plain `docker build .` and the pytest cache work without workarounds.

## 16. Exact local startup commands

From the repository root, in Command Prompt.

Backend and frontend (development):

```cmd
.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

```cmd
cd frontend
set "VITE_API_URL=http://127.0.0.1:8000"
npm.cmd run dev
```

Verification and MLflow:

```cmd
.venv\Scripts\python.exe -m ml_research.provenance
.mlops\venv\Scripts\python.exe -m pip install -r ml_research\requirements-mlflow.txt
.mlops\venv\Scripts\python.exe -m ml_research.provenance --import-mlflow
.mlops\venv\Scripts\python.exe -m ml_research.provenance --verify-mlflow
.mlops\venv\Scripts\mlflow.exe server --backend-store-uri sqlite:///.mlops/mlflow.db --host 127.0.0.1 --port 5000
```

Then open http://127.0.0.1:5000.

Production container (Git Bash, from the repository root; use the tar context while the cache-folder permission issue remains):

```bash
tar --exclude=__pycache__ -cf - .dockerignore backend/Dockerfile backend/requirements-serving.txt backend/app ml_research/*.py ml_research/config.json \
  | docker build -f backend/Dockerfile -t mymoneyin-local:serving -
MSYS_NO_PATHCONV=1 docker run -d --name mymoneyin-local --cpus=0.5 --memory=1g -p 127.0.0.1:8019:8000 \
  -e SERVING_AUTHORIZED=true -e ALLOWED_ORIGINS=http://127.0.0.1:5173 \
  --mount "type=bind,source=$(pwd -W)/data,target=/inputs/data,readonly" \
  --mount "type=bind,source=$(pwd -W)/artifacts,target=/inputs/artifacts,readonly" mymoneyin-local:serving
curl --fail --retry 60 --retry-all-errors --retry-delay 1 http://127.0.0.1:8019/ready
.venv/Scripts/python.exe scripts/smoke_test.py --base-url http://127.0.0.1:8019
docker rm -f mymoneyin-local
```

Browser tests against that container (start it with `ALLOWED_ORIGINS=http://127.0.0.1:5199`):

```bash
cd frontend && PLAYWRIGHT_PORT=5199 VITE_API_URL=http://127.0.0.1:8019 npx playwright test
```

## 17. Recommended next deployment step

Review and commit the GHCR preparation (section 18) on `main`, then let CI run. Publishing the first image is a separate, explicit decision: run the publish workflow and record the digest. In parallel:

- Obtain a written answer on UTASL/CBSL redistribution and the permitted audience.
- Install Azure CLI to compile the Bicep template offline.

Only after both, create `rg-mymoneyin` and `env-mymoneyin` with logs destination `none` and a budget alert, and run the manual release workflow from `main`.

## 18. GitHub Container Registry preparation

Nothing has been published. The workflow below exists only as an uncommitted local file.

### Image and workflow

- **Image:** `ghcr.io/m-thanu/mymoneyin-api`. It is built from the verified `backend/Dockerfile` (160 MB compressed, CPU-only, code-only). New labels link it to `https://github.com/M-Thanu/MyMoneyIn` and record the source commit and version.
- **Workflow:** `.github/workflows/publish-ghcr.yml`, triggered manually (`workflow_dispatch`) and never by a push. Its jobs run in this order:
  1. **guard:** refuses any ref other than `main`, a confirmation other than `PUBLISH`, or a version that is not `X.Y.Z`. Inputs are passed through environment variables, not interpolated into the script.
  2. **ci:** runs the full Application CI again through `workflow_call` (backend, frontend, Docker build and image verification). If any of these fail, nothing is published.
  3. **publish:**
     - Checks out with `persist-credentials: false`.
     - If a version is given, checks that the Git tag `vX.Y.Z` (when it exists) points at this commit.
     - Builds the image and runs `scripts/verify_image.sh` on **that exact image**.
     - Logs in with `GITHUB_TOKEN` and refuses to overwrite any existing tag.
     - Pushes the image, then writes the digest to the job summary.
- **Permissions:**

  | Scope | Permissions |
  | --- | --- |
  | Workflow default | `{}` |
  | `ci` job | `contents: read` |
  | `publish` job | `contents: read` and `packages: write` |

  No personal access token, secret or third-party action is used. The checkout action is pinned to a full commit SHA.

### Versioning

| Reference | Example | Use |
| --- | --- | --- |
| Commit tag | `ghcr.io/m-thanu/mymoneyin-api:sha-<40-character commit>` | Every publish. Traceable to source. |
| Release tag | `ghcr.io/m-thanu/mymoneyin-api:v1.0.0` | Only when `release_version` is given. Pairs with a Git tag `v1.0.0`. |
| Digest | `ghcr.io/m-thanu/mymoneyin-api@sha256:<64 hex>` | **The only form used for deployment and rollback.** Immutable. |

Tags are never overwritten, and there is no `latest` tag. To roll back, redeploy the previous digest together with the authorized input version it was verified against. `deploy/azure/release.yml` accepts only a digest that matches this pattern.

### Security verification (`scripts/verify_image.sh`)

The verifier is shared by CI and publication. It checks:

- The image runs as UID 10001 (user `mymoneyin`), not root.
- There is no `/inputs`, data, artifacts, `ml_research/archive`, tests, `.mlops` or `mlruns` path, and the application directory holds only `.py` files, `config.json` and the serving requirements.
- A root-level scan of the whole filesystem finds:
  - no notebooks, `joblib`/pickle files, databases (including MLflow), `.env` files, keys or certificates outside the Python installation;
  - no MyMoneyIn dataset, model, archive or notebook names anywhere, including inside libraries.
- No XGBoost, CatBoost, NVIDIA or MLflow packages are installed.
- There are no credential-like environment variables (only the Python base image's public `GPG_KEY`) and no credential-like values in the image history. `APP_ENV=production` is set, and `SERVING_AUTHORIZED` is not baked in.
- Started with defaults: `/live` returns 200, `/ready` returns 503, and `/api/v1/funds` returns 503 with `code: "serving_disabled"`.

**Local results (6 December 2026).**

- **The real image passed.** The first version of the scan wrongly flagged 14 files that ship inside Python libraries (joblib test pickles, lib2to3 grammar files); those generic patterns now skip the Python installation. A candidate image built from `main` with the publish workflow's labels also passed (160,112,625 bytes).
- **Six deliberately broken images were each rejected:**
  - a notebook in the application directory
  - a fund dataset file in `/tmp`
  - a model file hidden in `site-packages`
  - a `GITHUB_TOKEN` environment variable
  - `SERVING_AUTHORIZED=true` set in the image
  - running as root
- **Guard dry run:**
  - Allowed: `main` with `PUBLISH`, with or without a version.
  - Rejected: a feature branch, a lowercase confirmation, a `v1.0` version and an injection attempt.
- **Workflow checks:** all three workflow files parse. All 26 embedded shell scripts pass `bash -n`, and the job order and permissions were checked. `actionlint` was not run (see blockers).

### Node.js 20 deprecation

The CI run on `ee93ec1` warned that `actions/checkout@v4`, `actions/setup-node@v4` and `actions/setup-python@v5` target Node.js 20.

- **Versions now used:** CI uses `actions/checkout@v7`, `actions/setup-python@v7` and `actions/setup-node@v7`. The deploy template pins `azure/login` v3.1.0 and the same checkout and setup-node releases by SHA.
- **Runtime:** every one of these declares `node24` in its `action.yml`.
- **Breaking changes reviewed:**
  - These releases need runner v2.327.1 or newer, which GitHub-hosted runners meet.
  - `setup-node` v5+ caches package-manager files automatically. CI already sets `cache: npm`, and the release template disables caching.
- `Azure/static-web-apps-deploy@v1` is a Docker action and has no Node.js runtime.

### Visibility, storage and authentication

These facts are from GitHub's documentation, checked 6 December 2026.

| Topic | Facts |
| --- | --- |
| Default visibility | A newly published package is **private**. Visibility is not inherited from the repository, but access permissions are once the package is linked (the source label links it). Making a package public **cannot be undone**. |
| Public package | Free storage and transfer. Anonymous pulls are allowed, so Azure needs no registry credential (leave `registryUsername` empty in `main.bicep`). Suitable because the image contains only code from this public repository. |
| Private package | Container registry storage and bandwidth are currently free, with at least one month's notice before any change. Under the general Packages allowance, GitHub Free includes 500 MB of storage and 1 GB of transfer per month. Azure then needs a read-only token passed as `registryReadToken`. |
| Publishing | The built-in `GITHUB_TOKEN` with `packages: write`. If a package with this name already exists but is not linked to the repository, grant the repository write access under the package's "Manage Actions access". |
| Actions transfer | Free when authenticated with `GITHUB_TOKEN`. |

### Expected cost

| Item | Cost |
| --- | --- |
| Workflow runners | Standard GitHub-hosted `ubuntu-latest`, free for this public repository. Each publish re-runs CI (three jobs) plus one build-and-push job of a few minutes. |
| GHCR storage | About 160 MB compressed per published version. Free while GHCR remains free, and always free if public. |
| Other services | None: no paid runners, registry or scanners. |

Delete superseded versions periodically if the package stays private.

### Files changed in this stage (uncommitted)

| File | Change |
| --- | --- |
| `.github/workflows/publish-ghcr.yml` | New manual publish workflow |
| `scripts/verify_image.sh` | New shared image verifier |
| `.github/workflows/backend-ci.yml` | `workflow_call` trigger; Node.js 24 action versions; Docker job uses the verifier |
| `backend/Dockerfile` | OCI labels (source repository, title, description) |
| `deploy/azure/release.yml` | Deploys a published digest only; no build or push; minimal permissions; actions pinned to Node.js 24 releases |
| `deploy/azure/README.md` | Image name `mymoneyin-api`, deployment by digest, verified registry billing facts |
| `MYMONEYIN_MLOPS_READINESS_REPORT.md` | This section and the status updates |

### Triggering publication (after review and commit)

1. Commit and push these changes to `main` and confirm that Application CI passes.
2. Optional, for a release: create and push the Git tag on that commit:

   ```bash
   git tag -a v1.0.0 -m "MyMoneyIn API 1.0.0"
   git push origin v1.0.0
   ```

3. On GitHub, open **Actions**, then **Publish API image to GHCR**, then **Run workflow**. Choose branch `main`, optionally set `release_version` (for example `1.0.0`), type `PUBLISH`, and run.
4. When the run finishes, copy the `ghcr.io/m-thanu/mymoneyin-api@sha256:...` reference from the job summary. This is the value to deploy and keep for rollback.
5. Under the package's settings on GitHub, decide on visibility. Keep it private, or make it public (irreversible) to allow credential-free pulls from Azure.

### Remaining blockers for this stage

- `actionlint` was blocked by the session's permission policy because it pulls a third-party image. To lint locally, run `docker run --rm -v "%CD%:/repo" -w /repo rhysd/actionlint:latest` yourself, or rely on GitHub's own validation when the workflow is pushed.
- The publish workflow cannot be exercised end to end without publishing. Its first real run is the first publication.
- Data redistribution permission, Azure validation and the access model are unchanged (section 15).

