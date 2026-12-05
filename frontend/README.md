# MyMoneyIn frontend

React and TypeScript interface for the MyMoneyIn Sri Lankan unit trust research project. The frontend uses the FastAPI API for observations, forecasts, explanations, comparison series and model evaluation. Generated financial illustrations and variable fonts are served locally. Shared Button and Card components adapt the [shadcn/ui patterns](https://ui.shadcn.com/docs/components/button) to the project theme.

## Run on Windows

Start FastAPI from the repository root. See the [backend guide](../backend/README.md) for model and dataset setup.

```powershell
.venv/Scripts/python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

Then start the frontend in a second PowerShell terminal with Node 22.12 or later.

```powershell
cd frontend
Copy-Item .env.example .env.local
npm.cmd ci
npm.cmd run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). Set `VITE_API_URL` to the API origin without `/api/v1`. Vite includes the public URL in the build. FastAPI development CORS already allows `http://127.0.0.1:5173` and `http://localhost:5173`.

## Pages

| Route                             | Function                                                                      |
| --------------------------------- | ----------------------------------------------------------------------------- |
| `/`                               | Historical market snapshot and platform coverage                              |
| `/funds`                          | Debounced search, category and manager filters, sorting and paginated results |
| `/intelligence`, `/funds/:fundId` | Fund selection, NAV charts, experimental forecasts and on-demand SHAP         |
| `/compare`                        | Compare 2–5 funds at a common month and view indexed NAV                      |
| `/market`                         | Monthly economic indicators, benchmark YTD changes and provenance             |
| `/research`                       | Dataset construction, architecture and separate evaluation metrics            |

The API contract is generated into `src/types/openapi.ts` from the running local backend. Regenerate it with `npm run types:api` when FastAPI schemas change. The runtime uses `VITE_API_URL` for requests. Raw and eligible-labelled dataset counts on the research page come from the [data card](../data/documentation/DATA_CARD.md). The fitted row count comes from applying the notebook’s purged training split to the supplied research CSV.

## Checks

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npm.cmd run build
npm.cmd run test:e2e
```

The browser suite requires the actual FastAPI service and an installed Chrome browser. Set `PLAYWRIGHT_CHANNEL=msedge` to use Edge. Playwright verifies the live journey, responsive navigation, and unavailable API handling, and writes screenshots to `test-results/screenshots/`.

## Vercel

Configure the project root as `frontend`, use the Vite preset, and set `VITE_API_URL` to the HTTPS origin of the deployed FastAPI service. Build with `npm run build` and serve `dist`. The SPA rewrite in `vercel.json` supports direct route navigation and refresh. Add the exact Vercel application origin to FastAPI?s `ALLOWED_ORIGINS`, then rebuild the frontend when its API URL changes. The model artifacts and historical data live with the backend. Verify redistribution permissions before enabling public access.
