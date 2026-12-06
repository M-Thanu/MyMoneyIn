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
import { featureText } from "../../utils/interpretation";
import { number } from "../../utils/formatting";
import type { Schema } from "../../types";

export function waterfall(explanation: Schema["VolatilityExplanation"]) {
  const all = explanation.contributions;
  const contributions = all
    .slice(0, 7)
    .map((item) => ({
      name: featureText(item).name,
      change: item.contribution_pp,
      description: featureText(item).explanation,
    }));
  if (all.length > 7)
    contributions.push({
      name: "Other verified inputs",
      change: all.slice(7).reduce((sum, item) => sum + item.contribution_pp, 0),
      description:
        "The combined contribution of the remaining observed inputs.",
    });
  let running = explanation.expected_value_pp;
  const start = {
    name: "Expected model output",
    start: 0,
    end: running,
    change: running,
    description: "Reference volatility from earlier training examples.",
    total: true,
  };
  const steps = contributions.map((item) => {
    const start = running;
    running += item.change;
    return { ...item, start, end: running, total: false };
  });
  const finish = {
    name: "Final predicted volatility",
    start: 0,
    end: explanation.prediction_pp,
    change: explanation.prediction_pp,
    description: "The volatility estimate returned for this fund and date.",
    total: true,
  };
  return [start, ...steps, finish].map((item) => ({
    ...item,
    span: [Math.min(item.start, item.end), Math.max(item.start, item.end)] as [
      number,
      number,
    ],
  }));
}

export function ShapWaterfall({
  explanation,
}: {
  explanation: Schema["VolatilityExplanation"];
}) {
  const rows = waterfall(explanation);
  return (
    <div className="card panel" role="group" aria-label="SHAP waterfall">
      <h3>How the inputs move the estimate</h3>
      <p>
        Each step starts where the previous one ended. Green steps increase
        estimated variability and gold steps decrease it.
      </p>
      <ResponsiveContainer
        width="100%"
        height={390}
        initialDimension={{ width: 660, height: 390 }}
      >
        <BarChart
          data={rows}
          layout="vertical"
          margin={{ right: 20, left: 0, bottom: 16 }}
        >
          <CartesianGrid horizontal={false} stroke="#e1e7dd" />
          <XAxis
            type="number"
            domain={["auto", "auto"]}
            tickFormatter={(value) => number(value, 2)}
            label={{
              value: "Volatility (pp)",
              position: "insideBottom",
              offset: -12,
            }}
          />
          <YAxis
            type="category"
            dataKey="name"
            width={139}
            tick={{ fontSize: 10 }}
            tickFormatter={(name) =>
              name.length > 24 ? name.slice(0, 23) + "…" : name
            }
          />
          <ReferenceLine x={0} stroke="#5e6963" />
          <Tooltip
            content={({ active, payload }) => {
              const row = payload?.[0]?.payload as
                | (typeof rows)[number]
                | undefined;
              return active && row ? (
                <div className="card panel">
                  <strong>{row.name}</strong>
                  <p>{row.description}</p>
                  <p>
                    {row.total ? "Value" : "Contribution"}{" "}
                    {row.total || row.change <= 0 ? "" : "+"}
                    {number(row.change, 4)} pp
                  </p>
                </div>
              ) : null;
            }}
          />
          <Bar dataKey="span" isAnimationActive={false} maxBarSize={24}>
            {rows.map((row) => (
              <Cell
                key={row.name}
                fill={
                  row.total
                    ? "#567672"
                    : row.change >= 0
                      ? "#285b45"
                      : "#b18432"
                }
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
      <p>
        Expected {number(explanation.expected_value_pp, 4)} pp · Final{" "}
        {number(explanation.prediction_pp, 4)} pp · Reconstruction error{" "}
        {explanation.reconstruction_error.toExponential(2)} pp.
      </p>
      <details>
        <summary>Signed contribution values</summary>
        <ul>
          {rows
            .filter((row) => !row.total)
            .map((row) => (
              <li key={row.name}>
                {row.name} {row.change > 0 ? "+" : ""}
                {number(row.change, 4)} pp
              </li>
            ))}
        </ul>
      </details>
    </div>
  );
}
