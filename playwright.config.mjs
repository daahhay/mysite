import {defineConfig} from '@playwright/test';

export default defineConfig({
  testDir: './tests/browser',
  reporter: 'list',
  workers: process.env.CI ? 4 : 2,
  use: {
    baseURL: 'http://127.0.0.1:4173',
    viewport: {width: 1280, height: 900},
    trace: 'retain-on-failure',
  },
  projects: [
    {name: 'chromium', testIgnore: '**/accessibility.spec.mjs', use: {browserName: 'chromium'}},
    {name: 'webkit', testIgnore: '**/accessibility.spec.mjs', use: {browserName: 'webkit'}},
    {
      name: 'accessibility',
      testMatch: '**/accessibility.spec.mjs',
      use: {browserName: 'chromium', baseURL: 'http://127.0.0.1:4174'},
    },
  ],
  webServer: [
    {
      command: 'python3 scripts/build_test_site.py && python3 -m http.server 4173 --bind 127.0.0.1 --directory _test_site',
      url: 'http://127.0.0.1:4173/blog/fixture-article/',
      reuseExistingServer: false,
    },
    {
      command: 'python3 -m http.server 4174 --bind 127.0.0.1 --directory _site',
      url: 'http://127.0.0.1:4174/',
      reuseExistingServer: false,
    },
  ],
});
