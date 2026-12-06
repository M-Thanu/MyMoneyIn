import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Label,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  ReferenceLine,
} from "recharts";
import { FinancialChart } from "./FinancialChart";
import { monthSeries } from "../../utils/dates";
import { number } from "../../utils/formatting";
import type { Schema } from "../../types";

const green = "#285b45";
const gold = "#a87820";
export function NamedBars({
  title,
  unit,
  rows,
  domain,
}: {
  title: string;
  unit: string;
  rows: { label: string; value: number; color?: string }[];
  domain?: [number, number];
}) {
  if (!rows.length) return <p className="muted">No values are available.</p>;
  return (
    <div role="group" aria-label={title}>
      <ResponsiveContainer
        width="100%"
        height={Math.max(170, rows.length * 28 + 48)}
        initialDimension={{ width: 600, height: 220 }}
      >
        <BarChart
          layout="vertical"
          data={rows}
          margin={{ left: 4, right: 26, bottom: 10 }}
          accessibilityLayer
        >
          <CartesianGrid horizontal={false} stroke="#e2e5dc" />
          <XAxis type="number" domain={domain} tick={{ fontSize: 11 }}>
            <Label value={unit} position="insideBottom" offset={-8} />
          </XAxis>
          <YAxis
            type="category"
            dataKey="label"
            width={140}
            tick={{ fontSize: 11 }}
          />
          <Tooltip
            formatter={(value) => [number(Number(value), 4), unit || "Value"]}
          />
          <ReferenceLine x={0} stroke="#59675e" />
          <Bar dataKey="value" isAnimationActive={false} maxBarSize={24}>
            {rows.map((row) => (
              <Cell
                key={row.label}
                fill={row.color ?? (row.value < 0 ? gold : green)}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function VolatilityHistory({
  history,
  drawdown = false,
}: {
  history: Schema["VolatilityPoint"][];
  drawdown?: boolean;
}) {
  return (
    <FinancialChart
      title={
        drawdown
          ? "Six-month historical drawdown"
          : "Rolling three-month historical volatility"
      }
      unit={drawdown ? "%" : "pp"}
      data={monthSeries(history).map(({ date, row }) => ({
        date,
        value: (drawdown ? row?.drawdown_pct : row?.volatility_pp) ?? null,
      }))}
      series={[
        {
          key: "value",
          name: drawdown ? "Drawdown" : "Historical volatility",
          color: green,
        },
      ]}
    />
  );
}

export function ExplanationChart({
  explanation,
}: {
  explanation: Schema["VolatilityExplanation"];
}) {
  const top = explanation.contributions.slice(0, 10);
  return (
    <>
      <div className="shap-summary">
        <span>
          Expected output{" "}
          <strong>{number(explanation.expected_value_pp, 4)} pp</strong>
        </span>
        <span>
          Final prediction{" "}
          <strong>{number(explanation.prediction_pp, 4)} pp</strong>
        </span>
        <span>
          Reconstruction error{" "}
          <strong>
            {explanation.reconstruction_error.toExponential(2)} pp
          </strong>
        </span>
      </div>
      <p>{explanation.summary}</p>
      <NamedBars
        title="Top signed SHAP contributions"
        unit="Contribution (pp)"
        rows={top.map((item) => ({
          label: item.label,
          value: item.contribution_pp,
        }))}
      />
      <div
        className="table-scroll"
        tabIndex={0}
        role="region"
        aria-label="Observed SHAP features"
      >
        <table>
          <thead>
            <tr>
              <th>Feature</th>
              <th>Observed value</th>
              <th>Contribution (pp)</th>
            </tr>
          </thead>
          <tbody>
            {top.map((item) => (
              <tr key={item.feature}>
                <th scope="row">{item.label}</th>
                <td>
                  {typeof item.feature_value === "number"
                    ? number(item.feature_value, 4)
                    : (item.feature_value ?? "Missing")}
                </td>
                <td>{number(item.contribution_pp, 4)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted">
        SHAP explains how the model used the observed features. These
        contributions do not establish economic causation.
      </p>
    </>
  );
}
