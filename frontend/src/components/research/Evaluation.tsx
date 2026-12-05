import { useState } from "react";
import { useReducedMotion } from "motion/react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Dates, Section, TableScroll } from "../common/Display";
import { number } from "../../utils/formatting";
import type { Schema, Metric } from "../../types";

const regression = [
  {
    key: "MAE",
    label: "MAE",
    unit: "percentage points",
    help: "Mean absolute error. Lower is better.",
  },
  {
    key: "RMSE",
    label: "RMSE",
    unit: "percentage points",
    help: "Root mean squared error. Larger errors receive more weight.",
  },
  {
    key: "R2",
    label: "R²",
    unit: "coefficient",
    help: "Coefficient of determination. Negative values indicate worse performance than predicting the test-set mean.",
  },
];
const classification = [
  {
    key: "accuracy",
    label: "Accuracy",
    unit: "proportion",
    help: "Share of correct event decisions.",
  },
  {
    key: "precision",
    label: "Precision",
    unit: "proportion",
    help: "Share of flagged observations that were events.",
  },
  {
    key: "recall",
    label: "Recall",
    unit: "proportion",
    help: "Share of observed events that were flagged.",
  },
  {
    key: "F1",
    label: "F1-score",
    unit: "score",
    help: "Harmonic mean of precision and recall.",
  },
  {
    key: "ROC_AUC",
    label: "ROC-AUC",
    unit: "score",
    help: "Ranking performance across classification thresholds.",
  },
  {
    key: "AP",
    label: "Average precision",
    unit: "score",
    help: "Summary of precision across recall levels.",
  },
  {
    key: "Brier",
    label: "Brier score",
    unit: "score",
    help: "Mean squared error of event scores against outcomes. Lower is better.",
  },
];
function metricValue(value: string | number | null | undefined) {
  return typeof value === "number" ? value : null;
}
function MetricStudy({
  models,
  options,
  title,
  initial,
}: {
  models: Metric[];
  options: typeof regression;
  title: string;
  initial: string;
}) {
  const [selected, setSelected] = useState(initial);
  const reduced = useReducedMotion();
  const definition =
    options.find((option) => option.key === selected) ?? options[0];
  const chart = models
    .filter((item) => typeof item[selected] === "number")
    .map((item) => ({
      model: String(item.model),
      value: item[selected] as number,
    }));
  const ensemble = models.find((item) => item.model === "Ensemble");
  return (
    <article className="card panel metrics-panel">
      <h3>{title}</h3>
      <div className="metric-highlights">
        {options.map((option) => (
          <div key={option.key}>
            <abbr title={option.help}>{option.label}</abbr>
            <strong>{number(metricValue(ensemble?.[option.key]), 4)}</strong>
          </div>
        ))}
      </div>
      <label>
        Compare models by
        <select
          value={selected}
          onChange={(event) => setSelected(event.target.value)}
        >
          {options.map((option) => (
            <option key={option.key} value={option.key}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <p className="muted">
        {definition.help} Unit: {definition.unit}.
      </p>
      {!!chart.length && (
        <div
          role="group"
          aria-label={title + " " + definition.label + " comparison chart"}
        >
          <ResponsiveContainer
            width="100%"
            height={248}
            initialDimension={{ width: 480, height: 248 }}
          >
            <BarChart
              data={chart}
              layout="vertical"
              margin={{ right: 22 }}
              accessibilityLayer
            >
              <CartesianGrid horizontal={false} stroke="#e2e5dc" />
              <XAxis
                type="number"
                tick={{ fontSize: 11 }}
                domain={["auto", "auto"]}
              />
              <YAxis
                type="category"
                dataKey="model"
                width={112}
                tick={{ fontSize: 11 }}
              />
              <ReferenceLine x={0} stroke="#647067" />
              <Tooltip
                formatter={(value) => [
                  number(typeof value === "number" ? value : null, 4),
                  definition.label,
                ]}
              />
              <Bar dataKey="value" maxBarSize={23} isAnimationActive={!reduced}>
                {chart.map((item) => (
                  <Cell
                    key={item.model}
                    fill={
                      item.model === "Ensemble"
                        ? "#285b45"
                        : item.model === "Naive"
                          ? "#b88a36"
                          : "#80948a"
                    }
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
      <TableScroll label={title + " metrics"}>
        <table>
          <thead>
            <tr>
              <th scope="col">Model</th>
              {options.map((option) => (
                <th key={option.key} scope="col">
                  <abbr title={option.help}>{option.label}</abbr>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {models.map((item, index) => (
              <tr key={String(item.model) + index}>
                <th scope="row">{item.model}</th>
                {options.map((option) => (
                  <td key={option.key}>
                    {number(metricValue(item[option.key]), 4)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroll>
    </article>
  );
}
export function Evaluation({ metrics }: { metrics: Schema["Metrics"] }) {
  return (
    <Section
      title="Held-out model evaluation"
      description="Compare each metric separately across baselines, individual estimators and the final ensembles."
    >
      <p>
        Test observations{" "}
        <Dates start={metrics.test_start} end={metrics.test_end} />
      </p>
      <div className="evaluation-grid">
        <MetricStudy
          title="Regression"
          models={metrics.records.filter((item) => item.task === "reg")}
          options={regression}
          initial="RMSE"
        />
        <MetricStudy
          title="Classification"
          models={metrics.records.filter((item) => item.task === "cls")}
          options={classification}
          initial="F1"
        />
      </div>
      <ul className="notice metric-notes">
        {metrics.notes.map((note) => (
          <li key={note}>{note}</li>
        ))}
      </ul>
    </Section>
  );
}
