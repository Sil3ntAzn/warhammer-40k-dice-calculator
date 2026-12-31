const { defineConfig, devices } = require('@playwright/test');

const url = 'http://127.0.0.1:4174';
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;

module.exports = defineConfig({
  testDir: './tests/browser',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  workers: 1,
  use: {
    ...devices['Desktop Chrome'],
    baseURL: url,
    actionTimeout: 10_000,
    launchOptions: executablePath ? { executablePath } : {},
    trace: 'retain-on-failure'
  },
  webServer: {
    command: 'python -m http.server 4174 --bind 127.0.0.1',
    url,
    stderr: 'ignore',
    reuseExistingServer: !process.env.CI
  }
});
