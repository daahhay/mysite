import {expect, test} from '@playwright/test';

const articlePath = '/blog/fixture-article/';
const articleRuPath = '/blog/fixture-article-ru/';
const dosePath = '/drugs/fixture-drug/';
const headingName = 'Section 25: Fixture heading';

// Avoid scroll animation timing when checking the final heading and contents position.
test.use({reducedMotion: 'reduce'});

test('blog article switches between its English and Russian versions', async ({page}) => {
  await page.goto(articlePath);
  const title = page.locator('.article-head h1');
  const languages = page.locator('nav.article-languages');
  const english = languages.getByRole('link', {name: 'EN'});
  const russian = languages.getByRole('link', {name: 'RU'});

  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(title).toHaveText('English fixture article');
  await expect(english).toHaveAttribute('aria-current', 'page');
  await expect(russian).toHaveAttribute('href', articleRuPath);
  await russian.click();

  await expect(page).toHaveURL(new RegExp(articleRuPath + '$'));
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(title).toHaveText('Русская тестовая статья');
  await expect(russian).toHaveAttribute('aria-current', 'page');
  await expect(english).not.toHaveAttribute('aria-current', 'page');
  await expect(english).toHaveAttribute('href', articlePath);
  await expect(page.locator('.article-toc h2')).toHaveText('Содержание');
  await english.click();

  await expect(page).toHaveURL(new RegExp(articlePath + '$'));
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(title).toHaveText('English fixture article');
  await expect(english).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('.article-toc h2')).toHaveText('Contents');
});

test('heading buttons copy the published article and section URLs', async ({page}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {async writeText(value) { window.copiedHeadingLink = value; }},
    });
  });
  await page.goto(articlePath + '?ref=test#section-1');
  const status = page.locator('.reader-copy-status');
  const heading = page.getByRole('heading', {name: headingName, exact: true});
  const sectionButton = heading.getByRole('button', {name: 'Copy link to section: ' + headingName});
  await sectionButton.focus();
  await page.keyboard.press('Enter');
  await expect(status).toHaveText('Link copied');
  expect(await page.evaluate(() => window.copiedHeadingLink))
    .toBe('https://tamerlanerdniev.ru' + articlePath + '#section-25');
  expect(new URL(page.url()).hash).toBe('#section-1');

  await page.getByRole('button', {name: 'Copy link to section: Fixture detail'}).click();
  expect(await page.evaluate(() => window.copiedHeadingLink))
    .toBe('https://tamerlanerdniev.ru' + articlePath + '#heading-fixture-detail');

  await page.getByRole('button', {name: 'Copy article link', exact: true}).click();
  expect(await page.evaluate(() => window.copiedHeadingLink))
    .toBe('https://tamerlanerdniev.ru' + articlePath);
});

test('long desktop contents scroll independently and jump to a heading', async ({page}) => {
  await page.goto(articlePath);
  const contents = page.getByRole('complementary', {name: 'Contents'});
  const list = contents.locator('ol');
  const link = contents.getByRole('link', {name: headingName, exact: true});

  await expect(contents).toBeVisible();
  await list.scrollIntoViewIfNeeded();
  await list.hover();
  expect(await list.evaluate(el => el.scrollHeight)).toBeGreaterThan(
    await list.evaluate(el => el.clientHeight),
  );

  const before = await page.evaluate(() => window.scrollY);
  const listBefore = await list.evaluate(el => el.scrollTop);
  await page.mouse.wheel(0, 400);
  await expect.poll(() => list.evaluate(el => el.scrollTop)).toBeGreaterThan(listBefore);
  expect(Math.abs(await page.evaluate(() => window.scrollY) - before)).toBeLessThan(3);

  const anchor = await link.getAttribute('href');
  await link.click();
  await expect.poll(() => new URL(page.url()).hash).toBe(anchor);
  await expect(page.locator('.article-body ' + anchor)).toBeInViewport();
  await expect(link).toHaveAttribute('aria-current', 'location');
});

