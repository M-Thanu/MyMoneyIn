import { describe, expect, it } from "vitest";
import {
  comparisonText,
  featureText,
  forecastText,
  historical,
  historyText,
  marketText,
  methodsText,
  variabilityDirection,
} from "../utils/interpretation";
import type { Schema } from "../types";
import { waterfall } from "../components/charts/ShapWaterfall";
const dates = ["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"];
const series = (values: (number | null)[]) =>
  historical(
    values.map((nav_per_unit, i) => ({ date: dates[i], nav_per_unit })),
  );
const result = (historical: number, ml: number, ewma: number) =>
  ({
    historical_volatility_pp: historical,
    predicted_volatility_pp: ml,
    ewma_volatility_pp: ewma,
    direction: variabilityDirection(historical, ml),
    relative_change_pct:
      historical < 0.005 ? null : (100 * (ml - historical)) / historical,
  }) as Schema["Forecast"];
describe("data-grounded wording", () => {
  it("separates endpoint movement and fluctuations", () => {
    const up = series([100, 85, 115, 108]),
      down = series([100, 99, 98.01, 97.0299]);
    expect(historyText(up)).toContain("overall increase");
    expect(
      historyText(up, { volatility: 1, label: "the peer median" }),
    ).toContain("varied more");
    expect(historyText(up)).toContain("temporary declines");
    expect(up.volatility).toBeGreaterThan(10);
    expect(
      historyText(down, { volatility: 1, label: "the peer median" }),
    ).toContain("varied less");
    expect(historyText(down)).toContain("generally declined");
    expect(down.volatility).toBeCloseTo(0);
    expect(historyText(series([100, 100, 100]))).toContain("changed little");
  });
  it("uses observed monthly direction for growth, mixed movement and decline", () => {
    expect(historyText(series([100, 101, 102, 103]))).toContain(
      "gains in most",
    );
    expect(historyText(series([100, 103, 98, 100]))).toContain(
      "moved both up and down",
    );
    expect(historyText(series([100, 95, 96, 92]))).toContain("despite some");
  });
  it("preserves missing months and rejects zero denominators", () => {
    expect(series([100, null, 110]).volatility).toBeNull();
    expect(series([0, 100]).total).toBeNull();
    expect(historyText(series([100]))).toContain("not enough continuous");
  });
  it("interprets all forecast directions and suppresses unstable relative changes", () => {
    expect(forecastText(result(2, 1, 1))).toContain("more consistent");
    expect(forecastText(result(1, 2, 2))).toContain(
      "differ more substantially",
    );
    expect(forecastText(result(1, 1.001, 1))).toContain("similar level");
    expect(forecastText(result(0, 0.01, 0.01))).not.toContain("%");
    expect(forecastText(result(0.001, 0.01, 0.01))).not.toContain("%");
    expect(methodsText(result(2, 1, 1.5))).toContain("Both methods");
    expect(methodsText(result(2, 1, 3))).toContain("less clear");
    expect(methodsText(result(2, 3, 1))).toContain("less clear");
    expect(methodsText(result(2, 2.001, 2))).toContain("Both methods");
  });
  it("retains the reconstruction in the waterfall including grouped inputs", () => {
    const steps = [0.1, -0.15, 0.03, -0.08, 0.04, 0.02, 0.01, -0.03, 0.02];
    const expected = 0.4;
    const prediction = expected + steps.reduce((sum, value) => sum + value, 0);
    const result = waterfall({
      expected_value_pp: expected,
      prediction_pp: prediction,
      contributions: steps.map((value, index) => ({
        label: "Input " + index,
        feature: "test_" + index,
        feature_value: index,
        contribution_pp: value,
      })),
    } as Schema["VolatilityExplanation"]);
    expect(result.at(-2)?.end).toBeCloseTo(prediction, 12);
    expect(result.at(-2)?.name).toBe("Other verified inputs");
    expect(result[2].span[0]).toBeLessThan(result[2].span[1]);
  });
  it("describes contribution polarity, economic trends and comparable histories", () => {
    const item = {
      feature: "tbill_91d_pct",
      label: "91-day rate",
      contribution_pp: -0.2,
      feature_value: 7,
      direction: "reduced",
    } as const;
    expect(featureText(item).explanation).toContain("lowered");
    expect(
      featureText({ ...item, contribution_pp: 0.2 }).explanation,
    ).toContain("raised");
    expect(marketText("ccpi_yoy_pct", [8, 4])).toContain("rising");
    expect(marketText("ccpi_yoy_pct", [8, -4])).toContain("fell");
    expect(
      comparisonText([
        { name: "A", history: series([100, 95, 110]) },
        { name: "B", history: series([100, 99, 98]) },
      ]),
    ).toContain("same period");
  });
});
