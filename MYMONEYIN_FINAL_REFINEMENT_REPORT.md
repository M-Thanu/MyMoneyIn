# MyMoneyIn final application refinement

## What changed

- **Home.** The existing hero, branding and market snapshot surround the new **Discover How Funds Behave** section. The separate fund picker and coverage section were removed. The GMM scatter uses actual average monthly NAV changes and historical volatility from the latest verified snapshot. Selecting a dot or a fund in the searchable control highlights that observation and opens the profile evidence and same-date peers. Drawdown is the third clustering feature and appears in the evidence panel.
- **Discover Funds.** The dashboard displays 98 reported funds, 12 categories, 19 managers, a latest observation of 31 October 2026, 84 profiled funds and 22 forecast-eligible funds. Category and profile charts filter the directory. Search, manager, category, forecast availability, historical window and sort controls feed the card and table views. Historical cards use actual fund histories and link directly to either fund details or an eligible forecast.
- **Fund Intelligence.** This workflow is dedicated to income-fund volatility. It shows recent history, the interpretation before the supporting values, a single forecast marker for the full future window, LightGBM versus EWMA, the live SHAP waterfall and a printable forecast. Existing fund detail links open a separate historical report.
- **Compare Funds and Market Insights.** The existing pages and charts remain. Historical comparisons preserve the common date, and SHAP market links carry the fund, date and economic feature. The return link reopens the same forecast and explanation. The five main navigation items and the methodology footer link remain.

## Observed examples

The home page uses 84 reported funds as at 31 October 2026. The frozen GMM assigns 50 to lower historical volatility and 34 to higher historical volatility. The respective volatility medians are **0.0580 pp** and **2.0303 pp**, average monthly NAV change medians are **+0.7224%** and **−1.0277%**, and drawdown medians are **0.0000%** and **−7.3993%**. For Asia Securities Dynamic Income Fund, the closest peers returned by the existing same-date scaled-distance API include JB Vantage Credit Opportunity Fund, Asia Securities Income Fund and CAL Investment Grade Fund.

In Discover Funds, Asia Securities Dynamic Income Fund went from **LKR 11.58** per unit in August to **LKR 11.79** in October, with both measured adjacent-month changes positive. The card therefore describes generally increasing unit value with gains in most observed months. The interpretation module also distinguishes overall growth with temporary declines, declining unit value with small variability, mixed movement, drawdown and missing observations. A **0.005 percentage-point** tolerance determines negligible endpoint change and near-equal variability. Language about relative variability requires a valid reference.

### Actual forecast and SHAP

| Asia Securities Dynamic Income Fund | Verified result |
| --- | --- |
| Observation and buffer | 31 October 2026 and 30 November 2026 |
| Forecast window | Monthly changes ending 31 December 2026 through 28 February 2027 |
| Recent three-month volatility | 0.05736 pp |
| LightGBM forecast | 0.06630 pp |
| Estimated difference | +0.00894 pp, approximately +15.6% relative to recent history |
| EWMA reference | 0.07659 pp |
| SHAP expected output | 0.38577 pp |
| SHAP final output | 0.06630 pp |
| SHAP reconstruction error | 2.78 × 10⁻¹⁷ pp, within the 10⁻⁶ pp numerical tolerance |

The forecast displays **More variable monthly changes estimated**. Both methods estimate that monthly unit-value changes will vary more than during the recent three months. An observed monthly change three months earlier contributed **−0.0640 pp**. The selected lagged Colombo inflation reading of **8.0%** contributed **+0.0029 pp**. The waterfall displays the expected output, cumulative signed contributions and final served value. The remaining inputs are grouped by summing their exact signed contributions. The contributing inputs describe how the model calculated the estimate.

## Local screenshots and example forecast

| View | Output |
| --- | --- |
| Home | [Home](frontend/test-results/screenshots/refinement-01-home.png) |
| Actual interactive GMM with selected fund and peers | [Clustering](frontend/test-results/screenshots/refinement-02-clustering.png) |
| Discover Funds dashboard and historical card | [Discover Funds](frontend/test-results/screenshots/refinement-03-discovery.png) |
| Fund Intelligence populated input and observation | [Forecast input](frontend/test-results/screenshots/refinement-04-forecast-input.png) |
| Actual populated prediction and trend | [LightGBM prediction](frontend/test-results/screenshots/refinement-05-prediction.png) |
| Live SHAP waterfall | [Waterfall](frontend/test-results/screenshots/refinement-06-waterfall.png) |
| Existing Market Insights with linked context | [Market Insights](frontend/test-results/screenshots/refinement-07-market.png) |
| Existing common-date comparison | [Compare Funds](frontend/test-results/screenshots/refinement-08-comparison.png) |
| Mobile Home | [Mobile](frontend/test-results/screenshots/refinement-09-mobile.png) |
| Example forecast | [Print-ready PDF](frontend/test-results/MyMoneyIn_Refinement_Forecast.pdf) |

## Verification

- **Backend:** 27 backend and research tests passed. Ruff, the live health/inference smoke test and verification of all 15 active artifacts passed. Existing warnings concern one Starlette deprecation and LightGBM feature names.
- **Frontend:** 12 Vitest tests and 4 Playwright journeys passed. TypeScript, ESLint and the production Vite build passed. Rollup removed two misplaced annotation comments from Zod. The browser tests verified all 84 live scatter points, same-date peers, combined dashboard filters, the served forecast and exact SHAP reconstruction, linked market context, the preserved comparison, unsupported-fund handling and mobile layout.
- **Scope:** No backend API, model artifact, source dataset, notebook or training pipeline changes were required for this refinement. GMM and LightGBM are kept independent.

## Remaining limits

Historical NAV changes describe reported unit values. Verified distribution adjustments and original publication timing are unavailable. Historical profile membership and peer distances are dated descriptions. LightGBM historical RMSE was **0.7643 pp** versus **0.7104 pp** for EWMA. EWMA had the lower historical error on this measure. No untouched future-period evaluation has been completed. The forecast is one estimate of monthly variability across the full target window. The date selector only offers the fund’s verified origins.

## Local startup

For an existing installation, start the backend from the repository root with Command Prompt:

```cmd
.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

In a second Command Prompt from the same folder:

```cmd
cd frontend
set "VITE_API_URL=http://127.0.0.1:8000"
npm.cmd run dev
```

Open [port 5173](http://127.0.0.1:5173) for this standard setup. The verification preview uses [port 5175](http://127.0.0.1:5175) and the API on port 8014. See the [project README](README.md) for first-time dependency setup. No changes were pushed, published or deployed.
