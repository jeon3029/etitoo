import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import tsconfigPaths from "vite-tsconfig-paths";
import { defineConfig } from "vitest/config";

export default defineConfig(async () => {
  const migrations = await readD1Migrations("./migrations");
  return {
    plugins: [
      tsconfigPaths(),
      cloudflareTest({
        main: "./tests/test-worker.ts",
        wrangler: { configPath: "./wrangler.jsonc" },
        miniflare: {
          bindings: {
            TEST_MIGRATIONS: migrations,
            SESSION_SECRET: "test-session-secret-0123456789abcdef0123456789",
            IP_HASH_SALT: "test-ip-salt",
            SITE_URL: "https://saju.example.com",
          },
        },
      }),
    ],
    test: {
      include: ["tests/**/*.test.{ts,tsx}"],
      setupFiles: ["./tests/apply-migrations.ts"],
    },
  };
});
