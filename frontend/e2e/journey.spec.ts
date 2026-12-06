import { expect, test, type Page } from "@playwright/test";
const api = process.env.VITE_API_URL ?? "http://127.0.0.1:8000";
const id = "asiasecuritiesdynamicincomefund";
const day = "2026-10-31";
async function shot(page: Page, name: string) {
  await page.screenshot({
    path: "test-results/screenshots/refinement-" + name + ".png",
    fullPage: true,
    animations: "disabled",
  });
}
test("home shows actual clustered funds, highlights a point and offers same-date peers", async ({
  page,
  request,
}) => {
  const snapshot = await (await request.get(api + "/api/v1/clusters")).json();
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Discover How Funds Behave" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Find a fund to understand" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("group", {
      name: "Interactive historical behaviour scatter plot",
    }),
  ).toBeVisible();
  await expect(page.locator(".recharts-scatter-symbol")).toHaveCount(
    snapshot.eligible_count,
  );
  await page.locator(".recharts-scatter-symbol").first().click({ force: true });
  await expect(
    page.getByRole("heading", { name: "Closest historical peers" }),
  ).toBeVisible();
  await page
    .getByRole("searchbox", { name: "Search plotted funds" })
    .fill("Asia Securities Dynamic Income");
  await page
    .getByRole("combobox", { name: "Select a plotted fund" })
    .selectOption(id);
  await expect(
    page.getByRole("heading", { name: "Asia Securities Dynamic Income Fund" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Compare Similar Funds" }),
  ).toHaveAttribute("href", new RegExp(day));
  await shot(page, "01-home");
  await page.locator("#clustering").screenshot({
    path: "test-results/screenshots/refinement-02-clustering.png",
    animations: "disabled",
  });
  await page
    .getByRole("link", { name: "Explore Funds in This Profile" })
    .click();
  await expect(
    page.getByText(/Active filters:.*historical volatility/i),
  ).toBeVisible();
});
test("dashboard category and profile filters, period, summary and outlook navigation", async ({
  page,
}) => {
  await page.goto("/funds");
  await expect(
    page.getByRole("heading", { name: "Fund dashboard" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: /OPEN-ENDED INCOME FUNDS/ })
    .first()
    .click();
  await page
    .getByRole("combobox", { name: "Historical behaviour profile" })
    .selectOption("0");
  await expect(page).toHaveURL(/profile=0/);
  await page
    .getByRole("combobox", { name: "Historical period" })
    .selectOption("3M");
  await expect(page).toHaveURL(/period=3M/);
  await page
    .getByRole("searchbox", { name: "Search funds" })
    .fill("Asia Securities Dynamic Income");
  await expect(page).toHaveURL(/period=3M.*search=/);
  const card = page.getByRole("article").filter({
    has: page.getByRole("heading", {
      name: "Asia Securities Dynamic Income Fund",
      exact: true,
    }),
  });
  await expect(
    card.getByRole("link", { name: "View Fund Details" }),
  ).toHaveAttribute("href", /period=3M/);
  await expect(
    card.getByText(/gains in most|temporary declines|increased overall/),
  ).toBeVisible();
  await shot(page, "03-discovery");
  await card.getByRole("link", { name: "View Fund Details" }).click();
  await expect(
    page.getByRole("heading", { name: "How has this fund behaved?" }),
  ).toBeVisible();
  await page.goBack();
  await card.getByRole("link", { name: "Generate Future Outlook" }).click();
  await expect(
    page.getByRole("combobox", { name: "Income fund", exact: true }),
  ).toHaveValue(id);
  await expect(
    page.getByRole("combobox", { name: "Observation date", exact: true }),
  ).toHaveValue(day);
});
test("forecast and waterfall reconcile with live API and link to Market Insights", async ({
  page,
  request,
}) => {
  const body = { fund_id: id, observation_date: day };
  const result = await (
    await request.post(api + "/api/v1/volatility/predict", { data: body })
  ).json();
  const explanation = await (
    await request.post(api + "/api/v1/volatility/explain", { data: body })
  ).json();
  expect(
    Math.abs(
      explanation.expected_value_pp +
        explanation.contributions.reduce(
          (sum: number, row: { contribution_pp: number }) =>
            sum + row.contribution_pp,
          0,
        ) -
        result.predicted_volatility_pp,
    ),
  ).toBeLessThan(1e-6);
  await page.goto("/intelligence");
  await page
    .getByRole("searchbox", { name: "Search income funds" })
    .fill("Asia Securities");
  await page
    .getByRole("combobox", { name: "Income fund", exact: true })
    .selectOption(id);
  await page
    .getByRole("combobox", { name: "Observation date", exact: true })
    .selectOption(day);
  await expect(
    page.getByText("Historical volatility on", { exact: false }),
  ).toBeVisible();
  await page.locator("#forecast-input").screenshot({
    path: "test-results/screenshots/refinement-04-forecast-input.png",
    animations: "disabled",
  });
  await page.getByRole("button", { name: "Generate Forecast" }).click();
  await expect(
    page.getByRole("heading", {
      name: "More variable monthly changes estimated",
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("group", {
      name: "Historical volatility and aggregate forecast",
    }),
  ).toBeVisible();
  await expect(
    page
      .locator("#prediction-result")
      .getByText("0.0663 pp", { exact: true })
      .first(),
  ).toBeVisible();
  await expect(
    page.getByText(/EWMA had lower historical error/).first(),
  ).toBeVisible();
  await page.locator("#prediction-result").screenshot({
    path: "test-results/screenshots/refinement-05-prediction.png",
    animations: "disabled",
  });
  await expect(
    page.getByRole("heading", {
      name: "Why Does the Model Expect This Behaviour?",
    }),
  ).toBeVisible();
  const waterfall = page.getByRole("group", { name: "SHAP waterfall" });
  await expect(waterfall.locator(".recharts-rectangle").first()).toBeAttached();
  await waterfall.screenshot({
    path: "test-results/screenshots/refinement-06-waterfall.png",
    animations: "disabled",
  });
  await page
    .getByRole("link", { name: "View economic context" })
    .first()
    .click();
  await expect(
    page.getByText("Input used by the model", { exact: false }),
  ).toBeVisible();
  await expect(page.locator(".indicator-highlight")).toBeVisible();
  await shot(page, "07-market");
  await page.getByRole("link", { name: "Return to Fund Intelligence" }).click();
  await expect(
    page.getByRole("group", { name: "SHAP waterfall" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Download Forecast Report" })
    .scrollIntoViewIfNeeded();
  await expect(
    page.getByRole("button", { name: "Download Forecast Report" }),
  ).toBeEnabled();
  await page.pdf({
    path: "test-results/MyMoneyIn_Refinement_Forecast.pdf",
    format: "A4",
    printBackground: true,
  });
});
test("historical comparison, unsupported fund and mobile layout", async ({
  page,
}) => {
  await page.goto(
    "/compare?fund=" + id + "&fund=jbvantagecreditopportunityfund&date=" + day,
  );
  await page.getByRole("button", { name: "Generate comparison" }).click();
  await expect(
    page.getByRole("region", { name: "Fund comparison table" }),
  ).toBeVisible();
  await expect(page.getByText(/over the same period/)).toBeVisible();
  await shot(page, "08-comparison");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/intelligence/arpicoataraxiacmtcashmanagementtrust");
  await expect(
    page.getByText(/forecasting is available only for eligible income funds/),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Generate Forecast" }),
  ).toBeDisabled();
  await page.goto("/");
  await expect(
    page.getByRole("group", {
      name: "Interactive historical behaviour scatter plot",
    }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await shot(page, "09-mobile");
});
