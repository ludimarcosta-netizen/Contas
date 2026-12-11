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
    env: { COOKIE_SECURE: "false" },
    timeout: 30000,
  },
});
