import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
const api = process.env.VITE_API_URL ?? "http://127.0.0.1:8000";
async function shot(page: Page, name: string) {
  await page.screenshot({
    path: "test-results/screenshots/" + name + ".png",
    animations: "disabled",
  });
}
test("live research journey with real funds, forecasts, explanations and comparison", async ({
  page,
  request,
}) => {
  const health = await request.get(api + "/health");
  expect(health.ok()).toBeTruthy();
  const directory = await (
    await request.get(api + "/api/v1/funds?page_size=2")
  ).json();
  const first = directory.items[0],
    second = directory.items[1];
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /See beyond historical returns/ }),
  ).toBeVisible();
  await expect(
    page.getByText("91-day Treasury bill yield", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Sri Lankan rupees per US dollar, averaged over the month."),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Sri Lankan unit trusts in focus" }),
  ).toHaveCount(0);
  await expect(page.locator("footer .footer-bottom")).toHaveText("MyMoneyIn");
  await shot(page, "01-home");
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Explore Funds" })
    .click();
  await expect(
    page.getByRole("link", { name: "Analyze Fund" }).first(),
  ).toBeVisible();
  await shot(page, "02-explore");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByText(/Page 2 of/)).toBeVisible();
  await page
    .getByRole("combobox", { name: "Category", exact: true })
    .selectOption(first.fund_category);
  await page
    .getByRole("combobox", { name: "Management company", exact: true })
    .selectOption(first.management_company);
  await page
    .getByRole("searchbox", { name: "Search funds" })
    .fill(first.fund_name);
  await expect(
    page.getByRole("rowheader", { name: first.fund_name, exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL(/search=/);
  await page
    .getByRole("row")
    .filter({ hasText: first.fund_name })
    .getByRole("link", { name: "Analyze Fund" })
    .click();
  await expect(
    page.getByRole("heading", { name: first.fund_name, level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByRole("group", { name: "NAV per unit chart" }),
  ).toBeVisible();
  await shot(page, "03a-fund-overview");
  await page.getByRole("button", { name: "Generate Forecast" }).click();
  await expect(
    page.getByText("Predicted NAV per unit change over the forecast period"),
  ).toBeVisible();
  await expect(page.getByText(/Downside-event model score ·/)).toBeVisible();
  await page
    .getByRole("button", { name: "Load performance explanation" })
    .click();
  await expect(
    page.getByRole("region", { name: "SHAP feature contributions" }),
  ).toBeVisible({ timeout: 25000 });
  await page
    .getByRole("button", { name: "Downside Analysis", exact: true })
    .click();
  await page.getByRole("button", { name: "Load downside explanation" }).click();
  await expect(
    page.getByText("An increase moves the downside score higher.", {
      exact: false,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "SHAP feature contributions" }),
  ).toBeVisible({ timeout: 25000 });
  await page
    .getByRole("heading", { name: "ML-powered forecast" })
    .scrollIntoViewIfNeeded();
  await shot(page, "03-intelligence");
  await page
    .getByRole("heading", { name: "What influences this prediction?" })
    .evaluate((element) =>
      element.scrollIntoView({ block: "start", behavior: "instant" }),
    );
  await shot(page, "03b-shap");
  await page.getByRole("link", { name: "Compare this fund" }).click();
  await expect(
    page.getByRole("button", { name: "Generate comparison" }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Remove " + first.fund_name }),
  ).toBeVisible();
  await page
    .getByRole("searchbox", { name: "Search comparison funds" })
    .fill(second.fund_name);
  await page
    .getByRole("button", {
      name: new RegExp(second.fund_name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
    })
    .click();
  await expect(
    page.getByRole("button", { name: "Generate comparison" }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Generate comparison" }).click();
  await expect(
    page.getByRole("group", { name: "Normalized NAV, common base 100 chart" }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Fund comparison table" }),
  ).toBeVisible();
  await shot(page, "04-compare");
  await page
    .getByRole("heading", { name: "Historical performance comparison" })
    .evaluate((element) =>
      element.scrollIntoView({ block: "start", behavior: "instant" }),
    );
  await shot(page, "04b-comparison-results");
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Market Insights" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Monetary policy proxy", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", {
      name: "S&P Sri Lanka 20 year-to-date",
      exact: true,
    }),
  ).toBeVisible();
  await page
    .getByRole("group", { name: "Market date range" })
    .getByRole("button", { name: "6M" })
    .click();
  await shot(page, "05-market");
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Behind the Intelligence" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Held-out model evaluation" }),
  ).toBeVisible();
  await expect(page.getByText("-0.2102").first()).toBeVisible();
  await shot(page, "06-research");
  await page
    .getByRole("heading", { name: "Held-out model evaluation" })
    .evaluate((element) =>
      element.scrollIntoView({ block: "start", behavior: "instant" }),
    );
  await shot(page, "06b-evaluation");
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Behind the Intelligence", level: 1 }),
  ).toBeVisible();
});
test("mobile navigation, fund selection and responsive overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(
    page.getByRole("link", { name: "Explore Funds", exact: true }).first(),
  ).toBeVisible();
  await shot(page, "07-mobile-home");
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Fund Intelligence" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Select a fund" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: /Select ›/ })
    .first()
    .click();
  await expect(
    page.getByRole("group", { name: "NAV per unit chart" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBeTruthy();
  await shot(page, "08-mobile-intelligence");
});
test("unavailable backend has a retry state", async ({ page }) => {
  await page.route("**/api/v1/market", (route) => route.abort());
  await page.goto("/");
  await expect(
    page.getByRole("alert").filter({ hasText: "backend is unreachable" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
});
