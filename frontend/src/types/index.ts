import type { components, paths } from "./openapi";
type Schema = components["schemas"];
export type Fund = Schema["FundRecord"];
export type Prediction = Schema["Prediction"];
export type Explanation = Schema["Explanation"];
export type Comparison = Schema["Comparison"];
export type Market = Schema["Market"];
export type Macro = Schema["MacroRecord"];
export type Metric = Schema["Metrics"]["records"][number];
export type Models = Schema["Models"];
export type Dataset = Schema["Dataset"];
export type Task = Schema["ExplanationRequest"]["task"];
export type FundParams = NonNullable<
  paths["/api/v1/funds"]["get"]["parameters"]["query"]
>;
export type HistoryParams = { start_date?: string; end_date?: string };
export type { Schema };
