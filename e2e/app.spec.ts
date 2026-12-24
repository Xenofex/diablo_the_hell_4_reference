import { expect, test } from './fixtures';

test('perks table lists Gain Strength', async ({ page }) => {
  await page.goto('/#/');
  await expect(page.getByRole('link', { name: /The Hell 4 Reference/ })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Gain Strength', exact: true })).toBeVisible();
});

test('chatbot button copies the one-liner and the skill', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/#/');
  await page.getByRole('button', { name: 'Copy chatbot instructions' }).click();
  const panel = page.getByRole('dialog', { name: 'Share with a chatbot' });
  await expect(panel).toBeVisible();
  await expect(panel.getByText(/start at https:\/\/xenofex\.github\.io\/diablo_the_hell_4_reference\/llms\.txt/)).toBeVisible();

  await panel.getByRole('button', { name: 'Copy for chatbot' }).click();
  await expect(panel.getByRole('button', { name: 'Copied' })).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe(
      'For The Hell 4 questions, start at https://xenofex.github.io/diablo_the_hell_4_reference/llms.txt and follow the files it lists.',
    );

  await panel.getByRole('button', { name: 'Copy skill' }).click();
  await expect(panel.getByRole('button', { name: 'Copied' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('name: th4-reference');

  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
});

test('full-width toggle changes the layout', async ({ page }) => {
  await page.goto('/#/');
  const toggle = page.getByRole('button', { name: 'Full width' });
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('body')).toHaveClass(/full-width/);

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('body')).not.toHaveClass(/full-width/);

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('body')).toHaveClass(/full-width/);
});

test('perk search with no hit shows the empty state', async ({ page }) => {
  await page.goto('/#/');
  await page.getByRole('searchbox').fill('zzzz-no-such-perk');
  await expect(page).toHaveURL(/q=zzzz-no-such-perk/);
  await expect(page.getByText('Nothing matches these filters')).toBeVisible();
});

test('Gain Strength opens its detail and Back returns to the table', async ({ page }) => {
  await page.goto('/#/');
  await page.getByRole('link', { name: 'Gain Strength', exact: true }).click();
  await expect(page).toHaveURL(/\/perk\/PERK_GAIN_STRENGTH$/);
  await expect(page.getByRole('heading', { name: 'Gain Strength' })).toBeVisible();
  await expect(page.locator('code.pid')).toHaveText('PERK_GAIN_STRENGTH');

  await page.getByRole('button', { name: '← Back' }).click();
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.getByRole('link', { name: 'Gain Strength', exact: true })).toBeVisible();
});

test('spells page lists Fire Bolt and accepts a reference caster', async ({ page }) => {
  await page.goto('/#/spells');
  await expect(page.getByRole('heading', { name: 'Spells' })).toBeVisible();
  await expect(page.locator('.sp-title', { hasText: 'Fire Bolt' })).toBeVisible();
  await expect(page.getByText('1 / 20 / 40 / 60 / 80 / 100 / 150')).toBeVisible();

  await page.getByLabel('Reference caster').selectOption('Elementalist');
  await expect(page).toHaveURL(/ref=Elementalist/);
  await expect(page.locator('.sp-title', { hasText: 'Fire Bolt' })).toBeVisible();
});

test('traits page renders', async ({ page }) => {
  await page.goto('/#/traits');
  await expect(page.getByRole('heading', { name: 'Traits' })).toBeVisible();
  await expect(page.getByText('Chosen at character creation')).toBeVisible();
});

test('shrines page lists Mysterious and its message', async ({ page }) => {
  await page.goto('/#/shrines');
  await expect(page.getByRole('heading', { name: 'Shrines' })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Mysterious', exact: true })).toBeVisible();
  await expect(page.getByText('One can learn only by making mistakes')).toBeVisible();
  await expect(page.getByRole('cell', { name: "Murphy's", exact: true })).toBeVisible();
});

test('game changers page renders', async ({ page }) => {
  await page.goto('/#/game-changers');
  await expect(page.getByRole('heading', { name: 'Game Changers' })).toBeVisible();
  await expect(page.getByText(/At creation\s+mirrors/)).toBeVisible();
});

test('classes tab opens the Mage group', async ({ page }) => {
  await page.goto('/#/classes');
  await expect(page.getByRole('heading', { name: 'Classes' })).toBeVisible();
  await expect(page.getByText('The six base classes and their subclasses')).toBeVisible();

  await page.getByRole('tablist', { name: 'Base class' }).getByRole('button', { name: 'Mage', exact: true }).click();
  await expect(page).toHaveURL(/[?&]c=2(?:&|$)/);
  await expect(page.locator('.cls-mname', { hasText: 'Elementalist' })).toBeVisible();
});

test('item search opens Griswold\'s Fencer and its drop circumstances', async ({ page }) => {
  await page.goto('/#/items');
  await expect(page.getByRole('heading', { name: 'Items' })).toBeVisible();
  await page.getByRole('searchbox').fill('Fencer');
  await expect(page).toHaveURL(/q=Fencer/);

  const fencers = page.getByRole('link', { name: "Griswold's Fencer", exact: true });
  await expect(fencers.first()).toBeVisible();
  await fencers.first().click();
  await expect(page).toHaveURL(/#\/item\//);
  await expect(page.getByRole('heading', { name: "Griswold's Fencer" })).toBeVisible();
  await expect(page.getByText(/iLvl \d+/)).toBeVisible();
  await expect(page.getByText('2 · How to get it')).toBeVisible();

  await page.getByRole('link', { name: 'Drop Rules →' }).click();
  await expect(page).toHaveURL(/#\/items\/drop-rules$/);
  await expect(page.getByRole('heading', { name: 'Drop Rules' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /What a kill drops/ })).toBeVisible();
  await expect(page.getByText('Broad Sword').first()).toBeVisible();
  await expect(page.getByText('Exact stat gates, requirement cap, and cut from below')).toBeVisible();
  await expect(page.locator('details.rule-more').first()).not.toHaveAttribute('open');
});

test('unknown route shows the not-found page', async ({ page }) => {
  await page.goto('/#/no-such-page');
  await expect(page.getByText('Page not found')).toBeVisible();
});
