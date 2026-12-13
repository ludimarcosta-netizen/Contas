import { defineConfig } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.DATA_FILE ??= join(tmpdir(), "portal-e2e-" + randomUUID(), "portal.sqlite");

export default defineConfig({
  testDir: "tests",
  workers: 1,
  use: { baseURL: "http://127.0.0.1:3106", viewport: { width: 390, height: 844 } },
  webServer: {
    command: "node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3106",
    url: "http://127.0.0.1:3106",
    env: {
      COOKIE_SECURE: "false",
      ACCOUNTING_TRAMITA_URL: "http://127.0.0.1:3107",
      ACCOUNTING_TRAMITA_PORTAL_URL: "http://127.0.0.1:3200",
      ACCOUNTING_TRAMITA_SECRET: "contas-test".repeat(4),
      ACCOUNTING_OLLAMA_URL: "http://127.0.0.1:3107",
    },
    timeout: 30000,
  },
});
