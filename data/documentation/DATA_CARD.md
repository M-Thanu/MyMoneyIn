# MyMoneyIn data card

MyMoneyIn uses a custom panel assembled from monthly Sri Lankan secondary publications. Preparation extracted PDF and spreadsheet tables, standardized names and month-end dates, joined fund records to macro series and benchmarks by month, and calculated historical NAV lags and forward labels. The original archive preserves preparation files and intermediate datasets.

| Source | Observations |
| --- | --- |
| [UTASL Monthly Performance Reports](https://www.utasl.lk/performance-reports/) | Fund names, categories, managers, reported NAV, NAV per unit, unit holders, and benchmark rows |
| [CBSL Monthly Economic Indicators](https://www.cbsl.gov.lk/statistics/economic-indicators/monthly-indicators) | Inflation, indices, Treasury bill yields and exchange rate |
| [CBSL Monetary Sector](https://www.cbsl.gov.lk/en/statistics/statistical-tables/monetary-sector) | Policy rate series and regime changes |

The CBSL links are retained as recorded in the source package. Individual report names, pages and publication references are retained in the CSV tables and source manifest.

| Table | Coverage |
| --- | --- |
| Integrated fund panel | 2,717 rows ? 48 columns across 33 months, January 2024?October 2026 |
| Raw fund observations | 2,750 source records before panel processing |
| Macro observations | 46 months, January 2023?October 2026 |
| Benchmark observations | 66 rows covering two benchmark series across 33 months |
| Notebook input table | 1,923 eligible labelled rows before the chronological split |

The fund key identifies a fund across reports. Principal fields include its name, category, manager, month-end, NAV per unit, reported total NAV, unit holders, NAV lags and past percentage changes. Macroeconomic fields include CCPI and core CCPI, inflation rates, Treasury bill yields, policy indicators and monthly average USD/LKR. Separate dictionary files describe the fund and macro columns. Forward NAV and target fields are present in the research tables and are excluded by explicit inference and public-response allowlists.

January 2025 fund records are absent from the package. August 2025 macro data were reconstructed using later comparisons. Its rows are excluded from prediction and explanation backgrounds. The three September 2025 macro month-on-month features that depend on that reconstruction are blank in model inputs. The market API retains the provenance flags and displays those historical values with a note about the reconstruction. The policy proxy uses the corridor midpoint before the OPR regime and OPR thereafter.

The regression label is the percentage change between month-end NAV per unit at t+1 and t+2. The classification label is one when the change is ?2% or lower. The chronological split excludes training labels whose end dates overlap the held-out period. Earlier lags remain missing where source observations are unavailable.

Fund identities and active status, PDF extraction, report release dates, potential spreadsheet revisions and dividend adjustments require further verification. The historical exercise is retrospective. Release dates would be needed to establish point-in-time data availability. Verify permissions before redistributing source extracts or the integrated dataset. Dataset documentation and reconstruction scripts: [https://github.com/M-Thanu/MyMoneyIn-Dataset](https://github.com/M-Thanu/MyMoneyIn-Dataset).
