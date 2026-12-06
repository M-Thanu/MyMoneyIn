# MyMoneyIn ML implementation report

This report documents the research stage. The [final application report](MYMONEYIN_FINAL_APPLICATION_REPORT.md) records the independently verified LightGBM selection and migration.

**Understand the Past. Anticipate Future Fluctuations.**

MyMoneyIn studies Sri Lankan unit trust histories so users can compare funds' observed financial behaviour and understand the scale of possible future NAV fluctuations. This stage implements independent historical profiling and income-fund volatility prediction for research. It leaves the production NAV-change/downside application in service while the new research is reviewed.

## Migration preparation and evidence

- Work took place on `feature/fund-behaviour-volatility`. The frontend, backend routes, production model files, original datasets and deployment files were preserved. Nothing was pushed or deployed.
- Inspected the architecture audit, both copies of the prior notebook, original export, UTASL extraction script and prepared data, source dictionaries, runtime requirements, permutation SHAP service, and backend tests.
- `ml_research/archive/legacy_nav_downside/` contains a byte-for-byte local copy of the old notebook, archive, Joblib model, metadata, metrics and dependency records, with SHA-256 fingerprints. `artifacts/behaviour_volatility/` contains the isolated new release. Both output areas exclude locally generated binaries, plots and data derivatives from Git. The executed notebook stays local under the existing root notebook ignore rule.
- Searches of the workspace and the available source package found no original GMM experiment or `income_final.py`, `income_final_validation.csv`, `income_final_metrics.csv`, `income_final_predictions.csv`, `final_volatility.py`, `category_volatility.py`, or `mymoneyin_target_study.py`. The new results are a reconstruction with stated feature definitions and settings. The earlier scores and cluster summaries supplied in the brief remain historical reference points.

## Data and exclusions

| Population | Count |
| --- | ---: |
| Integrated source panel, Jan 2024 to Oct 2026 | 2,717 rows, 98 normalized fund keys, 33 observation months, 12 categories, 19 manager names |
| Open-ended income category at the observed month | 634 rows, 24 fund keys |
| Income observations with complete required historical returns | 509 rows, 23 fund keys |
| Income rows with required history and fully observed buffered targets | 349 rows, 21 fund keys |
| Labelled candidate training observations across all categories, before split cutoffs | 1,495 |
| Income observations used for model selection | 35 rows from May and June 2025 |
| Income observations in the historical evaluation | 96 rows from five origins |
| Income funds eligible for inference at the release origin | 22 |
| GMM fitted snapshot | 75 funds across 11 of the 12 historical categories |

December 2025, January 2026, April 2026, May 2026 and June 2026 were selected before scoring because they are the historical comparisons requested in the brief. No evaluation origin was changed after seeing the results.

There were no duplicate normalized fund-month keys or invalid NAV rows in the release input. The calendar grid preserves January 2025 as missing. Ten fund keys were last seen before the latest panel date, which is insufficient evidence of discontinuation. Five observed monthly NAV changes crossed an absolute 20% inspection threshold and were retained. January's gap prevents calculating February's monthly returns and leaves March and April 2025 without three contiguous historical changes for the candidate validation set. For income rows, 125 fail the historical return prerequisite and a further 160 eligible-history rows lack a usable buffered forward target. They remain eligible for scoring where the serving vintage and cohort match. The audit's preliminary 491 rows used a different window and eligibility definition.

The 83 flagged August 2025 panel records identify reconstructed **economic data**. The observed fund NAVs are retained. Macro reference inputs are lagged one calendar month as a documented availability proxy. Reconstructed August values are blanked before constructing differences. September origins therefore cannot use August macro levels, and the October origins cannot use changes comparing September against reconstructed August. Missing ASPI/S&P benchmark observations remain null, and preprocessing learns numeric imputation only within each fit partition. Observed fund NAV through t is assumed usable per the project target definition. Actual fund and market publication timestamps were unavailable, so the analysis is not a verified point-in-time replay.

## Feature and label definitions

The source fields and their stored types are documented in the [data card](data/documentation/DATA_CARD.md), [fund dictionary](data/documentation/data_dictionary.csv), and [macro dictionary](data/documentation/macro_data_dictionary.csv). The ordered lists in `ml_research/features.py` and each model's schema are the operational dictionaries for inference.

