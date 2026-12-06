"""Save research figures from observed data and verified model outputs."""

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from sklearn.decomposition import PCA
from sklearn.preprocessing import StandardScaler

from .features import CATEGORY, ORIGINAL, PROFILE_FEATURES
from .regression import BASELINES, TARGET

GREEN = "#285b45"
GOLD = "#b88a36"


def make_figures(
    folder,
    panel,
    frame,
    memberships,
    gm,
    stability,
    tests,
    metrics,
    vp_metrics,
    selections,
    importance,
    names,
    shap_values,
    local,
):
    def chart(name, title, xlabel, ylabel, draw):
        fig, ax = plt.subplots(figsize=(8, 4.5), layout="constrained")
        draw(ax)
        ax.set(title=title, xlabel=xlabel, ylabel=ylabel)
        ax.grid(axis="y", alpha=0.22)
        fig.savefig(folder / f"{name}.png", dpi=220)
        plt.close(fig)

    def hist(values, name, title, unit):
        chart(
            name,
            title,
            unit,
            "Observations",
            lambda ax: ax.hist(values.dropna(), bins=35, color=GREEN),
        )

    chart(
        "coverage",
        "Historical fund coverage",
        "Observation month",
        "Fund observations",
        lambda ax: panel.groupby("date").size().plot(ax=ax, color=GREEN),
    )
    chart(
        "categories",
        "Historical category counts",
        "Fund-month observations",
        "Category",
        lambda ax: panel.fund_category.value_counts().plot.barh(ax=ax, color=GREEN),
    )
    chart(
        "missingness",
        "Missing observed panel fields",
        "Blank cells",
        "Field",
        lambda ax: panel.isna()
        .sum()
        .loc[lambda x: x.gt(0)]
        .plot.barh(ax=ax, color=GOLD),
    )
    hist(
        frame.return_1m,
        "monthly_returns",
        "Observed one-month NAV changes",
        "NAV change (%)",
    )
    hist(
        frame.volatility_3m,
        "historical_volatility",
        "Historical three-month volatility",
        "Volatility (pp)",
    )
    hist(
        frame.loc[frame.fund_category.eq(CATEGORY), TARGET],
        "income_target",
        "Observed income-fund future volatility",
        "Volatility (pp)",
    )
    chart(
        "macro_trends",
        "Lagged inflation and 91-day bill yield",
        "Forecast origin",
        "Rate (%)",
        lambda ax: frame.drop_duplicates("date")
        .set_index("date")
        .sort_index()[["ccpi_yoy_pct", "tbill_91d_pct"]]
        .plot(ax=ax),
    )
    corr = frame[ORIGINAL[1:]].corr()

    def heatmap(ax):
        image = ax.imshow(corr, vmin=-1, vmax=1, cmap="RdBu_r", aspect="auto")
        ax.set_xticks(range(len(corr)), corr.columns, rotation=90, fontsize=6)
        ax.set_yticks(range(len(corr)), corr.columns, fontsize=6)
        ax.figure.colorbar(image, ax=ax, label="Pearson correlation")

    chart(
        "correlation",
        "Historical original-feature correlations",
        "Feature",
        "Feature",
        heatmap,
    )
    initial = gm.loc[gm.fit_snapshot, "date"].iloc[0]
    fitted = memberships.loc[memberships.date.eq(initial)]
    projection = PCA(n_components=2).fit_transform(
        StandardScaler().fit_transform(fitted[PROFILE_FEATURES])
    )

    def scatter(ax):
        for cluster in fitted.cluster_name.unique():
            mask = fitted.cluster_name.eq(cluster)
            ax.scatter(
                projection[mask, 0], projection[mask, 1], label=cluster, alpha=0.7
            )
        ax.legend()

    chart(
        "cluster_pca",
        "GMM fitted snapshot in two PCA dimensions",
        "PC1",
        "PC2",
        scatter,
    )
    chart(
        "cluster_sizes",
        "Fitted snapshot cluster sizes",
        "Cluster",
        "Funds",
        lambda ax: fitted.cluster_name.value_counts().plot.bar(
            ax=ax, color=[GREEN, GOLD], rot=0
        ),
    )
    chart(
        "cluster_profiles",
        "Fitted cluster behaviour medians",
        "Feature",
        "Percentage or percentage points",
        lambda ax: fitted.groupby("cluster_name")[PROFILE_FEATURES]
        .median()
        .T.plot.bar(ax=ax, rot=0),
    )
    chart(
        "cluster_categories",
        "Fund categories by fitted cluster",
        "Funds",
        "Category",
        lambda ax: pd.crosstab(fitted.fund_category, fitted.cluster_name).plot.barh(
            ax=ax, stacked=True
        ),
    )
    chart(
        "cluster_boxplot",
        "Historical volatility across fitted clusters",
        "Cluster",
        "Volatility (pp)",
        lambda ax: fitted.boxplot(column="volatility_6m", by="cluster_name", ax=ax),
    )
    hist(
        fitted.max_probability,
        "cluster_probability",
        "Maximum fitted membership probability",
        "Probability",
    )
    chart(
        "cluster_metrics",
        "GMM silhouette across dates and component counts",
        "Snapshot date",
        "Silhouette",
        lambda ax: gm.pivot(
            index="date", columns="components", values="silhouette"
        ).plot(ax=ax, marker="o", rot=30),
    )
    chart(
        "cluster_stability",
        "Assignment agreement on consecutive snapshots",
        "Snapshot date",
        "Share unchanged",
        lambda ax: stability.loc[stability.kind.eq("same_assignment_as_prior_snapshot")]
        .set_index("date")
        .score.plot.bar(ax=ax, color=GREEN, rot=30),
    )

    def actual_scatter(ax):
        ax.scatter(tests[TARGET], tests.ensemble, alpha=0.6, color=GREEN)
        high = max(tests[TARGET].max(), tests.ensemble.max())
        ax.plot(
            [0, high], [0, high], linestyle="--", color=GOLD, label="Exact prediction"
        )
        ax.legend()

    chart(
        "actual_vs_predicted",
        "Holdout actual versus predicted volatility",
        "Actual (pp)",
        "Predicted (pp)",
        actual_scatter,
    )
    chart(
        "actual_predicted_over_time",
        "Holdout median actual and predicted volatility",
        "Origin",
        "Volatility (pp)",
        lambda ax: tests.groupby("date")[[TARGET, "ensemble"]]
        .median()
        .rename(columns={TARGET: "Actual", "ensemble": "Ensemble"})
        .plot(ax=ax, marker="o"),
    )
    hist(
        tests.error,
        "residuals",
        "Holdout residuals (predicted minus actual)",
        "Residual (pp)",
    )
    hist(
        tests.abs_error,
        "absolute_error",
        "Holdout absolute errors",
        "Absolute error (pp)",
    )
    chart(
        "residual_vs_prediction",
        "Holdout residual versus predicted volatility",
        "Predicted (pp)",
        "Residual (pp)",
        lambda ax: ax.scatter(tests.ensemble, tests.error, alpha=0.58, color=GREEN),
    )
    monthly = metrics.loc[
        metrics.date.ne("overall") & metrics.model.isin(("ensemble", *BASELINES))
    ]
    chart(
        "monthly_rmse",
        "Monthly historical evaluation RMSE",
        "Origin",
        "RMSE (pp)",
        lambda ax: monthly.pivot(index="date", columns="model", values="rmse").plot(
            ax=ax, marker="o", rot=30
        ),
    )
    overall = metrics.loc[metrics.date.eq("overall")].set_index("model")
    chart(
        "model_comparison",
        "Overall historical model and baseline RMSE",
        "RMSE (pp)",
        "Model",
        lambda ax: overall.rmse.sort_values(ascending=False).plot.barh(
            ax=ax, color=GREEN
        ),
    )
    two = pd.Series(
        {
            "Validation": vp_metrics.loc[
                vp_metrics.date.eq("overall") & vp_metrics.model.eq("ensemble"), "rmse"
            ].iloc[0],
            "Historical evaluation": overall.loc["ensemble", "rmse"],
        }
    )
    chart(
        "validation_vs_holdout",
        "Ensemble performance across distinct evaluation intervals",
        "Interval",
        "RMSE (pp)",
        lambda ax: two.plot.bar(ax=ax, color=[GREEN, GOLD], rot=0),
    )
    chart(
        "shap_importance",
        "Release snapshot mean absolute SHAP",
        "Mean absolute contribution (pp)",
        "Feature",
        lambda ax: importance.head(10).sort_values().plot.barh(ax=ax, color=GREEN),
    )
    top = list(importance.head(10).index)

    def beeswarm(ax):
        for i, name in enumerate(reversed(top)):
            column = names.index(name)
            x = shap_values[:, column]
            observed = pd.to_numeric(selections[name], errors="coerce").to_numpy()
            jitter = np.linspace(-0.23, 0.23, len(x))[
                np.argsort(np.argsort(x, kind="stable"), kind="stable")
            ]
            if np.isfinite(observed).any():
                scale = pd.Series(observed).rank(pct=True).fillna(0.5)
                ax.scatter(
                    x, i + jitter, c=scale, cmap="coolwarm", vmin=0, vmax=1, alpha=0.73
                )
            else:
                ax.scatter(x, i + jitter, c=GREEN, alpha=0.73)
        ax.set_yticks(range(len(top)), list(reversed(top)))
        ax.axvline(0, color="grey", linewidth=1)

    chart(
        "shap_beeswarm",
        "Signed SHAP distribution; colour shows numeric feature rank",
        "Volatility contribution (pp)",
        "Feature",
        beeswarm,
    )
    for name in [c for c in importance.index if c != "management_company"][:3]:
        chart(
            f"shap_dependence_{name}",
            f"SHAP dependence: {name}",
            f"{name} (source units)",
            "Volatility contribution (pp)",
            lambda ax: ax.scatter(
                selections[name], shap_values[:, names.index(name)], color=GREEN
            ),
        )

    def waterfall(ax):
        contributions = local["contributions"]
        selected = contributions[:9]
        labels = [item["label"] for item in selected] + ["Other features"]
        changes = [item["contribution_pp"] for item in selected]
        changes.append(sum(item["contribution_pp"] for item in contributions[9:]))
        starts = local["expected_value_pp"] + np.r_[0, np.cumsum(changes[:-1])]
        ax.barh(
            labels,
            changes,
            left=starts,
            color=[GREEN if c >= 0 else GOLD for c in changes],
        )
        ax.axvline(
            local["expected_value_pp"], color="grey", linestyle=":", label="Expected"
        )
        ax.axvline(
            local["prediction_pp"], color="black", linestyle="--", label="Prediction"
        )
        ax.invert_yaxis()
        ax.legend()

    chart(
        "shap_waterfall",
        "Local volatility prediction contributions",
        "Volatility (pp)",
        "Feature",
        waterfall,
    )
