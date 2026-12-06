"""Generate and execute the final research notebook using the local Python kernel."""

import argparse

import nbformat as nbf
from nbclient import NotebookClient

from .features import ROOT

SETUP = """
from pathlib import Path
import os, sys
from importlib.metadata import version
from IPython.display import Image, display
root = next(p for p in (Path.cwd(), *Path.cwd().parents) if (p / "ml_research/config.json").is_file())
if str(root) not in sys.path:
    sys.path.insert(0, str(root))
os.environ.setdefault("OMP_NUM_THREADS", "1")
import json
import pandas as pd
from ml_research.features import CATEGORY, CONFIG, EXPANDED, ORIGINAL, prepare
from ml_research.clustering import snapshot
from ml_research.inference import forecast_volatility, profile_fund
from ml_research.regression import BASELINES, TARGET, grid, split
from ml_research.run import archive_legacy, run_research, verify
data = Path(os.environ.get("MYMONEYIN_RESEARCH_DATA", root / "data"))
out = Path(os.environ.get("MYMONEYIN_RESEARCH_OUTPUT", root / "artifacts/behaviour_volatility"))
def table(name):
    return pd.read_csv(out / name)
def info(name):
    return json.loads((out / name).read_text(encoding="utf-8"))
def figure(name):
    display(Image(filename=out / "figures" / (name + ".png"), width=720))
"""

