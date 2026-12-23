import {defineConfig} from '@playwright/test';

export default defineConfig({
  testDir: './tests/browser',
  reporter: 'list',
  workers: 2,
  use: {
    baseURL: 'http://127.0.0.1:4173',
    viewport: {width: 1280, height: 900},
    trace: 'retain-on-failure',
  },
  projects: [
    {name: 'chromium', use: {browserName: 'chromium'}},
    {name: 'webkit', use: {browserName: 'webkit'}},
  ],
  webServer: {
    command: 'python3 -m http.server 4173 --bind 127.0.0.1 --directory _site',
    url: 'http://127.0.0.1:4173/calculators/',
    reuseExistingServer: false,
  },
});
