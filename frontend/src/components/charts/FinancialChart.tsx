import { useReducedMotion } from "motion/react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { dateLabel, number } from "../../utils/formatting";
export type Point = { date: string; reconstructed?: boolean } & Record<
  string,
  string | number | boolean | null | undefined
>;
export type Series = {
  key: string;
  name: string;
  color: string;
  dash?: string;
};
export const colors = ["#285B45", "#A77520", "#326582", "#894A49", "#79588B"];
const tooltipStyle = {
  borderRadius: 12,
  border: "1px solid #e2e5dc",
  fontSize: 13,
  background: "#fff",
};
export function FinancialChart({
  data,
  series,
  title,
  unit = "",
  kind = "line",
  compact = false,
}: {
  data: Point[];
  series: Series[];
  title: string;
  unit?: string;
  kind?: "line" | "area" | "bar";
  compact?: boolean;
}) {
  const reduced = useReducedMotion();
  const height = compact ? 120 : 300;
  const tick = (value: string) => dateLabel(value, true);
  const yTick = (value: number) =>
    number(value, Math.abs(value) >= 10 ? 0 : 1) + (unit === "%" ? "%" : "");
  if (
    !data.some((point) =>
      series.some(({ key }) => typeof point[key] === "number"),
    )
  )
    return <p className="empty">No values are available for this period.</p>;
  const axis = (
    <>
      <CartesianGrid vertical={false} stroke="#e9ece5" />
      <XAxis
        dataKey="date"
        tickFormatter={tick}
        minTickGap={compact ? 40 : 25}
        tick={{ fontSize: 11, fill: "#647067" }}
        axisLine={false}
        tickLine={false}
      />
      <YAxis
        width={compact ? 42 : 55}
        tickFormatter={yTick}
        tick={{ fontSize: 11, fill: "#647067" }}
        axisLine={false}
        tickLine={false}
        domain={kind === "bar" ? ["auto", "auto"] : ["dataMin", "dataMax"]}
      />
      <Tooltip
        contentStyle={tooltipStyle}
        labelFormatter={(value, payload) =>
          dateLabel(String(value)) +
          (payload?.[0]?.payload?.reconstructed ? " · Reconstructed" : "")
        }
        formatter={(value, name) => [
          typeof value === "number"
            ? number(value) + (unit ? " " + unit : "")
            : value,
          name,
        ]}
      />
      {series.length > 1 && <Legend wrapperStyle={{ fontSize: 12 }} />}
    </>
  );
  return (
    <div className="chart" role="group" aria-label={title + " chart"}>
      <span className="sr-only">
        {title}. {series.map((item) => item.name).join(", ")}. {data.length}{" "}
        displayed dates from {dateLabel(data[0]?.date)} to{" "}
        {dateLabel(data.at(-1)?.date)}. {unit && "Units: " + unit + "."}
      </span>
      <ResponsiveContainer
        width="100%"
        height={height}
        initialDimension={{ width: 520, height }}
      >
        {kind === "bar" ? (
          <BarChart data={data} accessibilityLayer>
            {axis}
            <ReferenceLine y={0} stroke="#919e92" />
            <Bar
              name={series[0].name}
              dataKey={series[0].key}
              maxBarSize={30}
              radius={[3, 3, 0, 0]}
              isAnimationActive={!reduced}
            >
              {data.map((point) => (
                <Cell
                  key={point.date}
                  fill={
                    Number(point[series[0].key]) < 0 ? "#a34d4d" : colors[0]
                  }
                />
              ))}
            </Bar>
          </BarChart>
        ) : kind === "area" ? (
          <AreaChart data={data} accessibilityLayer>
            {axis}
            <Area
              name={series[0].name}
              dataKey={series[0].key}
              stroke={series[0].color}
              fill="#dfeadf"
              strokeWidth={2.5}
              connectNulls={false}
              dot={{ r: 2 }}
              isAnimationActive={!reduced}
            />
          </AreaChart>
        ) : (
          <LineChart data={data} accessibilityLayer>
            {axis}
            {series.map((item) => (
              <Line
                key={item.key}
                name={item.name}
                dataKey={item.key}
                stroke={item.color}
                strokeDasharray={item.dash}
                strokeWidth={compact ? 2 : 2.5}
                connectNulls={false}
                dot={series.length > 1 ? { r: 2 } : false}
                isAnimationActive={!reduced}
              />
            ))}
          </LineChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}
