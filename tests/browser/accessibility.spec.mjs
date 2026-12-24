import {expect, test} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {globSync} from 'node:fs';

const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'];
const paths = globSync('**/*.html', {cwd: '_site'}).sort().map(
  file => '/' + file.replace(/(^|\/)index\.html$/, '$1'),
);

test.describe.configure({mode: 'parallel'});

test.beforeEach(async ({page}) => {
  // The audit covers the generated site. External media and embeds are outside
  // its control and must not make deployment depend on their availability.
  await page.route('**/*', route =>
    new URL(route.request().url()).origin === 'http://127.0.0.1:4174'
      ? route.continue()
      : route.abort(),
  );
});

async function audit(page, path) {
  const response = await page.goto(path, {waitUntil: 'load'});
  expect(response?.ok(), 'HTTP response for ' + path).toBe(true);
  if (path === '/posts.html') {
    await page.waitForURL('**/index.html#publications', {waitUntil: 'load'});
  }
  await page.evaluate(() => document.fonts.ready);
  const evidenceCount = page.locator('[data-evidence-count]');
  if (await evidenceCount.count()) await expect(evidenceCount).not.toBeEmpty();
  const results = await new AxeBuilder({page}).withTags(tags).analyze();
  return results.violations.map(({id, impact, nodes}) => ({
    path, id, impact, nodes: nodes.map(({target, failureSummary}) => ({target, failureSummary})),
  }));
}

// Scan every generated HTML page using desktop Chromium. Reuse a browser
// page within each batch to keep the audit practical as the library grows.
const batchSize = 12;
for (let offset = 0; offset < paths.length; offset += batchSize) {
  const batch = paths.slice(offset, offset + batchSize);
  test(`desktop accessibility pages ${offset + 1}-${offset + batch.length}`, async ({page}) => {
    test.setTimeout(180000);
    const violations = [];
    for (const path of batch) violations.push(...await audit(page, path));
    expect(violations).toEqual([]);
  });
}

test.describe('mobile accessibility', () => {
  test.use({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true});
  const mobilePaths = [
    '/', '/main_ru.html', '/blog/', '/calculators/', '/calculators/cha2ds2-vasc/',
    '/calculators/echocardiography-hemodynamics/', '/drugs/', '/evidence/', '/evidence/ru/',
    paths.find(path => /^\/blog\/(?!edit\/)[^/]+\/$/.test(path)),
    paths.find(path => /^\/drugs\/(?!edit\/)[^/]+\/$/.test(path)),
    paths.find(path => /^\/evidence\/weekly-digest\/\d+\/$/.test(path)),
  ].filter(Boolean);
  for (const path of mobilePaths) {
    test('mobile accessibility ' + path, async ({page}) => {
      expect(await audit(page, path)).toEqual([]);
    });
  }
});