| Engineered fields | Definition and units |
| --- | --- |
| `nav_lag_{1,3,6}m` | Observed NAV per unit at the exact calendar offset, reported currency per unit. |
| `return_{1,3,6}m` | 100 × (current NAV / exact-offset NAV − 1), percent. Monthly changes require adjacent months. Longer endpoint returns can span unavailable intermediate months. |
| `return_lag_{1,3,6}m` | Past values of the consecutive one-month return series, percent. |
| `mean_{3,6}m`, `median_{3,6}m` | Mean or median of the complete observed monthly return window, percent. |
| `volatility_{3,6,12}m` | Sample standard deviation over 3, 6 or 12 contiguous historical returns, percentage points. |
| `ewma_volatility` | Bias-corrected exponentially weighted sample deviation, span 6, minimum 3 returns. Restarts after a missing return, percentage points. |
| `abs_mean_3m`, `rms_3m`, `abs_max_3m` | Mean absolute change, root mean square change and maximum absolute change from the last three consecutive returns, percentage points. |
| `negative_rate_6m`, `return_iqr_6m` | Negative-return share (0–1) and 75th minus 25th percentile of six consecutive returns (percentage points). |
| `drawdown_{3,6}m` | Worst percent drop from a running peak using 4 or 7 consecutive positive NAV values, signed percent. |
| `momentum_3m`, `category_relative_3m` | Current three-month return minus the previous three-month block, or minus the same-month category median, percentage points. |
| `fund_size_growth_3m`, `holder_growth_3m` | Three-month reported NAV and holder count growth against positive bases, percent. Fund size can reflect flows as well as investment performance. |
| `net_flow_ratio_pct` | Reported net flow divided by previous month's positive total fund NAV, where same reported LKR currency and flow data exist. Experimental descriptive feature excluded from both model schemas because reporting is sparse and not fully audited. |
| `yield_spread`, `inflation_change`, `policy_change` | 364-day minus 91-day bill yield, or one-month absolute changes in headline YoY inflation/policy proxy, percentage points. |
| `usd_lkr_change` | Monthly average exchange-rate percentage change calculated after reconstructed inputs are removed. |
| `economic_reference_date` | Calendar month used for the lagged economic block; metadata only. |
| `target_volatility` | Sample standard deviation of three simple monthly return percentages ending t+2, t+3 and t+4. Uses four consecutive positive future NAVs. Non-annualized percentage points. |
| `target_end`, `target_available` | End of t+4 and conservative one-month-later label availability at t+5. Never used as model features. |

The compact candidate uses manager, reported size/holders, current and lagged NAV/returns, lagged benchmarks and macro rates. The expanded candidates add the engineered features above except for flows and date/label columns. The fold-only median and one-hot encoder are fitted per model. Quartiles, percentiles, missingness and correlations are exported for the first planned training origin. Redundant behaviours are inspected through the compact/expanded comparison, correlations and SHAP; a separate test-set-driven feature elimination step was not used. Aggregate volatility and descriptive drawdown use unadjusted NAV and do not correct for distributions.

## GMM historical behaviour profiling

The model is a two-component full-covariance GMM with a StandardScaler fitted at the 31 October 2025 snapshot, 12 initializations, regularization 0.001 and seed 42. Each fund has one row in the fitted snapshot. The feature order is six-month mean monthly return, six-month sample volatility and six-month maximum drawdown. Seven consecutive positive month-end NAV observations are required. Each later snapshot uses the frozen training scaler/GMM. PCA is used to visualize the fit only.

| Fit date | Funds | Silhouette | Davies–Bouldin | Calinski–Harabasz | AIC | BIC |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 2025-10-31 | 75 | 0.7860 | 0.4446 | 112.1861 | −127.6253 | −83.5930 |

| Profile at fit snapshot | Funds | Median mean monthly change | Median volatility | Median drawdown |
| --- | ---: | ---: | ---: | ---: |
| Lower historical volatility | 49 | +0.6769% | 0.0323 pp | 0.0000% |
| Higher historical volatility | 26 | +5.5719% | 2.9674 pp | 0.0000% |

The higher-volatility fitted cohort had strong contemporaneous average changes. Both groups had median drawdown zero in this particular window, so the naming uses median volatility. Compared with the previously reported 87 funds split 55/32, the reconstructed snapshot has 75 split 49/26 and materially different medians. The fit date and lookback are explicit reconstruction choices. Component labels are assigned from fitted medians rather than relying on numeric IDs. The 2–5 component comparison is in `clustering/metrics.csv`. Fitted GMM AIC/BIC are model comparisons at the same snapshot. Later AIC/BIC values are descriptive likelihood diagnostics evaluated under the frozen model. Later silhouette ranged from **0.5866 to 0.6808**. Same-fund assignment agreement ranged from **90.8% to 100%** on consecutive evaluated snapshots, and adjusted Rand index was 1.0 for all five alternate seeds on the fitted sample. These are stability checks, with limited independent history. Category and manager distributions are in `cluster_profiles.json`.

