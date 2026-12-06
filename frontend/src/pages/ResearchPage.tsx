import { Hero } from "../components/layout/Hero";
import {
  Section,
  State,
  Stat,
  TableScroll,
  Dates,
} from "../components/common/Display";
import {
  NamedBars,
  ExplanationChart,
} from "../components/charts/ResearchCharts";
import {
  useClusterMetrics,
  useDataset,
  useMetrics,
  useModels,
} from "../hooks/queries";
import { dateLabel, number } from "../utils/formatting";
import type { Schema } from "../types";

function short(name: string, active: string) {
  if (name === active) return "Expanded LightGBM (active)";
  const labels: Record<string, string> = {
    ensemble: "Archived LightGBM–XGBoost blend",
    ewma: "EWMA",
    persistence: "Persistence",
    historical_median: "Historical median",
  };
  return labels[name] ?? name.split("/").slice(0, 3).join(" · ");
}

function MetricsTable({
  rows,
  active,
  label,
}: {
  rows: Schema["EvaluationRow"][];
  active: string;
  label: string;
}) {
  return (
    <TableScroll label={label}>
      <table>
        <thead>
          <tr>
            <th>Model</th>
            <th>N</th>
            <th>MAE (pp)</th>
            <th>RMSE (pp)</th>
            <th>MSE (pp²)</th>
            <th>Median error (pp)</th>
            <th>Bias (pp)</th>
            <th>R²</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.model}>
              <th scope="row">{short(row.model, active)}</th>
              <td>{row.n}</td>
              <td>{number(row.mae, 4)}</td>
              <td>{number(row.rmse, 4)}</td>
              <td>{number(row.mse, 4)}</td>
              <td>{number(row.median_absolute_error, 4)}</td>
              <td>{number(row.bias, 4)}</td>
              <td>{number(row.r2, 4)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableScroll>
  );
}

