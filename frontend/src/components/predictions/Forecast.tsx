import { useState } from "react";
import {
  ArrowRight,
  ChartNoAxesCombined,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { useDates, useMetrics, usePrediction } from "../../hooks/queries";
import { dateLabel, label, number } from "../../utils/formatting";
import { Change, Dates, State } from "../common/Display";
import { Button } from "../ui/Button";
import { ExplanationPanel } from "./ExplanationPanel";
import type { Prediction } from "../../types";

function ModelDetails({ prediction }: { prediction: Prediction }) {
  const metrics = useMetrics();
  const reg = metrics.data?.records.find(
    (row) => row.task === "reg" && row.model === "Ensemble",
  );
  const cls = metrics.data?.records.find(
    (row) => row.task === "cls" && row.model === "Ensemble",
  );
  return (
    <details className="model-details">
      <summary>Model details and evaluation</summary>
      <div className="details-content">
        <p>{prediction.target_definition}</p>
        <p>
          Decision threshold{" "}
          {number(prediction.classification_decision_threshold, 2)} on the model
          score.
        </p>
        <div className="grid two">
          {(["regression", "classification"] as const).map((task) => (
            <div key={task}>
              <h3>{task === "regression" ? "Regression" : "Classification"}</h3>
              <ul>
                {prediction.components[task]?.map((component) => (
                  <li key={component.model}>
                    {component.model} · weight {number(component.weight)}
                    {component.output != null
                      ? " · output " + number(component.output, 4)
                      : " · inactive component"}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <State
          loading={metrics.isPending}
          error={metrics.error}
          retry={() => metrics.refetch()}
        />
        {reg && cls && (
          <p>
            Held-out evaluation · Regression MAE{" "}
            {number(typeof reg.MAE === "number" ? reg.MAE : null, 4)}, RMSE{" "}
            {number(typeof reg.RMSE === "number" ? reg.RMSE : null, 4)}, R²{" "}
            {number(typeof reg.R2 === "number" ? reg.R2 : null, 4)}. Classifier
            F1 {number(typeof cls.F1 === "number" ? cls.F1 : null, 4)}, ROC-AUC{" "}
            {number(typeof cls.ROC_AUC === "number" ? cls.ROC_AUC : null, 4)}.
          </p>
        )}
      </div>
    </details>
  );
}
export function Forecast({ id }: { id: string }) {
  const [date, setDate] = useState("");
  const dates = useDates(id);
  const query = usePrediction();
  const available = dates.data?.observation_dates ?? [];
  const selectedDate = date || available.at(-1) || "";
  const prediction = query.data;
  const generate = () => {
    if (selectedDate)
      query.mutate({ fund_id: id, observation_date: selectedDate });
  };
  return (
    <>
      <section className="section card panel forecast-panel">
        <div className="section-heading">
          <div>
            <h2>ML-powered forecast</h2>
            <p>
              Use an eligible month-end to forecast the NAV change between the
              following two month-ends.
            </p>
          </div>
          <span className="badge">
            <Sparkles size={14} /> Experimental
          </span>
        </div>
        <State
          loading={dates.isPending}
          error={dates.error}
          retry={() => dates.refetch()}
          empty={
            dates.data && !available.length
              ? "This fund has no eligible forecast observations."
              : undefined
          }
        />
        <form
          className="control-row"
          onSubmit={(event) => {
            event.preventDefault();
            generate();
          }}
        >
          <label>
            Observation date
            <select
              value={selectedDate}
              disabled={!available.length || query.isPending}
              onChange={(event) => {
                setDate(event.target.value);
                query.reset();
              }}
            >
              {!available.length && (
                <option value="">No dates available</option>
              )}
              {[...available].reverse().map((value) => (
                <option key={value} value={value}>
                  {dateLabel(value)}
                </option>
              ))}
            </select>
          </label>
          <Button type="submit" disabled={!selectedDate || query.isPending}>
            {query.isPending ? "Generating forecast…" : "Generate Forecast"}{" "}
            <ArrowRight size={16} />
          </Button>
        </form>
        <State loading={query.isPending} error={query.error} retry={generate} />
        {prediction && (
          <>
            <div className="forecast-period">
              Observed <strong>{dateLabel(prediction.observation_date)}</strong>
              <span>
                Forecast period{" "}
                <strong>
                  <Dates
                    start={prediction.forecast_start_date}
                    end={prediction.forecast_end_date}
                  />
                </strong>
              </span>
            </div>
            <div className="grid two">
              <div className="forecast-tile">
                <span className="icon-badge">
                  <ChartNoAxesCombined size={22} />
                </span>
                <h3>Performance Forecast</h3>
                <strong>
                  <Change value={prediction.regression_nav_change_pct} />
                </strong>
                <p>Predicted NAV per unit change over the forecast period</p>
              </div>
              <div className="forecast-tile risk-tile">
                <span className="icon-badge">
                  <ShieldAlert size={22} />
                </span>
                <h3>Downside Analysis</h3>
                <strong>
                  {number(prediction.classification_downside_score, 4)}
                </strong>
                <p>
                  Downside-event model score ·{" "}
                  {prediction.predicted_downside_event
                    ? "Event flagged"
                    : "Event unflagged"}
                </p>
                <small>
                  Score cutoff{" "}
                  {number(prediction.classification_decision_threshold)}.{" "}
                  {prediction.downside_event_definition}
                </small>
              </div>
            </div>
            {!!prediction.missing_features.length && (
              <p className="notice">
                Missing inputs handled by the fitted pipeline ·{" "}
                {prediction.missing_features.map(label).join(", ")}
              </p>
            )}
            {!prediction.data_freshness.observation_after_training && (
              <p className="notice">
                Retrospective observation within the model’s training era.
              </p>
            )}
            <ModelDetails prediction={prediction} />
            <ul className="fine-print">
              {prediction.limitations.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </>
        )}
      </section>
      {prediction && (
        <ExplanationPanel
          key={prediction.observation_date}
          prediction={prediction}
        />
      )}
    </>
  );
}
