/**
 * Abenteuer, Coins, Gacha und Sammlung auf dem Handy.
 * Prüft: Profil wird angelegt, Kampf gegen erzeugten Gegner, Pause + Fortsetzen, Sieg mit Belohnung,
 * drei Siege → Kapsel ziehen, Sammlung mit Level, Profil bleibt nach Neuladen.
 */
import { test, expect, devices, type Page } from '@playwright/test';
import { solve } from '../shared/src/sudoku';

async function readBoard(page: Page): Promise<number[]> {
  const labels = await page.locator('.board .cell').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? ''));
  return labels.map((l) => Number(l.match(/: (\d)$/)?.[1] ?? 0));
}

/** Setzt richtige Zahlen, bis der Kampf vorbei ist. */
async function winFight(page: Page) {
  for (let round = 0; round < 200; round++) {
    if (await page.locator('.overlay').isVisible()) break;
    const board = await readBoard(page);
    const sol = solve(board)!;
    const cell = board.findIndex((v) => v === 0);
    if (cell < 0) continue;
    await page.locator(`.board .cell[data-cell="${cell}"]`).tap();
    await page.getByRole('button', { name: `Zahl ${sol[cell]}`, exact: true }).tap();
    await expect(page.locator(`.board .cell[data-cell="${cell}"]`)).toHaveAttribute('aria-label', /: \d$/).catch(() => {});
  }
  await expect(page.getByText('Du hast gewonnen!')).toBeVisible();
}

test('Abenteuer, Coins und Gacha', async ({ browser }) => {
  const ctx = await browser.newContext({ ...devices['Pixel 7'] });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('/');
  await expect(page.getByRole('button', { name: /Abenteuer/ })).toContainText('Stufe 1');
  await expect(page.locator('.coins')).toContainText('0');
  await page.screenshot({ path: 'test-results/start-handy.png' });

  // --- Erster Kampf, mit Pause in der Mitte
  await page.getByRole('button', { name: /Abenteuer/ }).tap();
  await expect(page.getByText('Stufe 1')).toBeVisible();
  await page.screenshot({ path: 'test-results/abenteuer-handy.png' });
  await page.getByRole('button', { name: 'Kämpfen!' }).tap();
  await expect(page.locator('.board')).toBeVisible();
  await expect(page.locator('.fighter').nth(1)).toContainText(/Lv\. \d/);
  const board = await readBoard(page);
  const sol = solve(board)!;
  const cell = board.findIndex((v) => v === 0);
  await page.locator(`.board .cell[data-cell="${cell}"]`).tap();
  await page.getByRole('button', { name: `Zahl ${sol[cell]}`, exact: true }).tap();
  await expect(page.locator(`.board .cell[data-cell="${cell}"]`)).toHaveAttribute('aria-label', /: \d$/);
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/abenteuer-kampf.png' });
  const before = await readBoard(page);
  await page.getByRole('button', { name: 'Pause' }).tap();
  await expect(page.getByRole('button', { name: /Abenteuer/ })).toBeVisible();
  await page.getByRole('button', { name: /Abenteuer/ }).tap();
  await expect(page.locator('.board')).toBeVisible();
  expect(await readBoard(page)).toEqual(before);

  await winFight(page);
  await expect(page.locator('.reward')).toContainText('+1');
  await page.screenshot({ path: 'test-results/abenteuer-sieg.png' });

  // --- Zwei weitere Siege → 3 Coins
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: 'Nächster Kampf' }).tap();
    await expect(page.locator('.overlay')).toBeHidden();
    await winFight(page);
  }
  await page.getByRole('button', { name: 'Übersicht' }).tap();
  await expect(page.getByText('Stufe 4')).toBeVisible();
  await expect(page.locator('.coins')).toContainText('3');

  // --- Gacha
  await page.getByRole('button', { name: 'Zurück' }).tap();
  await page.getByRole('button', { name: /Gacha-Automat/ }).tap();
  await page.getByRole('button', { name: /Kapsel ziehen/ }).tap();
  await expect(page.getByText('Tippe auf die Kapsel!')).toBeVisible();
  await page.getByRole('button', { name: 'Kapsel öffnen' }).tap({ force: true }); // wackelt absichtlich
  await expect(page.locator('.reveal')).toBeVisible();
  await expect(page.locator('.reveal h2')).toContainText(/Neu:|schon da/);
  await page.waitForTimeout(700);
  await page.screenshot({ path: 'test-results/gacha-handy.png' });
  await page.getByRole('button', { name: 'Sammlung' }).tap();

  // --- Sammlung: Blubb hat EP gesammelt
  await expect(page.locator('.coins')).toContainText('0');
  await page.locator('.mcard', { hasText: 'Blubb' }).tap();
  await expect(page.locator('.detail')).toContainText('Heilquelle');
  await expect(page.locator('.detail .lvnum')).toContainText('Lv. 4');
  await page.screenshot({ path: 'test-results/sammlung-handy.png' });

  // --- Neu laden: alles noch da
  await page.reload();
  await expect(page.locator('.coins')).toContainText('0');
  await expect(page.locator('.mcard').filter({ hasText: 'Lv.' })).toHaveCount(await page.locator('.mcard:not(.locked)').count());
  expect(errors).toEqual([]);
});
