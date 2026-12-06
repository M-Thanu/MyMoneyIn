import { Link } from "react-router-dom";
import { ExplanationChart } from "./ResearchCharts";
import { featureText, marketKeys } from "../../utils/interpretation";
import { number } from "../../utils/formatting";
import type { Schema } from "../../types";
const signed = (value: number, unit: string) => number(value, 4) + " " + unit;

export function Explanation({
  result,
  forecast,
}: {
  result: Schema["VolatilityExplanation"];
  forecast: Schema["Forecast"];
}) {
  const top = result.contributions.slice(0, 5);
  const economic = result.contributions.find(
    (item) => marketKeys[item.feature] && item.feature_value != null,
  );
  const featured =
    economic && !top.includes(economic) ? [...top, economic] : top;
  return (
    <>
      <p>
        Each contribution shows how an input moved the estimate away from the
        model’s reference output. It describes the model’s calculation.
      </p>
      <div className="grid two">
        {featured.map((item) => {
          const text = featureText(item);
          const indicator = marketKeys[item.feature];
          const params = new URLSearchParams({
            fund: forecast.fund_id,
            date: forecast.observation_date,
            feature: item.feature,
          });
          return (
            <article className="card panel" key={item.feature}>
              <h3>{text.name}</h3>
              {item === economic && (
                <p className="muted">
                  Largest attributed economic input for this estimate
                </p>
              )}
              <p>{text.explanation}</p>
              <p>
                Observed input{" "}
                <strong>
                  {typeof item.feature_value === "number"
                    ? number(item.feature_value, 4)
                    : (item.feature_value ?? "Missing")}
                </strong>
                <br />
                Contribution{" "}
                <strong>{signed(item.contribution_pp, "pp")}</strong>
              </p>
              {indicator && (
                <Link
                  className="text-link"
                  to={"/market?" + params + "#" + encodeURIComponent(indicator)}
                >
                  View economic context
                </Link>
              )}
            </article>
          );
        })}
      </div>
      <details>
        <summary>Detailed contribution chart and reconstruction</summary>
        <ExplanationChart explanation={result} />
      </details>
    </>
  );
}
