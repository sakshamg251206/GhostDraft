import { expect, test, type Page } from '@playwright/test';

const NOTES =
  'This week a customer told us they almost churned because onboarding took three weeks. ' +
  'We rebuilt the setup flow and now new teams are live in two days.';

const DRAFTS = {
  drafts: [
    {
      angle: 'story',
      hook: 'A customer almost left us.',
      body: 'Onboarding took three weeks.\n\nWe fixed it.',
      cta: 'How long is yours?',
    },
    {
      angle: 'contrarian',
      hook: 'Features don’t prevent churn.',
      body: 'Fast onboarding does.',
      cta: '',
    },
    {
      angle: 'insight',
      hook: 'Time-to-value is the metric.',
      body: 'Three weeks became two days.',
      cta: 'What would you cut?',
    },
  ],
};

async function mockGenerate(page: Page, status = 200, body: unknown = DRAFTS) {
  await page.route('**/api/generate', (route) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) }),
  );
}

test('landing page explains the product and leads into the studio', async ({ page }) => {
  // Catches runtime errors and Content-Security-Policy violations in the production build.
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('You have ideas.');
  await expect(
    page.getByText('three LinkedIn post drafts written in your own voice'),
  ).toBeVisible();

  await page.getByRole('link', { name: 'Start drafting' }).first().click();
  await expect(page).toHaveURL(/#\/studio$/);
  await expect(page.getByRole('heading', { name: /Speak your mind/ })).toBeVisible();
  await expect(page.getByLabel('Your notes')).toBeVisible();
  expect(errors).toEqual([]);
});

test('generates three drafts, saves them to the library and allows deleting', async ({ page }) => {
  await mockGenerate(page);
  await page.goto('/#/studio');

  await page.getByLabel('Your notes').fill(NOTES);
  await expect(page.locator('#notesMeta')).toContainText('ready');
  await page.getByRole('button', { name: /Write my drafts/ }).click();

  await expect(page.getByRole('heading', { name: 'Your drafts are ready.' })).toBeVisible();
  const cards = page.locator('#resultsRegion .draft-card');
  await expect(cards).toHaveCount(3);
  await expect(cards.first()).toContainText('Story-led');
  await expect(cards.first()).toContainText('A customer almost left us.');

  await page.getByRole('link', { name: /Library/ }).click();
  await expect(page.locator('#libraryList .draft-card')).toHaveCount(3);
  await expect(page.locator('#libraryCount')).toHaveText('3');

  await page.getByRole('button', { name: /Delete Story-led draft/ }).click();
  await expect(page.locator('#libraryList .draft-card')).toHaveCount(2);
});

test('blocks generation until there is enough to work with', async ({ page }) => {
  let called = false;
  await page.route('**/api/generate', (route) => {
    called = true;
    return route.abort();
  });
  await page.goto('/#/studio');
  await page.getByLabel('Your notes').fill('Too short');
  await page.getByRole('button', { name: /Write my drafts/ }).click();
  await expect(page.locator('.toast')).toContainText('at least 10 words');
  expect(called).toBe(false);
});

test('shows a recoverable error when the server fails', async ({ page }) => {
  await mockGenerate(page, 503, {
    error: { code: 'not_configured', message: 'The server has no GEMINI_API_KEY configured.' },
  });
  await page.goto('/#/studio');
  await page.getByLabel('Your notes').fill(NOTES);
  await page.getByRole('button', { name: /Write my drafts/ }).click();

  const alert = page.getByRole('alert');
  await expect(alert).toContainText('We couldn’t write your drafts');
  await expect(alert).toContainText('GEMINI_API_KEY');
  await expect(alert.getByRole('button', { name: 'Try again' })).toBeVisible();
});

test('saves a voice profile and reflects it in the studio', async ({ page }) => {
  await page.goto('/#/studio');
  await expect(page.locator('#profileBanner')).toContainText('add a few of your past posts');

  await page.getByRole('link', { name: 'Add writing samples' }).click();
  await page
    .getByLabel('Your writing samples')
    .fill(
      'We shipped our biggest release yet and here is what I learned.\n---\nHiring is a product problem, not a recruiting problem.',
    );
  await page.getByRole('button', { name: 'Save voice profile' }).click();

  await expect(page).toHaveURL(/#\/studio$/);
  await expect(page.locator('#profileBanner')).toContainText('based on 2 sample posts');
});

test('keeps unsent notes across a reload', async ({ page }) => {
  await page.goto('/#/studio');
  await page.getByLabel('Your notes').fill(NOTES);
  await page.waitForTimeout(600);
  await page.reload();
  await expect(page.getByLabel('Your notes')).toHaveValue(NOTES);
});

test('has no horizontal overflow', async ({ page }) => {
  for (const path of ['/', '/#/studio', '/#/profile', '/#/library']) {
    await page.goto(path);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow, `overflow on ${path}`).toBeLessThanOrEqual(0);
  }
});
