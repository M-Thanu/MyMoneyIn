"""Fund snapshot profiling independent of the volatility estimators."""

import pandas as pd
from sklearn.metrics import (
    calinski_harabasz_score,
    davies_bouldin_score,
    silhouette_score,
)
from sklearn.mixture import GaussianMixture
from sklearn.preprocessing import StandardScaler
from threadpoolctl import threadpool_limits

from .features import CONFIG, PROFILE_FEATURES


def snapshot(history, date):
    date = pd.Timestamp(date)
    rows = history.loc[history.date.eq(date) & history.nav_per_unit.notna()]
    return rows.dropna(subset=PROFILE_FEATURES).sort_values("fund_key")


def assignments(model, scaler, rows):
    values = scaler.transform(rows[PROFILE_FEATURES])
    return model.predict(values), model.predict_proba(values)


def quality(model, values):
    labels = model.predict(values)
    scores = {"aic": model.aic(values), "bic": model.bic(values)}
    if 1 < len(set(labels)) < len(labels):
        scores.update(
            silhouette=silhouette_score(values, labels),
            davies_bouldin=davies_bouldin_score(values, labels),
            calinski_harabasz=calinski_harabasz_score(values, labels),
        )
    return scores


def fit_profiles(history):
    cfg = CONFIG["gmm"]
    train = snapshot(history, cfg["fit_date"])
    scaler = StandardScaler().fit(train[PROFILE_FEATURES])
    values = scaler.transform(train[PROFILE_FEATURES])
    models, metrics, transitions, all_assignments = {}, [], [], []
    dates = [cfg["fit_date"], *cfg["validation_dates"]]
    with threadpool_limits(limits=1):
        for size in cfg["components"]:
            gmm = GaussianMixture(
                n_components=size,
                covariance_type=cfg["covariance"],
                n_init=cfg["n_init"],
                reg_covar=cfg["reg_covar"],
                random_state=CONFIG["seed"],
            ).fit(values)
            models[size] = gmm
            for date in dates:
                rows = snapshot(history, date)
                if len(rows) > size:
                    scores = quality(gmm, scaler.transform(rows[PROFILE_FEATURES]))
                    metrics.append(
                        {
                            "date": date,
                            "fit_snapshot": date == cfg["fit_date"],
                            "components": size,
                            "n": len(rows),
                            **scores,
                        }
                    )
        model = models[cfg["selected"]]
        fitted_labels = model.predict(values)
        if not model.converged_ or len(set(fitted_labels)) != cfg["selected"]:
            raise ValueError(
                "Selected GMM failed convergence or has an empty assigned component."
            )
        fitted = train.assign(cluster=fitted_labels)
        medians = fitted.groupby("cluster").volatility_6m.median().sort_values()
        mapping = {
            int(medians.index[0]): "Lower historical volatility",
            int(medians.index[-1]): "Higher historical volatility",
        }
        for seed in range(CONFIG["seed"] + 1, CONFIG["seed"] + 6):
            from sklearn.metrics import adjusted_rand_score

            replica = GaussianMixture(
                n_components=model.n_components,
                covariance_type=cfg["covariance"],
                n_init=cfg["n_init"],
                reg_covar=cfg["reg_covar"],
                random_state=seed,
            ).fit(values)
            transitions.append(
                {
                    "kind": "initialization",
                    "date": cfg["fit_date"],
                    "seed": seed,
                    "n": len(train),
                    "score": adjusted_rand_score(
                        fitted_labels, replica.predict(values)
                    ),
                }
            )
        previous = None
        for date in dates:
            rows = snapshot(history, date)
            if rows.empty:
                continue
            labels, probabilities = assignments(model, scaler, rows)
            result = rows[
                [
                    "fund_key",
                    "date",
                    "fund_category",
                    "management_company",
                    *PROFILE_FEATURES,
                ]
            ].copy()
            result["cluster"] = labels
            result["cluster_name"] = result.cluster.map(mapping)
            result["max_probability"] = probabilities.max(axis=1)
            for component in range(model.n_components):
                result[f"probability_{component}"] = probabilities[:, component]
            all_assignments.append(result)
            current = result.set_index("fund_key").cluster
            if previous is not None:
                common = current.index.intersection(previous.index)
                if len(common):
                    transitions.append(
                        {
                            "kind": "same_assignment_as_prior_snapshot",
                            "date": date,
                            "n": len(common),
                            "score": float(
                                (current.loc[common] == previous.loc[common]).mean()
                            ),
                        }
                    )
            previous = current
    profiles = {}
    for component, rows in fitted.groupby("cluster"):
        profiles[int(component)] = {
            "name": mapping[int(component)],
            "size": len(rows),
            "medians": rows[PROFILE_FEATURES].median().to_dict(),
            "categories": rows.fund_category.value_counts().to_dict(),
            "managers": rows.management_company.value_counts().to_dict(),
        }
    return (
        model,
        scaler,
        mapping,
        profiles,
        pd.DataFrame(metrics),
        pd.DataFrame(transitions),
        pd.concat(all_assignments),
    )