export default function ResearchPage() {
  const dataset = useDataset(),
    clusters = useClusterMetrics(),
    metrics = useMetrics(),
    models = useModels();
  const fit = clusters.data?.find(
    (row) => row.fit_snapshot && row.components === 2,
  );
  const later =
    clusters.data?.filter((row) => !row.fit_snapshot && row.components === 2) ??
    [];
  const evaluation =
    metrics.data?.evaluation.filter((row) => row.date === "overall") ?? [];
  const validation =
    metrics.data?.validation.filter((row) => row.date === "overall") ?? [];
  const active = metrics.data?.model ?? "";
  const monthly =
    metrics.data?.evaluation.filter(
      (row) => row.model === active && row.date !== "overall",
    ) ?? [];
  return (
    <>
      <Hero
        title="Methodology"
        description="Data, model design, evaluation and limitations behind MyMoneyIn."
        art="research"
      />
      <div className="wrap content">
        <Section title="Research objective">
          <p>
            Sri Lankan unit trusts can be difficult to compare across managers
            and categories. MyMoneyIn uses two independent models: a Gaussian
            mixture model describes historical behaviour, and a regression model
            estimates future variability of monthly NAV changes for eligible
            income funds.
          </p>
        </Section>
        <Section title="Dataset and preparation">
          <State
            loading={dataset.isPending}
            error={dataset.error}
            retry={() => void dataset.refetch()}
          />
          {dataset.data && (
            <>
              <div className="grid four">
                <Stat name="Panel rows" value={dataset.data.dimensions.rows} />
                <Stat name="Fund keys" value={dataset.data.fund_count} />
                <Stat name="Categories" value={dataset.data.category_count} />
                <Stat name="Managers" value={dataset.data.manager_count} />
              </div>
              <p>
                {dataset.data.methodology}{" "}
                <Dates
                  start={dataset.data.first_observation_date}
                  end={dataset.data.latest_observation_date}
                />
                .
              </p>
              <ul>
                {Object.entries(dataset.data.sources).map(([name, url]) => (
                  <li key={name}>
                    <a className="text-link" href={url}>
                      {name}
                    </a>
                  </li>
                ))}
              </ul>
              <p>
                Missing months:{" "}
                {dataset.data.missing_fund_months
                  .map((day) => dateLabel(day, true))
                  .join(", ") || "None"}
                . Reconstructed macro observations:{" "}
                {dataset.data.reconstructed_macro_months
                  .map((day) => dateLabel(day, true))
                  .join(", ") || "None"}
                .
              </p>
            </>
          )}
        </Section>
        <Section title="Clustering methodology">
          <p>
            Each fund contributes one row with its six-month mean monthly
            change, sample volatility and drawdown. A standard scaler is fitted
            on the training snapshot, and the two-component Gaussian mixture
            assigns membership probabilities to each eligible observation.
          </p>
          <State
            loading={clusters.isPending}
            error={clusters.error}
            retry={() => void clusters.refetch()}
          />
          {fit && (
            <div className="grid four">
              <Stat
                name="Fitted funds"
                value={fit.n}
                detail={dateLabel(fit.date)}
              />
              <Stat
                name="Fitted silhouette"
                value={number(fit.silhouette, 4)}
              />
              <Stat
                name="Davies–Bouldin"
                value={number(fit.davies_bouldin, 4)}
              />
              <Stat
                name="Calinski–Harabasz"
                value={number(fit.calinski_harabasz, 2)}
              />
            </div>
          )}
          <NamedBars
            title="Later snapshot silhouette scores"
            unit="Silhouette"
            rows={later.flatMap((row) =>
              row.silhouette == null
                ? []
                : [{ label: dateLabel(row.date), value: row.silhouette }],
            )}
          />
          <TableScroll label="GMM configuration results">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Evaluation type</th>
                  <th>Components</th>
                  <th>Funds</th>
                  <th>Silhouette</th>
                  <th>AIC</th>
                  <th>BIC</th>
                </tr>
              </thead>
              <tbody>
                {(clusters.data ?? []).map((row) => (
                  <tr key={row.date + row.components}>
                    <th scope="row">{dateLabel(row.date)}</th>
                    <td>{row.fit_snapshot ? "Fitted" : "Later assignment"}</td>
                    <td>{row.components}</td>
                    <td>{row.n}</td>
                    <td>{number(row.silhouette, 4)}</td>
                    <td>{number(row.aic)}</td>
                    <td>{number(row.bic)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
          <p>
            Names reflect median historical volatility. Membership describes an
            estimated similarity to a component.
          </p>
        </Section>
        <Section
          title="Volatility regression"
          description="A single non-annualized volatility value for the full future window, in percentage points of monthly NAV change."
        >
          <p>
            At month t, the predictor uses observed fund history and lagged
            macro variables. Month t+1 is a buffer. The target is the sample
            standard deviation of three simple NAV changes ending at t+2, t+3
            and t+4. Rows with labels not yet observable at each training cutoff
            are purged. Features and preprocessing are fitted using the
            available training observations.
          </p>
          <p>
            The research grid compared compact and expanded features, training
            populations, target transforms and time weighting. The archived
            ensemble uses two LightGBM components and one XGBoost component. The
            active model was selected using chronological validation RMSE before
            historical evaluation scores were compared.
          </p>
          <State loading={models.isPending} error={models.error} />
          {models.data && (
            <>
              <p className="notice">
                {models.data.selection} Model version{" "}
                {models.data.volatility.version}.
              </p>
              <details>
                <summary>Active model inputs</summary>
                <p>
                  {models.data.volatility.features
                    .map((item) => item.replaceAll("_", " "))
                    .join(", ")}
                  .
                </p>
              </details>
            </>
          )}
        </Section>
        <Section title="Evaluation and baseline comparison">
          <State
            loading={metrics.isPending}
            error={metrics.error}
            retry={() => void metrics.refetch()}
          />
          {metrics.data && (
            <>
              <h3>Chronological validation</h3>
              <MetricsTable
                label="Chronological validation metrics"
                rows={validation}
                active={active}
              />
              <h3>Historical evaluation</h3>
              <MetricsTable
                label="Historical evaluation metrics"
                rows={evaluation}
                active={active}
              />
              <NamedBars
                title="Historical RMSE comparison"
                unit="RMSE (pp)"
                rows={evaluation.map((row) => ({
                  label: short(row.model, active),
                  value: row.rmse,
                }))}
              />
              <h3>Performance by evaluation month</h3>
              <TableScroll label="Monthly active-model metrics">
                <table>
                  <thead>
                    <tr>
                      <th>Origin</th>
                      <th>Sample size</th>
                      <th>RMSE (pp)</th>
                      <th>R²</th>
                    </tr>
                  </thead>
                  <tbody>
                    {monthly.map((row) => (
                      <tr key={row.date}>
                        <th scope="row">{dateLabel(row.date.slice(0, 10))}</th>
                        <td>{row.n}</td>
                        <td>{number(row.rmse, 4)}</td>
                        <td>{number(row.r2, 4)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableScroll>
              <p>
                A negative R² means the prediction errors exceeded those from
                using the mean of observed targets for that evaluation group. It
                can vary strongly when the observed target spread is small.
              </p>
            </>
          )}
        </Section>
        <Section title="SHAP explanations">
          <p>
            Permutation SHAP explains the active model after reversing the log
            transform and clipping negative outputs. Global mean absolute values
            summarize influence on the release snapshot. Local signed values
            show what moved one forecast above or below the expected model
            output.
          </p>
          {metrics.data && (
            <>
              <NamedBars
                title="Global feature importance"
                unit="Mean absolute SHAP (pp)"
                rows={metrics.data.importance
                  .slice(0, 10)
                  .map((row) => ({
                    label: String(row.feature).replaceAll("_", " "),
                    value: Number(row.mean_abs_shap_pp),
                  }))}
              />
              <div className="card panel">
                <h3>Example local explanation</h3>
                <p>
                  Observation{" "}
                  {dateLabel(metrics.data.example_explanation.observation_date)}
                  .
                </p>
                <ExplanationChart
                  explanation={metrics.data.example_explanation}
                />
              </div>
            </>
          )}
        </Section>
        <Section title="Limitations">
          <ul>
            <li>
              Limited monthly history and small income-fund evaluation samples.
            </li>
            <li>
              Repeated fund observations and overlapping forecast windows reduce
              independence.
            </li>
            <li>
              Release timestamps, future economic shifts, portfolio holdings and
              dividend adjustments are incompletely observed.
            </li>
            <li>
              Historical results vary across months. There is no untouched
              independent future evaluation in this release.
            </li>
            <li>
              Statistical baselines can be stronger. Error patterns do not
              establish that unexpected market movements caused the errors.
            </li>
          </ul>
        </Section>
      </div>
    </>
  );
}
