import { Link } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  BrainCircuit,
  Database,
  FileText,
  Layers3,
  Workflow,
} from "lucide-react";
import { useDataset, useMetrics, useModels } from "../hooks/queries";
import { Hero } from "../components/layout/Hero";
import { Dates, Section, Stat, State } from "../components/common/Display";
import { Evaluation } from "../components/research/Evaluation";
import { dateLabel, label, number } from "../utils/formatting";
const construction = [
  "Collect",
  "Extract",
  "Standardize",
  "Integrate",
  "Engineer features",
  "Prepare model inputs",
];
const architecture = [
  "Fund history and macroeconomic features",
  "Fitted preprocessing",
  "Regression and classification pipelines",
  "Forecast outputs and local SHAP",
];
function Flow({ stages }: { stages: string[] }) {
  return (
    <ol className="process flow">
      {stages.map((stage) => (
        <li key={stage}>
          <Workflow size={18} />
          <strong>{stage}</strong>
        </li>
      ))}
    </ol>
  );
}
export default function ResearchPage() {
  const data = useDataset(),
    models = useModels(),
    metrics = useMetrics();
  return (
    <>
      <Hero
        title="Behind the Intelligence"
        art="research"
        description="The dataset, models and evidence behind MyMoneyIn's Sri Lankan unit trust research."
      />
      <div className="wrap content">
        <Section title="Explainable Dual-Ensemble Machine Learning for Unit Trust Performance and Downside Risk Forecasting in Sri Lanka">
          <div className="card panel research-intro">
            <BrainCircuit size={35} />
            <div>
              <p>
                Past NAV changes describe what happened. MyMoneyIn tests whether
                historical fund records and macroeconomic observations contain
                information about later NAV changes. Machine learning was
                selected to test nonlinear relationships and compare them
                against conventional and naive baselines.
              </p>
              <p>
                The original MyMoney project used an expert system to guide
                investment suitability. MyMoneyIn is a data-driven forecasting
                research project.
              </p>
            </div>
          </div>
        </Section>
        <Section
          title="Dataset construction"
          description="The research combines monthly reports and statistical tables from Sri Lankan financial institutions into a custom fund panel."
        >
          <Flow stages={construction} />
          <State
            loading={data.isPending}
            error={data.error}
            retry={() => data.refetch()}
          />
          {data.data && (
            <>
              <p>{data.data.methodology}</p>
              <div className="grid three">
                {Object.entries(data.data.sources).map(([name, url]) => (
                  <a
                    className="card panel source-card"
                    key={name}
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <span className="icon-badge">
                      <FileText size={18} />
                    </span>
                    <strong>{name}</strong>
                    <ArrowUpRight size={18} />
                  </a>
                ))}
              </div>
              <div className="grid four research-stats">
                <Stat name="Fund identities" value={data.data.fund_count} />
                <Stat
                  name="Fund observation months"
                  value={data.data.observation_months}
                />
                <Stat
                  name="Integrated fund records"
                  value={number(data.data.dimensions.rows, 0)}
                />
                <Stat
                  name="Model inputs"
                  value={models.data?.features.length ?? "—"}
                />
              </div>
              <div className="count-strip">
                <span>
                  <Database size={17} /> <strong>2,750</strong> raw fund records
                </span>
                <span>
                  <Layers3 size={17} /> <strong>1,923</strong> eligible labelled
                  observations before splitting
                </span>
                <span>
                  <BrainCircuit size={17} /> <strong>1,415</strong> fitted
                  training observations in the supplied export
                </span>
              </div>
              <p className="muted">
                Fund coverage{" "}
                <Dates
                  start={data.data.first_observation_date}
                  end={data.data.latest_observation_date}
                />
                . Raw and labelled counts come from the data card. The fitted
                count uses the notebook’s purged training split.
              </p>
            </>
          )}
        </Section>
        <Section title="Machine learning architecture">
          <Flow stages={architecture} />
          <State
            loading={models.isPending}
            error={models.error}
            retry={() => models.refetch()}
          />
          {models.data && (
            <>
              <div className="grid two">
                {(["regression", "classification"] as const).map((task) => (
                  <div className="card panel" key={task}>
                    <h3>
                      {task === "regression"
                        ? "Performance forecast"
                        : "Downside classification"}
                    </h3>
                    <ul className="component-list">
                      {models.data?.[task].map((item) => (
                        <li key={item.model}>
                          <span>{item.model}</span>
                          <strong>{number(item.weight)}</strong>
                        </li>
                      ))}
                    </ul>
                    <p>
                      {task === "regression"
                        ? models.data?.target_definition
                        : models.data?.downside_event_definition}
                    </p>
                  </div>
                ))}
              </div>
              <ul className="fine-print">
                {models.data.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
              <p>
                Last training observation {dateLabel(models.data.training_last)}
                . Downside model score cutoff {number(models.data.threshold)}.
              </p>
              <details className="model-details">
                <summary>
                  View the {models.data.features.length} model features
                </summary>
                <ul className="feature-columns">
                  {models.data.features.map((item) => (
                    <li key={item}>{label(item)}</li>
                  ))}
                </ul>
              </details>
            </>
          )}
        </Section>
        <State
          loading={metrics.isPending}
          error={metrics.error}
          retry={() => metrics.refetch()}
        />
        {metrics.data && <Evaluation metrics={metrics.data} />}
        <Section
          title="Explainable machine learning"
          description="Local SHAP estimates how observed inputs shift the fitted model’s output from a historical background average. The contribution signs describe model behaviour and cannot establish causation."
        >
          <Flow
            stages={[
              "Historical background",
              "Observed fund inputs",
              "Signed feature contributions",
              "Final prediction",
            ]}
          />
          <Link className="text-link" to="/intelligence">
            Explore a local explanation <ArrowRight size={16} />
          </Link>
        </Section>
        <Section title="Research limitations">
          <div className="card panel">
            <ul>
              {[
                ...new Set([
                  ...(models.data?.limitations ?? []),
                  ...(data.data?.limitations ?? []),
                  "The dataset has limited historical coverage and uses published monthly observations.",
                  "Fund NAV changes may omit distributions included in total investment return.",
                ]),
              ].map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            {data.data && (
              <p>
                Missing fund months:{" "}
                {data.data.missing_fund_months
                  .map((day) => dateLabel(day, true))
                  .join(", ") || "None reported"}
                . Reconstructed macro months:{" "}
                {data.data.reconstructed_macro_months
                  .map((day) => dateLabel(day, true))
                  .join(", ") || "None reported"}
                .
              </p>
            )}
          </div>
        </Section>
      </div>
    </>
  );
}
