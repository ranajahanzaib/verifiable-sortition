import { defineConfig } from '@playwright/test'
import { execFileSync } from 'node:child_process'

process.env.E2E_RPC_PORT ??= execFileSync(process.execPath, ['scripts/free-port.mjs'], {
  encoding: 'utf8',
}).trim()
export default defineConfig({
  testDir: './e2e',
  timeout: 60000,
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:4318', browserName: 'chromium', trace: 'retain-on-failure' },
  webServer: {
    command: 'bash scripts/e2e-server.sh',
    url: 'http://127.0.0.1:4318',
    reuseExistingServer: false,
    timeout: 90000,
  },
})
