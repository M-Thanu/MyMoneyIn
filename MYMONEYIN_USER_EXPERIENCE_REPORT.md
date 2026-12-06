# MyMoneyIn user experience report

**Know Your Funds Better.** From complex financial data to understandable financial insights.

## Product and navigation

The previous app separated the fund directory, historical clustering and volatility forecasting. Finding a historical peer meant leaving the fund, and using a forecast meant selecting the fund again. The redesigned journey starts with a fund and progressively reveals its history, same-date peers, forecast, forecast explanation and comparison. Technical charts and evaluation are accessible through **Behind the Intelligence** in the footer.

| Navigation | Route | Experience |
| --- | --- | --- |
| Home | `/` | Search for a fund, choose a question or review the dataset coverage |
| Discover Funds | `/funds` | Search by fund or manager, filter by category, historical profile and forecast availability, and switch between cards and a table |
| Fund Intelligence | `/intelligence`, `/intelligence/:fundId` | Historical report, chart context, peer discovery, supported forecast, SHAP, summary and print-to-PDF |
| Compare Funds | `/compare` | Compare funds on a shared observation date and within the same historical window |
| Market Insights | `/market` | Explore observed indicators and follow the actual lagged model input from a linked explanation |
| Behind the Intelligence | `/methodology` | Research design, data quality, clustering, regression, historical evaluation and global SHAP |

Fund IDs, observation dates and report period travel in the URL. Recently viewed funds and comparison selections are saved in local browser storage. Selecting a peer or economic indicator carries the relevant fund/date context and links back to the report. The comparison selection tray is available across pages. The research profile and standalone forecast pages remain accessible at `/behaviour` and `/volatility`.

## Interpretation and actual examples

`frontend/src/utils/interpretation.ts` centralizes the deterministic wording. It distinguishes endpoint movement from the direction, spread and frequency of monthly changes. Monthly changes require adjacent calendar months and positive finite NAV. Historical volatility is the sample standard deviation of those changes. Drawdown uses the largest observed peak-to-trough decline in the selected period. Change and volatility descriptions use 0.005 percentage points as the near-equality threshold. The existing forecast service suppresses relative change below 0.005 pp of historical volatility.

- **History.** Asia Securities Dynamic Income Fund ended October 2026 at LKR 11.79 per unit versus LKR 11.28 in May, approximately 4.52% higher. The five adjacent monthly changes increased in this specific window. The interpretation describes the published NAV series. Dividend-adjusted total returns are unavailable.
- **Similar funds.** On 31 October 2026 the same fund belonged to the lower-historical-volatility profile with 50 funds. The profile median was 0.0580 pp. JB Vantage Credit Opportunity Fund was the closest peer, followed by Asia Securities Income Fund and CAL Investment Grade Fund. The respective Euclidean distances were 0.01017, 0.01086 and 0.01950 in standardized feature space. The API excludes the selected fund, limits results to five eligible members of the same profile and breaks equal distances by fund ID. It uses the fitted scaler and the same three GMM features. Distance describes the snapshot and carries no forecast meaning.
- **Forecast.** At the 31 October origin, recent three-month volatility was 0.05736 pp. LightGBM estimated 0.06630 pp and EWMA estimated 0.07659 pp. Both methods estimated greater variability compared with recent history. The ML estimate is approximately 15.6% higher than the historical value. November was the buffer. The three forecast changes end in December, January and February. The estimate applies to the window as a whole.
- **SHAP and market context.** The observed monthly unit-value change three months earlier was 0.8795%. Its contribution lowered this forecast by 0.0640 pp relative to the model’s reference. The annual Colombo inflation input was 8.0%, with a +0.0029 pp contribution. Market Insights displays the actual input and identifies the earlier economic reference month. SHAP describes the model’s calculation.
- **Comparison.** At the common 31 October date, the normalized NAV observations from 31 March to 31 October increased by 6.22% for Asia Securities Dynamic Income Fund and 6.24% for JB Vantage Credit Opportunity Fund. Both shared the same historical profile. The comparison displays overall change, monthly volatility, drawdown and counts, computed on the same observed calendar window.

## Report and screenshots

The branded browser print layout uses the actual results on screen and loads the explanation before printing when a forecast is present. Choose **Download Fund Intelligence Report** and select **Save as PDF**. The browser tests capture an [example PDF](frontend/test-results/MyMoneyIn_Example_Fund_Intelligence.pdf).

| Page | Screenshot |
| --- | --- |
| Home | [Home](frontend/test-results/screenshots/ux-01-home.png) |
| Discover Funds | [Discovery](frontend/test-results/screenshots/ux-02-discovery.png) |
| Fund Intelligence | [Intelligence report](frontend/test-results/screenshots/ux-03-intelligence.png) |
| Compare Funds | [Comparison](frontend/test-results/screenshots/ux-04-comparison.png) |
| Market Insights | [Linked market context](frontend/test-results/screenshots/ux-05-market.png) |
| Behind the Intelligence | [Methodology](frontend/test-results/screenshots/ux-06-methodology.png) |
| Mobile | [Unsupported fund report](frontend/test-results/screenshots/ux-mobile.png) |

The screenshots and PDF are local Playwright outputs with observed fund data.

## Implementation and checks

- FastAPI adds `GET /api/v1/funds/{fund_id}/peers` with an optional `observation_date` and a typed profile, member and distance response. The directory search also matches management companies. TypeScript contracts were regenerated from live OpenAPI.
- React uses the existing chart, data, navigation and query libraries. Report, market and comparison requests reuse the existing inference endpoints. No model weights, source data, research notebook or preprocessing pipelines were modified.
- The backend and research suite passed **27 tests**. Ruff, Python dependency checks, live health and inference smoke checks, and verification of all 15 selected model artifacts passed. Test warnings were a Starlette deprecation and LightGBM feature-name warnings.
- Frontend verification passed 10 Vitest tests and 4 Playwright tests covering the six requested journeys, including print output, unsupported funds and mobile overflow. TypeScript, ESLint, npm dependency checks and the production Vite build passed. Rollup removed two misplaced Zod annotation comments.

## Limitations

Historical comparisons depend on reported month-end values and shared observations. Peak-to-trough calculations can miss movements within a month or during a reporting gap. A fund may have historical observations outside the verified GMM or forecast dates. Historical forecast RMSE was **0.7643 pp** for LightGBM and **0.7104 pp** for EWMA. EWMA had the lower error by that measure. No untouched independent future period has been evaluated. Neither historical similarity nor forecast agreement establishes the probability of a future outcome.

## Local startup

From the repository root in Command Prompt, start the backend:

```cmd
.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

Start the frontend from a second Command Prompt:

```cmd
cd frontend
set "VITE_API_URL=http://127.0.0.1:8000"
npm.cmd run dev
```

Open [MyMoneyIn](http://127.0.0.1:5173). For fresh setup and artifact provisioning, see the [README](README.md). No changes were pushed, published or deployed.