In the later fixed-model snapshots, the higher-volatility cluster's median rose from 3.5419 pp in December 2025 to 5.8089 pp in June 2026, then fell to 2.0303 pp in October 2026. Its size moved from 27 to 38 to 34 funds. Over the same snapshots, the lower-volatility median rose from 0.0313 to 0.0510 to 0.0580 pp. Assignment agreement and changing medians measure different aspects of stability.

## Volatility regression

Candidate selection evaluates a reconstructed 72-specification grid across CatBoost, LightGBM and XGBoost, two populations, two feature sets, raw/log/residual targets, and uniform/time-decay weights. It uses fixed 100-tree, depth-3, learning-rate 0.035 settings and seed 42. LightGBM uses seven leaves and minimum child size 10. XGBoost uses histogram trees and squared error. Time weighting has a 12-month half-life. Training observes only labels with t+5 **strictly before** the validation or evaluation origin. Each forward origin refits the already selected policy on new available data. Variants are compared by validation RMSE and a deterministic rank tie-break. No held-out target selects a model or weight.

The final candidate retains the requested architecture with equal weights. All three selected components model `log1p(volatility)`; each is inverse-transformed and clipped at zero before blending. Release fit uses 1,328 rows for each all-category component and 310 income rows for the income-only component.

| Component | Feature set | Fit population | Weighting |
| --- | --- | --- | --- |
| LightGBM | Original reconstruction | All eligible categories | Uniform |
| XGBoost | Original reconstruction | All eligible categories | 12-month time decay |
| LightGBM | Expanded reconstruction | Income only | Uniform |

Validation ensemble **MAE 0.1817, MSE 0.0474, RMSE 0.2176, R² 0.5335, median absolute error 0.1339, bias +0.1817 pp**. The expanded income LightGBM alone had a lower validation RMSE of **0.2070**. Keep the requested ensemble as the reviewed research candidate and evaluate the simpler alternative in a future independent comparison before approving a change. The earlier reported validation RMSE of 0.3711 came from an unavailable setup with different eligible periods; the lower reconstructed RMSE does not establish an improvement.

| Historical model | MAE | MSE | RMSE | R² | Median abs. error | Bias |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Equal-weight ensemble | 0.3098 | 0.5830 | 0.7635 | 0.3490 | 0.0824 | −0.0733 |
| Training historical median | 0.3208 | 0.9731 | 0.9864 | −0.0866 | 0.0534 | −0.2817 |
| Persistence | 0.2962 | 0.7109 | 0.8431 | 0.2061 | 0.0558 | −0.0565 |
| EWMA | 0.2708 | 0.5046 | 0.7104 | 0.4365 | 0.0618 | −0.0164 |
| Original LightGBM | 0.3459 | 0.6823 | 0.8260 | 0.2380 | 0.0879 | −0.0136 |
| Time-decayed XGBoost | 0.3481 | 0.6709 | 0.8191 | 0.2508 | 0.1085 | −0.0343 |
| Expanded income LightGBM | 0.2696 | 0.5842 | 0.7643 | 0.3477 | 0.0566 | −0.1721 |
| CatBoost comparator | 0.2620 | 0.6748 | 0.8215 | 0.2464 | 0.0598 | −0.2003 |

The ensemble improved RMSE by **22.60%** against historical median and **9.44%** against persistence. Its relative improvement against EWMA was **−7.48%**. ML's incremental value over the stronger historical estimator was not established. Historical RMSE was 0.7635 versus the previously reported 0.7333 and R² was 0.3490 versus 0.3995. The reconstructed ensemble reaches the specified overall error thresholds but misses the R², 10% persistence improvement and EWMA targets.

| Historical origin | All-category fit rows | Income fit rows | Income evaluation rows | MAE | RMSE | R² | Bias |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| December 2025 | 529 | 125 | 19 | 0.3357 | 1.1040 | 0.2540 | −0.2570 |
| January 2026 | 604 | 143 | 19 | 0.3354 | 0.9080 | 0.5952 | −0.2579 |
| April 2026 | 832 | 197 | 19 | 0.2553 | 0.4508 | 0.6179 | −0.2057 |
| May 2026 | 909 | 215 | 19 | 0.2607 | 0.4531 | −0.5997 | +0.1948 |
| June 2026 | 992 | 234 | 20 | 0.3592 | 0.6849 | −2.4817 | +0.1475 |

### Error and leakage interpretation

