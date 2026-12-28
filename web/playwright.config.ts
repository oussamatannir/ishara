import { defineConfig } from "@playwright/test";

/** SITE=https://... tests a website that is already online instead of the local build. */
const site = process.env.SITE;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  retries: process.env.CI ? 2 : 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: "line",
  use: { baseURL: site ?? "http://localhost:5185" },
  webServer: site ? undefined : { command: "npm run preview", url: "http://localhost:5185", reuseExistingServer: true },
  projects: [
    { name: "laptop", use: { viewport: { width: 1280, height: 580 } } },
    { name: "phone", use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } },
  ],
});
