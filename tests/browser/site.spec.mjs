import {expect, test} from '@playwright/test';

const digestPath = '/evidence/weekly-digest/001/';
const fixtureDoi = '10.0000/fixture-report';
const fixturePath = '/evidence/publications/fixture-report/';

test('calculator search shows direct matches and restores the preferred view', async ({page}) => {
  await page.goto('/calculators/');
  const search = page.getByRole('searchbox', {name: 'Find a calculator'});
  const folders = page.locator('#calculator-folders');
  const list = page.locator('#calculator-list');
  const matches = list.locator('.calculator-row:visible');
  await expect(page.getByRole('button', {name: 'Folders', exact: true})).toHaveAttribute('aria-pressed', 'true');
  await expect(folders).toBeVisible();

  await search.fill('CHA2DS2');
  await expect(folders).toBeHidden();
  await expect(list).toBeVisible();
  await expect(matches).toHaveCount(1);
  await expect(matches.getByRole('link')).toHaveAttribute('href', '/calculators/cha2ds2-vasc/');

  await search.fill('');
  await expect(folders).toBeVisible();
  await expect(list).toBeHidden();

  await page.getByRole('button', {name: 'List', exact: true}).click();
  await page.reload();
  await expect(page.getByRole('button', {name: 'List', exact: true})).toHaveAttribute('aria-pressed', 'true');
  await search.fill('no-such-calculator-000');
  await expect(page.locator('#library-empty')).toBeVisible();
  await search.fill('');
  await expect(folders).toBeHidden();
  await expect(list).toBeVisible();
  await expect(matches.first()).toBeVisible();
});

test('calculate, copy, edit and reset a calculator result', async ({page}) => {
  // Capture clipboard calls in the browser so the test is independent of
  // operating-system permissions and never changes the user's clipboard.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        async writeText(text) {
          window.copiedResult = text;
        },
      },
    });
  });
  await page.goto('/calculators/cha2ds2-vasc/');
  const age = page.getByLabel('Age', {exact: true});
  const result = page.locator('#calculator-result');
  const copy = page.getByRole('button', {name: 'Copy result'});
  await expect(result).toContainText('Awaiting patient inputs');
  await expect(copy).toBeHidden();
  await expect(page.locator('.calculator-evidence time')).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}$/);
  await expect(page.locator('.calculator-evidence')).toContainText('2023 ACC/AHA/ACCP/HRS');

  await age.fill('75');
  for (const field of ['female', 'hf', 'htn', 'diabetes', 'stroke', 'vascular']) {
    await page.locator(`input[name="${field}"][value="0"]`).check();
  }
  await page.getByRole('button', {name: 'Calculate result'}).click();
  await expect(result.locator('.score')).toHaveText('2');
  await expect(result).toContainText('of 9 points');

  await copy.click();
  await expect(page.locator('.copy-status')).toHaveText('Copied');
  const copied = await page.evaluate(() => window.copiedResult);
  expect(copied).toContain('CHA₂DS₂-VASc');
  expect(copied).toContain('of 9 points');
  expect(copied).toContain('Stroke risk factor score');

  // A blocked clipboard must still provide a manual-copy fallback.
  await page.evaluate(() => {
    navigator.clipboard.writeText = async () => { throw new Error('Clipboard unavailable'); };
  });
  await copy.click();
  await expect(page.locator('.copy-status')).toContainText('Result selected');
  expect(await page.evaluate(() => window.getSelection().toString())).toContain('Stroke risk factor score');

  await age.fill('64');
  await expect(result).toContainText('Awaiting patient inputs');
  await expect(copy).toBeHidden();
  await page.getByRole('button', {name: 'Calculate result'}).click();
  await expect(result.locator('.score')).toHaveText('0');
  await page.getByRole('button', {name: 'Reset', exact: true}).click();
  await expect(age).toHaveValue('');
  await expect(page.locator('input[type="radio"]:checked')).toHaveCount(0);
  await expect(result).toContainText('Awaiting patient inputs');
  await expect(copy).toBeHidden();
  await expect(page.locator('.copy-status')).toBeEmpty();
});