SECTIONS = [
    (
        "Project Introduction",
        "MyMoneyIn studies historical Sri Lankan unit trust observations.",
        'print("MyMoneyIn | Understand the Past. Anticipate Future Fluctuations.")',
        "The application uses monthly NAV observations. The new estimators are isolated from the existing production API.",
    ),
    (
        "Problem Statement",
        "Fund histories and changing domestic economic conditions complicate comparisons.",
        'print("Observed history -> behavioural profiles; earlier observations -> future volatility estimates")',
        "The prediction task describes variation in monthly NAV changes. It provides no estimate of investment gains or suitability.",
    ),
    (
        "Research Aim and Objectives",
        "Evaluate descriptive grouping and out-of-time prediction independently.",
        'print({"profiling": "eligible categories", "forecasting": "open-ended income funds"})',
        "The historical profile and forecast have separate training and inference paths.",
    ),
    (
        "Proposed Machine Learning Solution",
        "Use GMM for historical profiles and boosted regressors for volatility.",
        'print(["GaussianMixture", "LightGBM original", "XGBoost time decay", "LightGBM expanded"])',
        "No profile feature, membership or probability enters the volatility pipeline.",
    ),
    (
        "Dataset Collection and Sources",
        "Read the authorized integrated UTASL and CBSL historical extracts.",
        'print("UTASL monthly performance reports and CBSL monthly economic indicators; see source references below.")',
        "Month-end labels indicate observation periods. Verified release dates, fund distributions and revisions are unavailable.",
    ),
    (
        "Environment Setup",
        "Load the pinned local research package and identify configurable inputs.",
        SETUP
        + '\nprint({k: version(k) for k in ("numpy","pandas","scikit-learn","lightgbm","xgboost","shap")})',
        "The notebook uses the workspace interpreter and local data. The active serving requirements remain separate.",
    ),
    (
        "Dataset Loading and Understanding",
        "Verify dataset coverage before deriving rolling observations.",
        'panel, history, features, quality = prepare(data)\ndisplay({k: quality[k] for k in ["rows","funds","months","categories","managers","start","end"]})',
        "The panel counts fund-months. Repeated economic values within a month do not imply independent economic observations.",
    ),
    (
        "Exploratory Data Analysis",
        "Inspect observations, gaps and category representation.",
        'display(panel.groupby("fund_category").fund_key.agg(["nunique","size"]))\ndisplay(panel.groupby("date").size().describe())',
        "Longer fund histories contribute more rows. GMM fits a single snapshot so those histories do not enter as repeated samples.",
    ),
    (
        "Data Cleaning and Preprocessing",
        "Check calendar continuity, reconstructed inputs and abnormal observed outcomes.",
        'display({k: quality[k] for k in ["missing_months","invalid_nav_rows","reconstructed_panel_rows","abnormal_abs_monthly_return_over_20_pct","funds_last_seen_before_panel_end"]})\ndisplay(panel.isna().sum().loc[lambda s: s.gt(0)])',
        "The January gap breaks adjacent returns. A fund last seen before the archive end is not confirmed discontinued. Large moves are flagged and retained.",
    ),
    (
        "Financial Feature Engineering",
        "Construct historical fund features and lagged economic features.",
        'display(features[["return_1m","volatility_3m","volatility_6m","volatility_12m","ewma_volatility","drawdown_6m","net_flow_ratio_pct"]].describe().round(3))',
        "Volatility requires complete adjacent returns. Raw flow information is too sparse for the model and is retained for inspection only.",
    ),
    (
        "Quartile and Percentile Analysis",
        "Describe the distributions without using discretization to improve the test result.",
        'early,_ = split(features, CONFIG["regression"]["validation_dates"][0])\nq = early[["return_1m","volatility_3m","volatility_6m",TARGET]].quantile([.05,.25,.5,.75,.95])\ndisplay(q, q.loc[.75] - q.loc[.25])',
        "Percentiles are descriptive. Prediction features remain on their documented continuous scales.",
    ),
    (
        "Feature Selection and Correlation Analysis",
        "Compare the compact predictor set and expanded historical variants.",
        'display(early[[c for c in EXPANDED if c != "management_company"]].isna().mean().nlargest(10))\ndisplay(early[["return_1m","volatility_3m","ewma_volatility",TARGET]].corr())',
        "Related volatility estimators overlap. The original-versus-expanded grid tests whether the additional features help rather than choosing them from the evaluation months.",
    ),
    (
        "GMM Clustering Methodology",
        "Fit a scaled GMM on one eligible row per fund on the configured historical date.",
        'display(CONFIG["gmm"])\nfit_snapshot = snapshot(history, CONFIG["gmm"]["fit_date"])\nprint("Complete profiles:", len(fit_snapshot))',
        "Six consecutive monthly returns support mean return, sample volatility and maximum drawdown. The original experiment files were unavailable.",
    ),
    (
        "Cluster Configuration Evaluation",
        "Compare two through five components on the same historical snapshot and later snapshots.",
        'archive_legacy()\nif not (out / "manifest.json").is_file():\n    run_research(data, out)\nassert verify(out)\ncluster_metrics = table("clustering/metrics.csv")\ndisplay(cluster_metrics.round(4))\nfigure("cluster_metrics")',
        "In-snapshot fit and later assignment scores are reported separately. The two-component research requirement is retained even if another size leads a metric.",
    ),
    (
        "Final GMM Training",
        "Inspect the fitted model configuration and parameter record.",
        'gmm = info("clustering/metadata.json")\ndisplay(gmm["hyperparameters"])\nfigure("cluster_pca")',
        "The PCA axes are a visualization of the three historical features. GMM predictions use the scaled three-dimensional input.",
    ),
    (
        "Cluster Profiling and Interpretation",
        "Interpret historical behaviours using fitted median volatility and other measurements.",
        'profiles = info("clustering/cluster_profiles.json")\ndisplay(pd.DataFrame(profiles).T[["name","size","medians"]])\ndisplay(table("clustering/stability.csv"))\nfigure("cluster_profiles")',
        "The profile names describe relative historical dispersion. Later agreement is computed on common funds assigned by the fixed model.",
    ),
    (
        "Volatility Regression Target Preparation",
        "Use the sample standard deviation of returns ending t+2, t+3 and t+4.",
        'display(features.loc[features.fund_category.eq(CATEGORY), TARGET].describe())\nfigure("income_target")',
        "The sample needs NAV at t+1 through t+4. The output is monthly-change volatility in percentage points with no annualization.",
    ),
    (
        "Chronological Splitting and Leakage Prevention",
        "Apply availability delays and purge labels unavailable at the forecast origin.",
        'meta = info("regression/metadata.json")\ndisplay(meta["splits"])\nassert all(x["latest_observable_training_label"] < x["date"] for group in ("validation","evaluation") for x in meta["splits"][group])',
        "The November 2025 target ends in March 2026 and cannot be used for December or January selection. Empty March and April 2025 validation origins were excluded by calendar eligibility before scoring.",
    ),
    (
        "Statistical Baseline Models",
        "Compare the forecast with persistence, training median and historical EWMA.",
        'metrics = table("regression/metrics.csv")\noverall = metrics.loc[metrics.date.eq("overall")].set_index("model")\ndisplay(overall.loc[list(BASELINES)].round(4))',
        "All baseline errors use the same income fund rows and the same observed volatility target.",
    ),
    (
        "Advanced Regression Models",
        "Inspect the single-estimator algorithms and their evaluation.",
        'display(overall.loc[~overall.index.isin([*BASELINES,"ensemble"])].round(4))',
        "CatBoost is a research comparator. The exported forecast uses only LightGBM and XGBoost.",
    ),
    (
        "Hyperparameter Tuning",
        "Evaluate a finite predefined grid without selecting against evaluation results.",
        'validation = table("regression/validation_results.csv")\nvo = validation.loc[validation.date.eq("overall")].set_index("model").sort_values("rmse")\nprint("Candidates:", len(grid()))\ndisplay(vo.head(10).round(4))',
        "This reconstruction varies population, predictor set, target transform and weighting at a fixed tree budget. It does not claim exact reproduction of the missing grid.",
    ),
    (
        "Ensemble Learning and Model Selection",
        "Choose each required component by chronological validation RMSE.",
        'display(pd.DataFrame(meta["components"])[["name","weight"]])\nprint("Best individual candidate on validation:", meta["strongest_validation_individual"])',
        "Each component applies its own preprocessing, inverse transform and clipping before the fixed equal-weight combination.",
    ),
    (
        "Regression Evaluation and Baseline Comparison",
        "Assess the frozen policy at historically examined evaluation dates.",
        'display(overall.round(4))\ndisplay(metrics.loc[metrics.model.eq("ensemble")].round(4))\nfigure("actual_vs_predicted")\nfigure("validation_vs_holdout")',
        "These are chronological historical results. They come from already examined periods and do not establish untouched generalization.",
    ),
    (
        "Error Analysis and Temporal Generalization",
        "Inspect errors, low target variance and association with observed predictors.",
        'display(table("regression/largest_errors.csv").head())\ndisplay(table("regression/error_correlations.csv").round(3))\nfigure("residual_vs_prediction")',
        "Monthly R-squared is sensitive to target spread. Correlations with shifts in economic features are descriptive and do not establish a cause for errors.",
    ),
    (
        "SHAP Explainability",
        "Explain the full served ensemble after all output transformations.",
        'display(table("explainability/global_feature_importance.csv").head(10))\nlocal = info("explainability/example_local.json")\nprint("Maximum additivity error:", info("explainability/explanation_config.json")["max_reconstruction_error"])\nfigure("shap_beeswarm")\nfigure("shap_waterfall")',
        "The signed contributions explain changes from a training-background expectation in predicted percentage points. They do not identify economic causes.",
    ),
    (
        "Final Model Selection",
        "Compare the retained research ensemble with stronger alternatives.",
        'print("Validation ensemble RMSE:", vo.loc["ensemble","rmse"])\nprint("Historical evaluation RMSE:", overall.loc["ensemble","rmse"])\nprint("Historical improvement over EWMA (%):", overall.loc["ensemble","rmse_improvement_vs_ewma_pct"])',
        "Any change to the requested ensemble requires review. If EWMA is stronger, predictive value beyond the statistical baseline remains unestablished on these periods.",
    ),
    (
        "Model Artifact Export",
        "Verify the model, schema, figures and result files in the versioned export.",
        'print("Verified files:", verify(out))\ndisplay(info("manifest.json")["inputs"])',
        "Artifact manifests reference the source snapshots. Deployment activation is a later phase.",
    ),
    (
        "Model Inference Demonstration",
        "Load the independent exported estimators and score real, eligible observations.",
        'cohort = snapshot(history, CONFIG["gmm"]["fit_date"])\np = profile_fund(data, out, cohort.fund_key.iloc[0], CONFIG["gmm"]["fit_date"])\nf = forecast_volatility(data, out, local["fund_id"], meta["release_origin"])\ndisplay({k: p[k] for k in ("fund_id","cluster_name","membership_probabilities")})\ndisplay({k: f[k] for k in ("fund_id","forecast_start","forecast_end","predicted_volatility_pp")})',
        "The demonstration constructs inputs through the requested month. Future target observations are unnecessary for inference.",
    ),
    (
        "Research Findings and Limitations",
        "Summarize sample constraints and missing publication information.",
        'print("Eligible labelled income rows:", quality["income_labelled_rows"])\nprint("Earlier benchmarks cannot be independently reproduced without original scripts.")\nprint("No independent later completed forecast window in the available archive.")',
        "Limited time coverage, common macro observations, overlapping evaluation windows, and source release assumptions limit the evidence.",
    ),
    (
        "Conclusion and Future Improvements",
        "Assess the research package before planning backend migration.",
        'print("Research artifact inputs and outputs are verified. Backend approval is a separate decision.")\nfigure("model_comparison")',
        "The next stage needs approval of the experimental findings, compatible runtime versions and verified source access before integration.",
    ),
]


