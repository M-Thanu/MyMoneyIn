# MyMoneyIn frontend

The React and TypeScript application uses React Router, TanStack Query, Recharts and Vite. It reads historical and research values from FastAPI.

```powershell
npm ci
npm run dev
```

Run these commands from `frontend/`. Copy `.env.example` to `.env.local` to set a custom `VITE_API_URL`. The backend should allow the frontend origin through `ALLOWED_ORIGINS`.

| Route | Page |
| --- | --- |
| `/` | Home, interactive GMM scatter, peers and market snapshot |
| `/funds` | Discover Funds dashboard with charts, cards, table and filters |
| `/intelligence` | Eligible income-fund forecast selector |
| `/intelligence/:fundId?date=YYYY-MM-DD` | LightGBM forecast, EWMA, SHAP waterfall and print-to-PDF |
| `/funds/:fundId` | Individual historical fund details |
| `/behaviour` | Historical profiling research detail |
| `/volatility` | Direct link to the forecast workflow |
| `/compare` | Aligned historical and supported forecast comparisons |
| `/market` | Market Insights |
| `/methodology` | Behind the Intelligence, linked from the footer |

```powershell
npm run types:api
npm run typecheck
npm run lint
npm test
npm run build
npm run test:e2e
```

Regenerate the API types while FastAPI is running on port 8000. Browser tests require Chrome (or a compatible installed Playwright channel set through `PLAYWRIGHT_CHANNEL`) and an API with authorized research artifacts and data. Tests write screenshots to `test-results/screenshots/`. Vercel uses `dist/` as the output and the provided route rewrite for deep links.

The Azure Static Web Apps build also uses `dist/`. Vite copies `public/staticwebapp.config.json` into that directory for deep-link routing. Set `VITE_API_URL` to the approved HTTPS API origin before building.