test.describe('mobile echocardiography results', () => {
  test.use({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true});

  test('live result dock updates, opens, closes and resets', async ({page}) => {
    await page.goto('/calculators/echocardiography-hemodynamics/');
    const dock = page.locator('#echo-mobile-dock');
    const dialog = page.getByRole('dialog', {name: 'Calculator results'});
    const map = dock.locator('.echo-mobile-metric').filter({hasText: 'MAP'});
    const sbp = page.getByLabel('Systolic blood pressure', {exact: true});
    const dbp = page.getByLabel('Diastolic blood pressure', {exact: true});
    await expect(dock).toBeHidden();
    await expect(page.getByRole('button', {name: 'Calculate result'})).toHaveCount(0);

    await sbp.fill('120');
    await dbp.fill('60');
    await expect(dock).toBeVisible();
    await expect(dock).toBeInViewport();
    await expect(map).toContainText('80.00 mmHg');
    await sbp.fill('150');
    await expect(map).toContainText('90.00 mmHg');
    await expect(dock).toBeInViewport();

    await dock.getByRole('button', {name: 'All results'}).click();
    await expect(dialog).toBeVisible();
    await expect(dock).toBeHidden();
    await expect(dialog.locator('#calculator-result .result-metric').filter({
      hasText: 'Mean arterial pressure (MAP)',
    })).toContainText('90.00 mmHg');
    await dialog.getByRole('button', {name: 'Close'}).click();
    await expect(dialog).toBeHidden();
    await expect(dock).toBeVisible();
    await expect(map).toContainText('90.00 mmHg');

    await page.getByRole('button', {name: 'Reset', exact: true}).click();
    await expect(dock).toBeHidden();
    await expect(sbp).toHaveValue('');
    await expect(dbp).toHaveValue('');
    await expect(page.locator('#calculator-result')).toContainText('Awaiting patient inputs');
  });
});

test('evidence search, facets, empty results and filter reset', async ({page}) => {
  await page.goto(digestPath);
  const library = page.locator('[data-evidence-library]');
  const search = library.getByRole('searchbox', {name: 'Search publications'});
  const topic = library.locator('select[name="topic"]');
  const count = library.locator('[data-evidence-count]');
  const publication = library.locator('.evidence-publication');
  await expect(count).toHaveText(/Matches · \d+/);
  const initialCount = await count.textContent();

  await search.fill(fixtureDoi);
  await expect(count).toHaveText('Matches · 1');
  await expect(publication).toHaveCount(1);
  await expect(publication.locator('.evidence-title')).toHaveAttribute('href', fixturePath);
  await expect(page).toHaveURL(/q=10.0000%2Ffixture-report/);

  await topic.selectOption('heart-failure');
  await expect(count).toHaveText('Matches · 0');
  await expect(library.locator('[data-evidence-results]')).toContainText('No matching publications.');
  await topic.selectOption('lipid-management-prevention');
  await expect(count).toHaveText('Matches · 1');
  await expect(publication).toHaveCount(1);
  await publication.getByRole('button', {name: 'Publication details'}).click();
  await expect(publication.getByRole('button', {name: 'Publication details'})).toHaveAttribute('aria-expanded', 'true');

  await library.getByRole('button', {name: 'Reset filters'}).click();
  await expect(search).toHaveValue('');
  await expect(topic).toHaveValue('');
  await expect(count).toHaveText(initialCount);
});

test('evidence language switching preserves filters and opens the translated publication', async ({page}) => {
  await page.goto(digestPath);
  const library = page.locator('[data-evidence-library]');
  await library.locator('input[name="q"]').fill(fixtureDoi);
  await library.locator('select[name="topic"]').selectOption('lipid-management-prevention');
  await expect(library.locator('[data-evidence-count]')).toHaveText('Matches · 1');
  await page.locator('[data-evidence-language][hreflang="ru"]').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(library.locator('input[name="q"]')).toHaveValue(fixtureDoi);
  await expect(library.locator('select[name="topic"]')).toHaveValue('lipid-management-prevention');
  await expect(library.locator('.evidence-publication')).toHaveCount(1);
  await library.locator('.evidence-title').click();
  await expect(page).toHaveURL(/\/evidence\/ru\/publications\/fixture-report\/$/);
  await expect(page.getByText('Русский тестовый обзор.', {exact: false})).toBeVisible();
  await page.locator('[data-evidence-language][hreflang="en"]').click();
  await expect(page).toHaveURL(/\/evidence\/publications\/fixture-report\/$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByText('English fixture overview.', {exact: false})).toBeVisible();
});
