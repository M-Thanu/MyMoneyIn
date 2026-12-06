# MyMoneyIn final handover report

**Know Your Funds Better.** MyMoneyIn is a CM3720 Machine Learning application for Sri Lankan unit trust funds. It explains how funds have behaved historically and estimates how much an eligible income fund's monthly NAV changes may fluctuate over the next three months.

| | |
| --- | --- |
| Web application | [https://nice-mud-0f8e5b800.8.azurestaticapps.net](https://nice-mud-0f8e5b800.8.azurestaticapps.net) |
| Production API | [https://mymoneyin-ml-api.purplewave-20ad45ea.eastasia.azurecontainerapps.io](https://mymoneyin-ml-api.purplewave-20ad45ea.eastasia.azurecontainerapps.io/ready) (interactive docs at `/docs`) |
| Dataset | [https://github.com/M-Thanu/MyMoneyIn-Dataset](https://github.com/M-Thanu/MyMoneyIn-Dataset) (section 13) |
| Repository | [https://github.com/M-Thanu/MyMoneyIn](https://github.com/M-Thanu/MyMoneyIn) |
| Status date | 6 December 2026 |

## 1. Problem and objectives

Retail investors in Sri Lanka see monthly unit trust reports as long tables of NAV figures, with little help understanding how a fund behaves or how unsettled its recent movements are. MyMoneyIn has three objectives:

1. **Historical behaviour profiling:** group funds by their past NAV behaviour with a Gaussian mixture model (GMM), and show each fund's profile, membership probabilities and closest peers.
2. **Volatility forecasting:** for eligible open-ended income funds, estimate the volatility of monthly NAV-per-unit changes over the next three months with LightGBM, and compare it with an EWMA historical reference.
3. **Explainability:** show why each forecast was made with SHAP contributions that add up exactly to the served prediction.

Forecasts describe expected *variability* of monthly NAV changes, in percentage points. They are not return forecasts or investment advice.

## 2. Data

| Source | Content |
| --- | --- |
| UTASL [Monthly Performance Reports](https://www.utasl.lk/performance-reports/) | 33 monthly reports, January 2024–October 2026 (January 2025 absent): fund category, manager, total NAV, NAV per unit, unit holders, benchmarks |
| CBSL [Monthly Economic Indicators](https://www.cbsl.gov.lk/statistics/economic-indicators/monthly-indicators) and [Monetary Sector tables](https://www.cbsl.gov.lk/en/statistics/statistical-tables/monetary-sector) | CCPI, core CCPI, inflation, Treasury bill yields, policy rates, USD/LKR, January 2023–October 2026 |

The integrated panel has 2,717 rows × 48 columns covering 98 normalized fund keys, 12 categories and 19 managers. Preparation steps: automated PDF extraction, name normalization, month-end alignment, monthly macro joins, NAV lags and returns over 1, 3 and 6 months, and provenance columns. Missing values stay blank; there is no imputation in the published data. August 2025 macro values were reconstructed from later reports, so they are flagged and excluded from model inputs. See the [data card](data/documentation/DATA_CARD.md).

**Authorization.** The project owner has confirmed data-provider authorization for cloud processing and the public application. The correspondence is confidential and is not stored in this repository. The public dataset release is described in section 13.

## 3. ML methodology and results

All results come from the verified release in `artifacts/behaviour_volatility/` (research manifest SHA-256 pinned). Volatility is in percentage points (pp) of monthly NAV change and is not annualized.

### GMM behaviour profiles

- **Model:** two-component Gaussian mixture on three standardized six-month behaviour features: mean monthly return, volatility and drawdown (`mean_6m`, `volatility_6m`, `drawdown_6m`), fitted on the 31 October 2025 snapshot (75 funds). Components are labelled from fitted medians, not numeric IDs.
- **Fit diagnostics** (2 components): silhouette 0.786, Davies–Bouldin 0.445. 2–5 components were compared in `clustering/metrics.csv`.
- **Frozen model on later snapshots:** silhouette 0.587–0.681. Same-fund assignment agreement was 90.8–100% between consecutive snapshots, and the adjusted Rand index was 1.0 across five alternative seeds. The live application profiles 84 funds at the latest snapshot.

### LightGBM volatility forecasting

- **Served model:** `lightgbm/income/expanded/log/uniform`, the expanded-feature LightGBM for income funds (45 features). It models log1p(volatility), and its inverse is clipped at zero.
- **Selection:** it had the lowest chronological validation RMSE among the candidates, including the archived ensemble. No held-out target was used to select it.
- **Training and evaluation:** forward-origin refits at five pre-registered historical origins (December 2025, January, April, May and June 2026). Training uses only labels that end strictly before each origin. The release fit uses the 31 October 2026 origin.

| Model | Validation RMSE (n = 35) | Evaluation MAE | Evaluation RMSE | Evaluation R² (n = 96) |
| --- | --- | --- | --- | --- |
| **LightGBM, income, expanded (served)** | **0.2070** | 0.2696 | 0.7643 | 0.348 |
| Archived three-model ensemble | 0.2176 | 0.3098 | 0.7635 | 0.349 |
| EWMA reference (span 6) | 1.1039 | 0.2708 | **0.7104** | **0.436** |
| Persistence | 1.3540 | 0.2962 | 0.8431 | 0.206 |
| Historical median | 0.3206 | 0.3208 | 0.9864 | −0.087 |

**Baseline comparison:** on the held-out historical evaluation, the served model's RMSE is 22.5% lower than the historical median and 9.4% lower than persistence, but 7.6% *higher* than EWMA. Its value over a well-tuned EWMA is therefore **not established**. The application says so ("EWMA had lower historical error") and shows the EWMA reference next to every forecast. Results vary strongly by origin; for example, all models struggled in May and June 2026.

### Explainability

- **Local explanations:** permutation SHAP on the served model function (including its transformations), using a 16-observation income-fund background for each origin. The live API returns contributions whose sum plus the base value reconstructs every prediction; the maximum error across all 22 funds was 1.1 × 10⁻¹⁶ pp.
- **Global summaries:** mean absolute SHAP importance, beeswarm and dependence plots in the notebook.
- **Quartile and decile SHAP analyses:** `explainability/conditional_shap_4_bins.csv` and `conditional_shap_10_bins.csv` are **research artifacts**, produced by the research pipeline and presented in `MyMoneyIn_Final_ML_Research.ipynb`. They are **not live frontend or API features**. They are part of the deployed release only because the API hash-checks every release file at startup.

### Model limitations

- 33 months of history with few independent economic periods; results differ sharply between origins.
- No established gain over EWMA.
- Report publication dates are approximated, so this is not a certified point-in-time backtest.
- NAV-based figures may omit distributions, and fund renames are not reconciled.
- Forecasts cover only eligible open-ended income funds; other funds show a clear "not available" message.

## 4. System architecture

```
Browser ──HTTPS──▶ Azure Static Web Apps (Free): React + TypeScript SPA, deep-link fallback
   │
   └──HTTPS (CORS: SWA origin only)──▶ Azure Container Apps (Consumption, 0–1 replicas)
                                         mymoneyin-ml-api: FastAPI, GMM + LightGBM + SHAP + EWMA
                                         image ghcr.io/m-thanu/mymoneyin-api@sha256:8d01a6f0…ea0a30 (code only)
                                         /inputs ◀── read-only Azure Files share mymoneyin-inputs
                                                     (84 files: 5 data files + model release; SHA-256 verified at startup)
```

The API loads data and models once at startup. It verifies every file against both release manifests and the dataset input hashes, and reports ready on `/ready` only when the data, models, market data and explanations have all loaded.

## 5. MLOps architecture

| Stage | Implementation |
| --- | --- |
| Experiment tracking | MLflow 3.5.1, **local** SQLite store (`.mlops/`, Git-ignored). 4 runs imported (GMM, LightGBM, EWMA and ensemble); `--verify-mlflow` checks parameters, headline and per-origin metrics, and the SHA-256 of 20 logged artifacts. No paid MLflow server. |
| Continuous integration | `.github/workflows/backend-ci.yml` ("Application CI") runs on push, pull request and manual dispatch. Jobs: backend (pip check, Ruff, compile check, and the tests that need no restricted data; the full 32-test suite needs the authorized data and runs locally), frontend (lint, type check, 17 unit tests, production build, check that the bundle uses only the configured API origin), and Docker (build, then verify the image is code-only, has no credentials and starts with serving disabled). |
| Image publication | `.github/workflows/publish-ghcr.yml`, manual with confirmation. It reruns CI, builds the CPU-only code-only image and publishes it to GHCR with an immutable digest ([run 47646522505](https://github.com/M-Thanu/MyMoneyIn/actions/runs/47646522505)). |
| Deployment | **Manual Azure CLI and Bicep** (`deploy/azure/`). **Automated continuous deployment was deferred:** the GitHub OIDC attempt failed (AADSTS700213), and its identity, federated credential, role and verification workflow were removed. `deploy/azure/release.yml` is an inactive reference only. |
| Runtime artifacts | Versioned by manifest SHA-256 values and stored in private Azure Files, never in Git or the image |

## 6. Azure deployment

Azure for Students subscription, spending limit **On**, region East Asia (allowed by the subscription's region policy). Resource group `rg-mymoneyin`:

| Resource | Configuration |
| --- | --- |
| `env-mymoneyin-prod` | Container Apps environment, `environmentMode` WorkloadProfiles, **Consumption profile only**, no VNet, private endpoints or log workspace |
| `mymoneyin-ml-api` | 0.5 vCPU / 1 GiB, **min 0 / max 1 replicas**, external HTTPS only, CORS limited to the frontend's origin, startup and liveness probes on `/live`, readiness on `/ready`, read-only `/inputs` mount, `SERVING_AUTHORIZED=true` |
| `stmymoneyinrt` / `mymoneyin-inputs` | StorageV2 Standard_LRS, TLS 1.2, HTTPS only, anonymous access off. 1 GiB TransactionOptimized share registered **ReadOnly**. |
| `mymoneyin-web` | Static Web Apps **Free** |
| Budget `mymoneyin-monthly-5` | USD 5 per month at subscription scope, alerts at 50/80/100% of actual cost to the subscription Owner |

The first environment was created as an Express environment, which cannot mount Azure Files. It was replaced, and `environment.bicep` now sets the mode explicitly. The code-only staging app and the Express environment were deleted after production was verified. Full details are in the [Azure deployment report](MYMONEYIN_AZURE_DEPLOYMENT_REPORT.md).

## 7. Production verification (6 December 2026)

| Check | Result |
| --- | --- |
| Health | `/ready` 200, with data, models, market data and explanations all available |
| Cloud vs local, all 22 eligible funds | 21 forecasts bit-identical, 1 differing by 2.8 × 10⁻¹⁷ pp. Local reference: same image digest and bundle under Docker at 0.5 vCPU / 1 GiB. |
| SHAP | All 22 explanations reconstruct the served prediction (max error 1.1 × 10⁻¹⁶ pp) |
| GMM | Identical cluster assignments; membership probabilities equal to within 1.1 × 10⁻¹⁶ |
| Other endpoints | Overview, funds, cluster metrics, volatility funds and metrics (including EWMA), market, models, dataset and profile: byte-identical JSON. History, peers, comparisons and market history: HTTP 200. |
| Invalid input | Unknown fund or cluster 404; invalid date or body 422 |
| Security | HTTPS only (HTTP redirects with 301). CORS rejects other origins. The storage key is held only as an Azure secret. No data or models in Git or the image. |
| Browser (live site) | **16/16 passed**: 4 repository journey tests (clustering, discovery, forecast with SHAP waterfall, comparison, unsupported fund, mobile) and 12 deep-link page checks, with no console errors or failed requests |
| Repository tests | 32 backend and research tests and 17 frontend unit tests passed locally |

**Performance:** cold start from zero replicas took 35.6 s to a ready API (34.2 s until the home page plotted all 84 funds in a real browser, with no errors). Warm API responses took 0.35–0.50 s, and a warm forecast with its explanation rendered in 1.7 s. Scale to zero was observed three times.

Evidence (per-fund comparison table, raw API captures, checksums, browser-test record and screenshots) is kept locally in `verification-evidence/2026-12-06/`. It is Git-ignored because it contains source-derived outputs.

## 8. Cost

| Item | Estimate |
| --- | --- |
| Container Apps | USD 0 at assignment-level use: within the monthly free grant of 180,000 vCPU-s, 360,000 GiB-s and 2 million requests (about 100 active hours at 0.5 vCPU / 1 GiB). Nothing is billed while scaled to zero. |
| Azure Files | Under USD 0.01 per month: 5.5 MB at USD 0.06/GB-month plus about 100 reads per cold start at USD 0.0015 per 10,000 (East Asia retail prices, 6 December 2026) |
| Static Web Apps Free, Consumption-only environment | USD 0 |

**Settled billing:** Cost Management returned no charges for 1 November–6 December 2026, but usage data lags by up to a day and does not yet cover resources created on 6 December. The spending limit is On, so the subscription cannot spend beyond its student credit. Check Cost Management and Education Hub periodically.

## 9. Operations

All commands are in the [template guide](deploy/azure/README.md) and the deployment report.

- **Redeploy the backend:** rerun the `main.bicep` deployment (with `deployFrontend=false`) using the reviewed image digest.
- **Update runtime inputs:** upload a new verified bundle to `mymoneyin-inputs`, then create a new revision. The API refuses to become ready if any hash differs.
- **Redeploy the frontend:** `VITE_API_URL=<api> npm run build`, then upload `dist/` to `mymoneyin-web` with SWA CLI 2.1.0.
- **Roll back:** redeploy the previous digest and inputs, or rebuild the previous frontend commit. Record the current revision, digest and frontend build before every change.
- **Stop:** `az containerapp ingress disable -g rg-mymoneyin -n mymoneyin-ml-api`.
- **Remove after the assignment:** delete the app, environment, storage account, Static Web App and budget (commands in the deployment report), then optionally the resource group.

## 10. Known limitations

- **Cold starts:** about 35 s after an idle period (section 7). The frontend waits and retries automatically.
- **Capacity:** one replica at 0.5 vCPU; uncached SHAP explanations take around a second each.
- **Logging:** no centralized logs by design (cost); Azure Monitor metrics are available.
- **Deployment:** manual; no automated CD.
- **Model and data:** the limitations in sections 2 and 3 apply.

## 11. Future improvements

1. Automated CD with a correctly scoped GitHub OIDC federated credential (the subject must match the token GitHub actually issues) and a protected environment.
2. An independent comparison of LightGBM and EWMA on new months, and possibly an EWMA-blended forecast.
3. Point-in-time publication dates and distribution-adjusted returns.
4. Scheduled monthly data refresh with re-verification of the manifests.

## 12. Repository map

`backend/` FastAPI service · `frontend/` React application · `ml_research/` research and activation pipeline · `deploy/azure/` Bicep templates · `.github/workflows/` CI and GHCR · `MyMoneyIn_Final_ML_Research.ipynb` research notebook (local; restricted data) · reports: architecture audit, ML implementation, application, user experience, MLOps readiness, Azure deployment.

## 13. Dataset

The dataset is published at **[https://github.com/M-Thanu/MyMoneyIn-Dataset](https://github.com/M-Thanu/MyMoneyIn-Dataset)**. That repository contains:

- the README;
- the data card and data dictionary;
- source references to UTASL and CBSL;
- the extraction method and validation report;
- a data availability statement;
- the scripts and requirements needed to rebuild the integrated panel, training tables, macroeconomic indicators and benchmarks from the original reports.

It documents the panel used here: 2,717 × 48, 98 fund keys, January 2024–October 2026.

The repository holds no CSV extracts and assigns no dataset licence. Its data availability statement leaves direct redistribution of the extracted UTASL and CBSL values subject to the providers' terms. The CSVs that the live application serves stay in private Azure storage. The SHA-256 values of the processed inputs are pinned in the model release manifest, so any reconstruction can be checked against the exact data the deployed model uses.
