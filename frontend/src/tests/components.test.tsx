import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import App from "../App";
import { FundTable } from "../components/funds/FundTable";
import { FinancialChart } from "../components/charts/FinancialChart";
import { commonDates, inRange, monthSeries } from "../utils/dates";
import { change, dateLabel, money, number } from "../utils/formatting";
import type { Fund } from "../types";

const record: Fund = {
  fund_id: "sample",
  fund_name: "Sample research fund",
  fund_category: null,
  management_company: null,
  date: "2026-08-31",
  nav_per_unit: null,
  total_nav_reported: 0,
  unit_holders: null,
  return_1m_pct: -0.64,
  return_3m_pct: null,
  return_6m_pct: 0,
  currency: "LKR_reported",
  source_pdf: "sample.pdf",
  source_page: 1,
  missing_fields: ["nav_per_unit"],
  active_status_verified: false,
};
describe("financial presentation", () => {
  it("preserves observed zeroes, signed changes and missing values", () => {
    expect(money(null)).toBe("—");
    expect(number(0)).toBe("0.00");
    expect(change(-1.25)).toBe("-1.25%");
    expect(change(1.25)).toBe("+1.25%");
    expect(dateLabel("2026-03-31")).toBe("31 Mar 2026");
    render(
      <MemoryRouter>
        <FundTable funds={[record]} />
      </MemoryRouter>,
    );
    expect(screen.getByText("-0.64%")).toBeVisible();
    expect(screen.getByText("LKR 0.00")).toBeVisible();
    expect(screen.getByRole("link", { name: "Analyze Fund" })).toHaveAttribute(
      "href",
      "/funds/sample",
    );
  });
  it("exposes a chart summary and keeps missing months as gaps", () => {
    const months = monthSeries([
      { date: "2025-12-31", value: 2 },
      { date: "2026-02-28", value: 4 },
    ]);
    expect(months[1]).toEqual({ date: "2026-01-31", row: undefined });
    expect(inRange("2025-12-31", "2026-02-28", "3M")).toBe(true);
    expect(commonDates([["2026-02-28", "2026-01-31"], ["2026-02-28"]])).toEqual(
      ["2026-02-28"],
    );
    render(
      <FinancialChart
        title="Fund NAV"
        data={months.map(({ date, row }) => ({
          date,
          nav: row?.value ?? null,
        }))}
        series={[{ key: "nav", name: "NAV", color: "#153e30" }]}
      />,
    );
    expect(
      screen.getByRole("group", { name: "Fund NAV chart" }),
    ).toBeInTheDocument();
  });
});
it("renders a keyboard-accessible responsive menu and navigates", async () => {
  const user = userEvent.setup();
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { enabled: false } } })
      }
    >
      <MemoryRouter initialEntries={["/"]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const menu = screen.getByRole("button", { name: "Open navigation" });
  await user.click(menu);
  expect(menu).toHaveAttribute("aria-expanded", "true");
  const nav = screen.getByRole("navigation", { name: "Main navigation" });
  await user.click(
    [...nav.querySelectorAll("a")].find(
      (link) => link.textContent === "Market Insights",
    )!,
  );
  expect(
    await screen.findByRole("heading", { name: "Market Insights", level: 1 }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Open navigation" }),
  ).toHaveAttribute("aria-expanded", "false");
});
