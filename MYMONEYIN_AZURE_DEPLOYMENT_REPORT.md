# MyMoneyIn Azure deployment report

Status on 6 December 2026: **production ML serving is live on Azure** and verified against local reference outputs. Deployment is manual with Azure CLI and Bicep. Automated continuous deployment was deferred and is not in use.

| Component | Value |
| --- | --- |
| Web application | [https://nice-mud-0f8e5b800.8.azurestaticapps.net](https://nice-mud-0f8e5b800.8.azurestaticapps.net) (Static Web Apps Free, East Asia) |
| Production API | [https://mymoneyin-ml-api.purplewave-20ad45ea.eastasia.azurecontainerapps.io](https://mymoneyin-ml-api.purplewave-20ad45ea.eastasia.azurecontainerapps.io/ready) |
| Image | `ghcr.io/m-thanu/mymoneyin-api@sha256:8d01a6f067d8dde7501bf425988c5459d28da5924d012a45fed3842564ea0a30` (tag `v1.0.0`, source commit `8c8ac70`, [publish run](https://github.com/M-Thanu/MyMoneyIn/actions/runs/47646522505)) |
| Active revision | `mymoneyin-ml-api--txugqvu` |
| Frontend build | `index-DMu5NtG7.js`, built from `main` with only `VITE_API_URL` changed |

## Architecture

GitHub Actions runs CI and the manual GHCR publish workflow. The published image contains application code only. Datasets and trained models are mounted read-only at `/inputs` from a private Azure Files share, and the API verifies every file against the release manifests' SHA-256 values before it reports ready. React is served by Static Web Apps with SPA deep-link fallback. MLflow remains a local experiment store. GMM, LightGBM, EWMA and SHAP retain their research implementations; no model was retrained or modified.

## Resource inventory

All resources are in `rg-mymoneyin`. The subscription is Azure for Students with spending limit **On**. The region policy allows only uaenorth, malaysiawest, indonesiacentral, koreacentral and eastasia; everything runs in East Asia.

| Resource | Configuration |
| --- | --- |
| `env-mymoneyin-prod` | Container Apps environment, `environmentMode` **WorkloadProfiles**, Consumption profile only, no dedicated profiles, no VNet, no private endpoints, no log destination |
| `mymoneyin-ml-api` | Consumption, 0.5 vCPU / 1 GiB, **0–1 replicas** (HTTP scaler), external HTTPS ingress, `allowInsecure=false`, CORS limited to the Static Web Apps origin, startup and liveness probes on `/live`, readiness probe on `/ready`, `SERVING_AUTHORIZED=true`, read-only Azure Files volume at `/inputs` |
| `stmymoneyinrt` | StorageV2 Standard_LRS (pay-as-you-go), TLS 1.2 minimum, HTTPS only, anonymous blob access disabled |
| `mymoneyin-inputs` | Azure Files share, TransactionOptimized, 1 GiB quota, 84 files / 5.5 MB, registered in the environment as `mymoneyininputs` with access mode **ReadOnly** |
| `mymoneyin-web` | Static Web Apps **Free** |
| ~~`env-mymoneyin` + `mymoneyin-api`~~ | Original Express environment and code-only staging app. **Deleted on 6 December 2026** after production was verified and confirmed independent of them. |
| Budget `mymoneyin-monthly-5` | Subscription scope, USD 5 per month, actual-cost alerts at 50%, 80% and 100% to the subscription Owner |

Not used: virtual machines, GPUs, Azure ML compute, Azure Container Registry, paid databases, Log Analytics or Application Insights, paid MLflow hosting, dedicated workload profiles and private endpoints.

### Express environment issue

The first environment, `env-mymoneyin`, was created without an explicit mode and Azure created it as an **Express** environment (`environmentMode: Express`, visible with API version `2025-10-02-preview`). Express environments reject Azure Files storage (`ExpressEnvironmentResourceNotSupported`) and do not support init containers, so the authorized runtime mount could not be attached there. `deploy/azure/environment.bicep` now sets `environmentMode: 'WorkloadProfiles'` explicitly, and `env-mymoneyin-prod` was verified to be in WorkloadProfiles mode before the storage registration. Because Container App names are unique within the resource group, the production app was created as `mymoneyin-ml-api` with a new hostname, and the frontend was rebuilt to point to it.

### OIDC and automated CD

The earlier GitHub OIDC verification failed with AADSTS700213 (token subject did not match the federated credential). On 6 December 2026, after confirming that no app, environment or workflow used them, the user-assigned identity `id-mymoneyin-github`, its federated credential and its app-scoped Reader role assignment were deleted, and `.github/workflows/verify-azure-oidc.yml` was removed. No workflow now references the GitHub `azure-production` environment; the repository owner deletes it manually. `deploy/azure/release.yml` remains an inactive reference for a future automated release.

## Runtime bundle

The bundle is the smallest set the API loads. The research manifest hashes every listed file, including figures and archived comparison models, so `artifacts/behaviour_volatility/` is uploaded complete.

| Path | Files |
| --- | --- |
| `data/processed/` | `integrated_fund_panel.csv`, `macroeconomic_indicators.csv`, `market_benchmarks.csv` (hashes pinned in the research manifest) |
| `data/documentation/` | `source_manifest.csv` |
| `data/research/` | `training_table.csv` |
| `artifacts/behaviour_volatility/` | `manifest.json`, `data_quality.json`, `clustering/`, `regression/`, `explainability/`, `figures/`, and `application/` (six dated LightGBM models, SHAP backgrounds, metadata and its own manifest): 79 files |

Excluded: notebooks, intermediate research tables, the legacy `artifacts/models.joblib` path (no longer loaded by the API), MLflow stores, caches and archives. After upload, the share was downloaded again and all 84 SHA-256 values matched the local bundle.

The storage account key is used only through shell variables during upload and registration. Azure stores it as an environment secret; it is not in the repository, the image, logs or this report.

## Production verification

### Backend

| Check | Result |
| --- | --- |
| `/ready` | HTTP 200: `data_available`, `models_loaded`, `market_available` and `explanations_available` all true |
| Repository smoke test (`scripts/smoke_test.py`) | Passed: 84 funds profiled, GMM memberships sum to 1, forecast 0.0663032718007732 pp for `asiasecuritiesdynamicincomefund`, SHAP reconstruction error 8.3 × 10⁻¹⁷ pp |
| LightGBM forecasts, all 22 eligible income funds at their latest observation date | Matched the local reference produced by the same image digest and bundle under Docker at 0.5 vCPU / 1 GiB: 21 bit-identical, 1 differing by 2.8 × 10⁻¹⁷ pp. Forecast range 0.0159–0.9727 pp. |
| SHAP explanations, all 22 funds | Base value plus contributions reconstructs every cloud prediction; maximum error 1.1 × 10⁻¹⁶ pp |
| GMM clustering (`/api/v1/clusters`) | All cluster assignments identical to local; 8 membership probabilities differ in the last floating-point digit (maximum 1.1 × 10⁻¹⁶) |
| Overview, funds list, cluster metrics, volatility funds and metrics, market, models, dataset, fund profile | Byte-identical JSON to local |
| Fund detail, history, observation dates, categories, managers, cluster members, volatility history, peers, volatility compare, fund compare, market history | HTTP 200 |
| Invalid input | Unknown fund 404, unknown cluster 404, ineligible peer profile 404, out-of-range observation date 422, malformed body 422 |
| CORS | Static Web Apps origin allowed (preflight and GET). A different origin's preflight is rejected (400) and its GET carries no `Access-Control-Allow-Origin` |
| HTTPS | HTTP requests redirect to HTTPS (301) |

Quartile and decile SHAP analyses (`explainability/conditional_shap_4_bins.csv` and `conditional_shap_10_bins.csv`) are research outputs documented in the notebook; the API and frontend do not serve them. They are part of the mounted release and are hash-verified at every startup. EWMA reference forecasts are served through the volatility metrics and forecast responses, and the forecast page shows the EWMA comparison.

### Frontend (live site, Chrome via Playwright)

All 16 tests passed against the deployed site and API:

- The repository's four journey tests ran unchanged: the home clustering scatter plotted the API's eligible count, with peers and navigation; discovery filters and period; forecast generation with the SHAP waterfall reconciling to the live API within 10⁻⁶ and showing 0.0663 pp and the EWMA note; Market Insights context; historical comparison; the unsupported-fund message with a disabled forecast button; and mobile layout without horizontal overflow.
- Direct deep links to `/`, `/funds`, `/funds/<id>`, `/behaviour`, `/intelligence`, `/intelligence/<id>`, `/volatility`, `/compare`, `/market`, `/research`, `/methodology` and an unknown path all returned HTTP 200 over HTTPS and rendered their page (the unknown path shows "Page not found"). No console errors, failed requests or 5xx API responses; no disabled-data or missing-API messages; no investment-recommendation wording.

### Scale to zero and cold start

Measured on 6 December 2026 from the development machine over the internet, after Azure reported zero replicas:

| Measurement | Result |
| --- | --- |
| Scale to zero | Replica count reached 0 after the idle cooldown (observed three times) |
| Cold `/ready` (zero replicas to HTTP 200, including image pull, Azure Files mount and SHA-256 verification of all 84 files) | **35.6 s** |
| Cold start in a real browser (home page opened at zero replicas until all 84 clustered funds were plotted) | **34.2 s**; page shell 1.2 s; every API response 200; no console errors. Azure holds the first request until the replica is ready, and the frontend's retry window (about 75 s) covers this. |
| Warm API responses (`/ready`, overview, clusters, volatility funds, market, predict, explain) | **0.35–0.50 s** each, including network round trip |
| Warm forecast in the browser (navigate, predict and explain until the result renders) | 1.7 s |

For comparison, code-only staging (no data or model loading) woke in 11–12.5 s.

## Cost

| Item | Basis | Estimate |
| --- | --- | --- |
| Container Apps | Monthly free grant per subscription: 180,000 vCPU-seconds, 360,000 GiB-seconds, 2 million requests. At 0.5 vCPU / 1 GiB that is about 100 active replica-hours. Scale to zero means no charge while idle. | USD 0 at assignment-level use |
| Azure Files | East Asia retail prices (Azure Retail Prices API, 6 December 2026): USD 0.06 per GB-month stored, USD 0.015 per 10,000 writes, USD 0.0015 per 10,000 reads. 5.5 MB stored; about 100 reads per cold start. | Under USD 0.01 per month |
| Static Web Apps | Free plan | USD 0 |
| Environment | Consumption profile only; no dedicated plan management charge | USD 0 |
| Data transfer | Storage and Container Apps in the same region; small API responses to users | Negligible |

Settled billing: a Cost Management query for 1 November–6 December 2026 returned no cost rows. Usage data can arrive 8–24 hours late, so this does not yet cover the resources created on 6 December. Re-check in Cost Management (by resource group) and the Education Hub credit balance. The spending limit remains On, so the subscription cannot incur charges beyond its credit.

## Redeploy, rollback, stop and clean up

Manual deployment commands are in the [template guide](deploy/azure/README.md).

- **Redeploy the backend:** rerun the `main.bicep` deployment with the reviewed image digest. Record the current revision and digest first: `az containerapp show -g rg-mymoneyin -n mymoneyin-ml-api --query "{rev:properties.latestRevisionName,image:properties.template.containers[0].image}"`.
- **Roll back the backend:** redeploy the previous digest with the same parameters. Runtime inputs are versioned by their manifest hashes; if they change, upload the matching bundle before redeploying.
- **Roll back the frontend:** rebuild the previous commit with `VITE_API_URL` set to the production API and redeploy with the SWA CLI. The code-only staging backend no longer exists.
- **Stop serving without deleting:** `az containerapp ingress disable -g rg-mymoneyin -n mymoneyin-ml-api`, or redeploy with `servingAuthorized=false`.
- **Remove everything when the assignment ends** (review `az resource list -g rg-mymoneyin -o table` first):

```powershell
az containerapp delete -g rg-mymoneyin -n mymoneyin-ml-api --yes
az containerapp env delete -g rg-mymoneyin -n env-mymoneyin-prod --yes
az storage account delete -g rg-mymoneyin -n stmymoneyinrt --yes
az staticwebapp delete -g rg-mymoneyin -n mymoneyin-web --yes
az consumption budget delete --budget-name mymoneyin-monthly-5
# or, after confirming the group holds only this project:
az group delete -n rg-mymoneyin
```

## History

- Code-only staging (earlier on 6 December 2026): the API ran in `env-mymoneyin` with serving disabled; `/live` 200, `/ready` 503, `/api/v1/funds` 503 `serving_disabled`. A cold `/live` measured 11.39 s, and 12.49 s at the start of this session.
- Southeast Asia, Central India and Australia East were rejected by the subscription region policy; East Asia passed.
- Local verification before upload: the published digest with the bundle mounted read-only at 0.5 vCPU / 1 GiB was ready in about 22 s using 159 MiB. All 32 backend and research tests and 17 frontend unit tests passed.

## Known limitations

- Cold starts: the first request after an idle period waits for a replica, image pull, mount and model verification. The frontend retries automatically.
- One replica caps concurrency; uncached SHAP explanations are CPU-bound at 0.5 vCPU.
- No centralized application logs (no Log Analytics, by design for cost); built-in Azure Monitor metrics remain available.
- Releases are manual; there is no automated CD.
- Forecasts estimate monthly NAV variability for eligible income funds only. They are not return forecasts or investment advice.