def make_notebook():
    cells = []
    for index, (title, intro, code, interpretation) in enumerate(SECTIONS, 1):
        cells.append(
            nbf.v4.new_markdown_cell(
                f"## {index}. {title}\n\n### Introduction and Objectives\n{intro}\n\n### Implementation"
            )
        )
        cells.append(nbf.v4.new_code_cell(code.strip()))
        cells.append(nbf.v4.new_markdown_cell(f"### Interpretation\n{interpretation}"))
    cells.append(
        nbf.v4.new_markdown_cell(
            "### Source references\n"
            "- [UTASL Monthly Performance Reports](https://www.utasl.lk/performance-reports/)\n"
            "- [CBSL Monthly Economic Indicators](https://www.cbsl.gov.lk/statistics/economic-indicators/monthly-indicators)\n"
            "- [CBSL Monetary Sector](https://www.cbsl.gov.lk/en/statistics/statistical-tables/monetary-sector)\n"
            "- [Scikit-learn mixture models](https://scikit-learn.org/stable/modules/mixture.html)\n"
            "- [LightGBM](https://lightgbm.readthedocs.io/), [XGBoost](https://xgboost.readthedocs.io/) and [SHAP](https://shap.readthedocs.io/)"
        )
    )
    return nbf.v4.new_notebook(
        cells=cells,
        metadata={
            "kernelspec": {
                "display_name": "Python 3",
                "language": "python",
                "name": "python3",
            },
        },
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--execute", action="store_true")
    args = parser.parse_args()
    notebook = make_notebook()
    if args.execute:
        NotebookClient(
            notebook,
            timeout=900,
            kernel_name="python3",
            resources={"metadata": {"path": str(ROOT)}},
        ).execute()
    else:
        raise SystemExit("Pass --execute to generate the evaluated notebook.")
    path = ROOT / "MyMoneyIn_Final_ML_Research.ipynb"
    nbf.write(notebook, path)
    print(f"{len(SECTIONS)} sections executed and saved to {path.name}")


if __name__ == "__main__":
    main()
