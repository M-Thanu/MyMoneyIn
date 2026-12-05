import { useState } from "react";
import { BarChart3, ShieldAlert } from "lucide-react";
import { useExplanation } from "../../hooks/queries";
import type { Prediction, Task } from "../../types";
import { label, number } from "../../utils/formatting";
import { State, TableScroll } from "../common/Display";
import { Button } from "../ui/Button";
function ExplanationTask({
  prediction,
  task,
}: {
  prediction: Prediction;
  task: Task;
}) {
  const query = useExplanation();
  const explanation = query.data;
  const unit = task === "regression" ? "percentage points" : "model score";
  const rows = explanation?.contributions ?? [];
  const max = Math.max(
    ...rows.map((row) => Math.abs(row.contribution)),
    Number.EPSILON,
  );
  const load = () =>
    query.mutate({
      fund_id: prediction.fund_id,
      observation_date: prediction.observation_date,
      task,
    });
  return (
    <>
      <p className="muted">
        SHAP shows how observed features moved this model output relative to its
        background average.{" "}
        {task === "classification"
          ? "An increase moves the downside score higher. "
          : ""}
        These local contributions describe model behaviour and do not establish
        causation.
      </p>
      {!query.isSuccess && !query.isPending && !query.isError && (
        <Button variant="outline" onClick={load}>
          Load {task === "regression" ? "performance" : "downside"} explanation
        </Button>
      )}
      <State loading={query.isPending} error={query.error} retry={load} />
      {explanation?.status === "unavailable" && (
        <div className="notice" role="status">
          {explanation.reason ??
            "An explanation is unavailable for this observation."}
        </div>
      )}
      {explanation?.status === "available" && (
        <>
          <div className="shap-summary">
            <span>
              Base value <strong>{number(explanation.base_value, 4)}</strong>
            </span>
            <span>
              Model output <strong>{number(explanation.prediction, 4)}</strong>
            </span>
            <span>
              Units <strong>{unit}</strong>
            </span>
            <span>
              Background{" "}
              <strong>{explanation.background_rows} observations</strong>
            </span>
          </div>
          <TableScroll label="SHAP feature contributions">
            <table className="shap-table">
              <thead>
                <tr>
                  <th scope="col">Feature</th>
                  <th scope="col">Observed value</th>
                  <th scope="col">Decrease ← 0 → Increase</th>
                  <th scope="col">Contribution</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 10).map((row) => (
                  <tr key={row.feature}>
                    <th scope="row">{label(row.feature)}</th>
                    <td>
                      {typeof row.observed_value === "number"
                        ? number(row.observed_value)
                        : (row.observed_value ?? "—")}
                    </td>
                    <td>
                      <div className="shap-track" aria-hidden="true">
                        <i
                          className={row.contribution < 0 ? "down" : "up"}
                          style={{
                            width:
                              (50 * Math.abs(row.contribution)) / max + "%",
                          }}
                        />
                      </div>
                    </td>
                    <td
                      className={row.contribution < 0 ? "negative" : "positive"}
                    >
                      {row.contribution > 0 ? "+" : ""}
                      {number(row.contribution, 4)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
          <p className="muted">
            Top {Math.min(10, rows.length)} of {rows.length} features by
            absolute contribution. Additivity residual{" "}
            {explanation.additivity_error?.toExponential(2) ?? "—"}.
          </p>
        </>
      )}
    </>
  );
}
export function ExplanationPanel({ prediction }: { prediction: Prediction }) {
  const [task, setTask] = useState<Task>("regression");
  return (
    <section className="section card panel">
      <h2>What influences this prediction?</h2>
      <div
        className="segmented tabs"
        role="group"
        aria-label="Explanation task"
      >
        <button
          type="button"
          aria-pressed={task === "regression"}
          onClick={() => setTask("regression")}
        >
          <BarChart3 size={16} /> Performance Forecast
        </button>
        <button
          type="button"
          aria-pressed={task === "classification"}
          onClick={() => setTask("classification")}
        >
          <ShieldAlert size={16} /> Downside Analysis
        </button>
      </div>
      <div hidden={task !== "regression"}>
        <ExplanationTask prediction={prediction} task="regression" />
      </div>
      <div hidden={task !== "classification"}>
        <ExplanationTask prediction={prediction} task="classification" />
      </div>
    </section>
  );
}
