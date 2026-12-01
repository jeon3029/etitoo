import { defineConfig, devices } from "@playwright/test";

// 운영과 같은 빌드(vite preview = workerd)로 E2E를 돌린다. DB는 .wrangler/e2e-state에 따로 둔다.
const PORT = 4173;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: `https://localhost:${PORT}`,
    ignoreHTTPSErrors: true,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "mobile-chrome", use: { ...devices["Pixel 7"] } },
    // iOS Safari 근사치. 고객 흐름만 확인한다 (실기기 확인은 따로 필요)
    { name: "iphone-webkit", use: { ...devices["iPhone SE"] }, testMatch: /customer\.spec\.ts/ },
  ],
  webServer: {
    command: `node e2e/reset-db.ts && npm run build && npx vite preview --port ${PORT} --strictPort`,
    url: `https://localhost:${PORT}/robots.txt`,
    ignoreHTTPSErrors: true,
    env: { E2E: "1" },
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
