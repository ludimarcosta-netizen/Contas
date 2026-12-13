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
      NODE_OPTIONS: [process.env.NODE_OPTIONS, "--import=./tests/mock-reset-mail.mjs"].filter(Boolean).join(" "),
      PASSWORD_RESET_SECRET: "test-password-reset-secret".repeat(2),
      MS_GRAPH_TENANT_ID: "test-tenant",
      MS_GRAPH_CLIENT_ID: "test-client",
      MS_GRAPH_CLIENT_SECRET: "test-secret",
      MS_GRAPH_REMETENTE: "test@example.test",
      ACCOUNTING_TRAMITA_URL: "http://127.0.0.1:3107",
      ACCOUNTING_TRAMITA_PORTAL_URL: "http://127.0.0.1:3200",
      ACCOUNTING_TRAMITA_SECRET: "contas-test".repeat(4),
      ACCOUNTING_OLLAMA_URL: "http://127.0.0.1:3107",
    },
    timeout: 30000,
  },
});