- December and January show underestimation and larger target spread. May and June show positive bias and negative R². Their target standard deviations were roughly 0.36–0.37 pp, so a similar absolute error can produce much lower or negative R². This instability is evidence against claiming consistent temporal generalization.
- The two largest errors came from the same fund at December and January origins, with underpredictions of 4.79 pp and 3.83 pp. The third-largest error overpredicted a June observation by 2.26 pp. Absolute errors correlated with realized target volatility (Pearson r = 0.888), while available-case correlations with the lagged USD/LKR, headline inflation and policy proxy changes ranged from −0.043 to +0.036. The largest-error, fund-level and correlation tables are under `regression/`. These are descriptive associations. A short monthly archive, repeated funds and intersecting forward windows limit inference about causes and statistical independence. The data do not establish that unexpected market movements caused those errors.
- A November 2025 validation origin would have target observations ending March 2026, and an April 2026 proxy availability date. Those targets would be unavailable for model selection at either December 2025 or January 2026. This is a verified horizon overlap. Missing prior scripts prevent verifying whether that overlap was actually used in the earlier runs. This implementation excluded it from selection, then checked date assertions in every fit and test.
- July 2026 or later cannot provide a complete observed window with the available October archive. All used evaluation months were previously explored. An independent later evaluation remains necessary. Older historical evaluations use retrospectively available source data under the declared lag proxy.

## Explainability and visualizations

Permutation SHAP evaluates the actual served ensemble function, including per-component transformations, clipping and model weights. Reversible per-column coding retains the true feature scale and missing values for model evaluation. The independent masker uses 16 seeded income training observations. The global summary describes 22 eligible income forecasts at the release origin. It is a cross-sectional model behaviour summary. Quartile and decile bands were fitted on earlier training values. Pairwise SHAP interaction values were not estimated with this model-agnostic explainer.

Largest mean absolute contributions were six-month NAV change **0.1810 pp**, one-month NAV change **0.1257 pp**, and headline inflation **0.0648 pp**. For the sample explained forecast, the background output was **0.4504 pp** and the prediction **0.1617 pp**. The six-month NAV change feature contributed **−0.1390 pp**, one-month change **−0.0940 pp**, and headline inflation **+0.0565 pp**. These values measure how the fitted model shifted that prediction relative to its background. The largest reconstruction error across the 22 predictions was **2.22 × 10⁻¹⁶ pp**, below the 10⁻⁶ tolerance.

The release includes dataset coverage and missingness charts, distribution plots, correlations, GMM PCA/profile/size/category/assignment charts, regression scatter/time/error/baseline diagnostics, global bar and beeswarm-style SHAP plots, dependence plots, and a local waterfall. The notebook presents the main diagnostics; other figures are saved as local high-resolution PNGs. Record-level research outputs are subject to the same redistribution review as their source data.

## Reproduction and verification

From the repository root in the local research environment:

```powershell
.venv/Scripts/python -m pip install -r ml_research/requirements.txt
.venv/Scripts/python -m ml_research.run
.venv/Scripts/python -m ml_research.run --verify
.venv/Scripts/python -m ml_research.notebook --execute
.venv/Scripts/python -m pytest -q backend/tests ml_research/tests
.venv/Scripts/ruff.exe check ml_research backend scripts
```

The trainer refuses to overwrite an existing release. Use `--out` pointing to a fresh directory for a second run. The notebook supports `MYMONEYIN_RESEARCH_DATA` and `MYMONEYIN_RESEARCH_OUTPUT`; point the latter to a fresh directory to train and export inside notebook execution. Each of its thirty sections has its own objective, code and interpretation. The artifact exporter reads models back and verifies identical release predictions, cluster probabilities and checksums. For runtime calls and proposed API contracts see the [migration handoff](MYMONEYIN_MIGRATION_HANDOFF.md).

A fresh notebook run executed all 30 code cells, produced 55 outputs, and had no cell errors. Both exports passed verification for all 62 manifest entries. The repeated GMM metrics and membership assignments, validation metrics, evaluation predictions and metrics, and SHAP summary data matched exactly. The local notebook runner emitted Windows Jupyter event-loop and IPython directory warnings while executing successfully.

The combined test run passed all 24 checks, including the original 11 backend tests and 13 new ML tests, with no failures. It reported 20 warnings from Starlette's test-client deprecation and LightGBM feature-name validation. Ruff lint and formatting checks passed. The Python dependency check reported no broken requirements.

## Sources

[UTASL monthly performance reports](https://www.utasl.lk/performance-reports/) · [CBSL monthly indicators](https://www.cbsl.gov.lk/statistics/economic-indicators/monthly-indicators) · [CBSL monetary statistics](https://www.cbsl.gov.lk/en/statistics/statistical-tables/monetary-sector) · [scikit-learn GaussianMixture](https://scikit-learn.org/stable/modules/generated/sklearn.mixture.GaussianMixture.html) · [XGBoost Python API](https://xgboost.readthedocs.io/en/stable/python/python_api.html) · [SHAP PermutationExplainer](https://shap.readthedocs.io/en/latest/generated/shap.PermutationExplainer.html)