test.describe('mobile article and drug pages', () => {
  test.use({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true});

  test('mobile contents opens a scrollable dialog and navigates to the selected heading', async ({page}) => {
    await page.goto(articlePath);
    const open = page.getByRole('button', {name: 'Contents', exact: true});
    const dialog = page.getByRole('dialog', {name: 'Contents'});
    await expect(open).toBeVisible();
    await expect(dialog).toBeHidden();
    await open.tap();
    await expect(dialog).toBeVisible();

    const list = dialog.locator('.article-toc ol');
    expect(await list.evaluate(el => el.scrollHeight)).toBeGreaterThan(
      await list.evaluate(el => el.clientHeight),
    );
    const link = dialog.getByRole('link', {name: headingName, exact: true});
    const anchor = await link.getAttribute('href');
    await link.tap();
    await expect(dialog).toBeHidden();
    await expect.poll(() => new URL(page.url()).hash).toBe(anchor);
    const heading = page.locator('.article-body ' + anchor);
    await expect(heading).toBeInViewport();
    await expect(heading).toBeFocused();
    const width = await heading.evaluate(el => el.getBoundingClientRect().width);

    await open.tap();
    await expect(dialog).toBeVisible();
    await expect.poll(async () => Math.abs(
      await heading.evaluate(el => el.getBoundingClientRect().width) - width,
    )).toBeLessThan(1);
    await expect(link).toHaveAttribute('aria-current', 'location');
    await expect(link).toBeInViewport();
    await dialog.getByRole('button', {name: 'Close', exact: true}).tap();
    await expect(dialog).toBeHidden();
    await expect.poll(() => new URL(page.url()).hash).toBe(anchor);
  });

  test('mobile section copy offers a selectable Russian link when clipboard access fails', async ({page}) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: {async writeText() { throw new Error('Clipboard unavailable'); }},
      });
    });
    await page.goto(articleRuPath);
    await page.getByRole('button', {name: 'Скопировать ссылку на раздел: Заголовок'}).tap();
    const field = page.getByRole('textbox', {name: 'Постоянная ссылка'});
    const url = 'https://tamerlanerdniev.ru' + articleRuPath + '#section-1';
    await expect(field).toBeFocused();
    await expect(field).toHaveValue(url);
    expect(await field.evaluate(input => input.value.slice(input.selectionStart, input.selectionEnd))).toBe(url);
    await expect(page.locator('.reader-copy-status')).toHaveText('Скопируйте выделенную ссылку');
  });

  test('mobile drug dose calculator updates amounts and volumes, validates inputs and clears values', async ({page}) => {
    await page.goto(dosePath);
    const chapters = page.locator('.drug-chapters');
    const calculator = page.locator('.dose-calculator');
    const result = calculator.getByRole('status');
    const weight = calculator.getByLabel('Weight, kg', {exact: true});
    const low = calculator.getByLabel('Dose / lower end', {exact: true});
    const high = calculator.getByLabel('Upper end (optional)', {exact: true});
    const basis = calculator.getByRole('combobox', {name: 'Dose basis', exact: true});
    const unit = calculator.getByRole('combobox', {name: 'Dose unit', exact: true});
    const time = calculator.getByRole('combobox', {name: 'Time basis', exact: true});
    const concentration = calculator.getByLabel('Final concentration (optional)', {exact: true});
    const concentrationUnit = calculator.getByRole('combobox', {name: 'Concentration unit', exact: true});
    const amount = result.locator('strong').first();
    const volume = result.locator('.dose-volume');

    await expect(chapters).not.toHaveAttribute('open', '');
    await chapters.locator('summary').tap();
    await chapters.getByRole('link', {name: 'Quick dose calculation'}).tap();
    await expect.poll(() => new URL(page.url()).hash).toBe('#dose-calculator');
    await expect(chapters).not.toHaveAttribute('open', '');
    await expect(result).toContainText('Enter the dose');
    await expect(low).toHaveAttribute('inputmode', 'decimal');

    // Synthetic numbers exercise unit conversion only, independent of drug dosing guidance.
    await weight.fill('70');
    await low.fill('1');
    await high.fill('2');
    await unit.selectOption('mcg');
    await time.selectOption('minute');
    await concentration.fill('10');
    await concentrationUnit.selectOption('mg');

    await expect(amount).toHaveText('4200–8400 mcg/h');
    await expect(volume).toHaveText('0.42–0.84 mL/h');
    await expect(result).toBeInViewport();
    expect(await calculator.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);

    await weight.fill('80');
    await expect(amount).toHaveText('4800–9600 mcg/h');
    await expect(volume).toHaveText('0.48–0.96 mL/h');
    await expect(result).toBeInViewport();

    await concentrationUnit.selectOption('units');
    await expect(result).toContainText('Units cannot be converted to mg or mcg');
    await expect(amount).toHaveCount(0);
    await concentrationUnit.selectOption('mg');
    await expect(volume).toHaveText('0.48–0.96 mL/h');

    await high.fill('0.5');
    await expect(result).toContainText('upper end must not be below the lower end');
    await expect(amount).toHaveCount(0);
    await high.fill('');

    await basis.selectOption('fixed');
    await expect(weight).toBeDisabled();
    await unit.selectOption('mg');
    await time.selectOption('dose');
    await low.fill('2,5');
    await concentration.fill('5');
    await expect(amount).toHaveText('2.5 mg');
    await expect(volume).toHaveText('0.5 mL');
    await concentration.fill('');
    await expect(result).toContainText('Enter a concentration to calculate volume');
    await expect(volume).toHaveCount(0);

    await calculator.getByRole('button', {name: 'Clear values'}).tap();
    await expect(weight).toBeEnabled();
    await expect(weight).toHaveValue('');
    await expect(low).toHaveValue('');
    await expect(high).toHaveValue('');
    await expect(concentration).toHaveValue('');
    await expect(basis).toHaveValue('kg');
    await expect(unit).toHaveValue('mg');
    await expect(time).toHaveValue('dose');
    await expect(result).toContainText('Enter the dose');
    await expect(amount).toHaveCount(0);
  });

  test('mobile drug preset protects configured values and allows return to manual calculation', async ({page}) => {
    await page.goto(dosePath);
    const calculator = page.locator('.dose-calculator');
    const regimen = calculator.getByRole('combobox', {name: 'Regimen', exact: true});
    const weight = calculator.getByLabel('Weight, kg', {exact: true});
    const low = calculator.getByLabel('Dose / lower end', {exact: true});
    const high = calculator.getByLabel('Upper end (optional)', {exact: true});
    const unit = calculator.getByRole('combobox', {name: 'Dose unit', exact: true});
    const basis = calculator.getByRole('combobox', {name: 'Dose basis', exact: true});
    const time = calculator.getByRole('combobox', {name: 'Time basis', exact: true});
    const result = calculator.getByRole('status');
    await regimen.selectOption({label: 'Arithmetic example'});

    await expect(low).toHaveValue('1');
    await expect(high).toHaveValue('2');
    await expect(low).toHaveAttribute('readonly', '');
    await expect(high).toHaveAttribute('readonly', '');
    await expect(unit).toBeDisabled();
    await expect(basis).toBeDisabled();
    await expect(time).toBeDisabled();
    await expect(weight).toBeEnabled();
    await expect(result).toContainText('Enter the dose');
    await weight.fill('70');
    await expect(result.locator('strong').first()).toHaveText('70–140 mg');
    await expect(result.locator('.dose-volume')).toHaveText('7–14 mL');

    await regimen.selectOption('');
    await expect(low).toBeEditable();
    await expect(high).toBeEditable();
    await expect(unit).toBeEnabled();
    await expect(basis).toBeEnabled();
    await expect(time).toBeEnabled();
    await expect(low).toHaveValue('');
    await expect(result).toContainText('Enter the dose');
  });
});
