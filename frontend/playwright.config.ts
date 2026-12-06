import { defineConfig } from "@playwright/test";
const port = process.env.PLAYWRIGHT_PORT ?? "5173";
const url = "http://127.0.0.1:" + port;
export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  timeout: 60000,
  use: {
    baseURL: url,
    channel: process.env.PLAYWRIGHT_CHANNEL ?? "chrome",
    viewport: { width: 1440, height: 1000 },
    contextOptions: { reducedMotion: "reduce" },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    launchOptions: { args: ["--disable-background-networking"] },
  },
  webServer: {
    command: "npm run dev -- --port " + port,
    url,
    reuseExistingServer: true,
    env: { VITE_API_URL: process.env.VITE_API_URL ?? "http://127.0.0.1:8000" },
  },
});
