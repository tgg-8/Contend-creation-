/**
 * Komplette Partie mit zwei Geräten: Handy (Pixel 7) und iPad (Querformat).
 * Prüft: Raum per Link, Monster, Einstellungen, falsche Zahl, Verbindungsabbruch + Rückkehr, Sieg, Belohnung, Revanche.
 */
import { test, expect, devices, type Page } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { solve } from '../shared/src/sudoku';

/** Liest das eigene Brett aus der Oberfläche (nur sichtbare Zahlen). */
async function readBoard(page: Page): Promise<number[]> {
  const labels = await page.locator('.board .cell').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? ''));
  return labels.map((l) => Number(l.match(/: (\d)$/)?.[1] ?? 0));
}

async function placeDigit(page: Page, cell: number, value: number, force = false) {
  await page.locator(`.board .cell[data-cell="${cell}"]`).tap({ force });
  await page.getByRole('button', { name: `Zahl ${value}`, exact: true }).tap({ force });
}

test('ganze Partie auf Handy und iPad', async ({ browser }) => {
  const phoneCtx = await browser.newContext({ ...devices['Pixel 7'] });
  const padCtx = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const phone = await phoneCtx.newPage();
  const errors: string[] = [];
  phone.on('pageerror', (e) => errors.push(e.message));

  // --- Raum erstellen und per Link beitreten
  await phone.goto('/');
  await phone.getByRole('button', { name: 'Duell erstellen' }).tap();
  await phone.waitForURL(/\/r\/[A-Z0-9]{4}$/);
  const link = phone.url();

  let pad = await padCtx.newPage();
  pad.on('pageerror', (e) => errors.push(e.message));
  await pad.goto(link);
  await expect(pad.getByText('Fairness')).toBeVisible();

  // --- Profil
  await phone.getByPlaceholder('Name', { exact: true }).fill('Lena');
  await phone.getByRole('button', { name: 'Glimmi' }).tap();
  await pad.getByPlaceholder('Name', { exact: true }).fill('Tom');
  await pad.getByPlaceholder('Monstername').fill('Knuddel');
  await expect(phone.locator('.th').nth(1)).toHaveText('Tom');

  // --- Voreinstellung: beide sehen sie
  await pad.getByRole('button', { name: 'Großer Vorteil' }).tap();
  await expect(phone.getByRole('button', { name: 'Großer Vorteil' })).toHaveClass(/active/);
  // Für einen schnellen Test: Toms Tier hat nur wenig Lebenspunkte
  const hpTom = phone.locator('.table .stepper').nth(1);
  for (let i = 0; i < 20; i++) {
    const before = await hpTom.locator('span').innerText();
    if (before === '30') break;
    await hpTom.getByRole('button', { name: '−' }).tap();
    await expect(hpTom.locator('span')).not.toHaveText(before);
  }
  await expect(pad.locator('.table .stepper').nth(1)).toContainText('30');

  // --- Beide bestätigen
  await phone.getByRole('button', { name: 'Bereit!' }).tap();
  await pad.getByRole('button', { name: 'Bereit!' }).tap();
  await expect(phone.locator('.board')).toBeVisible();
  await expect(pad.locator('.board')).toBeVisible();
  await expect(phone.locator('.fighter').nth(1)).toContainText('Knuddel');

  const givens = await readBoard(phone);
  const solution = solve(givens)!;
  expect(solution).not.toBeNull();
  const empties = givens.map((v, i) => (v === 0 ? i : -1)).filter((i) => i >= 0);

  // --- Falsche Zahl: wird nicht eingetragen, 3 Felder zurück
  const wrongCell = empties[0];
  const wrong = (solution[wrongCell] % 9) + 1;
  await placeDigit(phone, wrongCell, wrong);
  await expect(phone.getByText('3 Felder zurück')).toBeVisible();
  expect((await readBoard(phone))[wrongCell]).toBe(0);
  await expect(phone.locator('.track')).toContainText('0/30'); // Netto-Fortschritt fällt nicht unter 0 in der Anzeige

  // --- Eine richtige Zahl: Schaden beim Gegner
  await placeDigit(phone, empties[1], solution[empties[1]]);
  await expect(phone.locator(`.board .cell[data-cell="${empties[1]}"]`)).toHaveAttribute('aria-label', new RegExp(`: ${solution[empties[1]]}$`));
  await expect(pad.locator('.fighter').first().locator('.bar')).not.toContainText('/ 30', { timeout: 1 }).catch(() => {});
  const padHp = await pad.locator('.fighter').first().locator('.bar span').innerText();
  expect(Number(padHp.split('/')[0])).toBeLessThan(30);

  // --- Notizmodus
  await phone.locator(`.board .cell[data-cell="${empties[2]}"]`).tap();
  await phone.getByRole('button', { name: /Notizen/ }).tap();
  await phone.getByRole('button', { name: 'Zahl 5', exact: true }).tap();
  await expect(phone.locator(`.board .cell[data-cell="${empties[2]}"] .notes`)).toContainText('5');
  await phone.getByRole('button', { name: /Notizen/ }).tap();

  // --- Verbindungsabbruch: iPad schließt die Seite → Pause; Rückkehr ohne Verlust
  const padBoardBefore = await readBoard(pad);
  await pad.close();
  await expect(phone.getByText('Pause')).toBeVisible({ timeout: 15_000 });
  await placeDigit(phone, empties[3], solution[empties[3]], true); // in der Pause ignoriert
  await phone.waitForTimeout(500);
  expect((await readBoard(phone))[empties[3]]).toBe(0);
  pad = await padCtx.newPage();
  await pad.goto(link);
  await expect(pad.locator('.board')).toBeVisible();
  await expect(phone.getByText('Pause')).toBeHidden();
  expect(await readBoard(pad)).toEqual(padBoardBefore);
  await expect(pad.locator('.fighter').first()).toContainText('Knuddel');

  // --- Sieg: richtige Zahlen setzen, bis Toms Tier besiegt ist
  for (const cell of empties.slice(3)) {
    if (await phone.getByText('Du hast gewonnen!').isVisible()) break;
    await placeDigit(phone, cell, solution[cell]);
    await expect(phone.locator(`.board .cell[data-cell="${cell}"]`)).toHaveAttribute('aria-label', /: \d$/);
  }
  await expect(phone.getByText('Du hast gewonnen!')).toBeVisible();
  await expect(pad.getByText('Lena hat gewonnen!')).toBeVisible();
  await expect(phone.locator('.overlay table')).toContainText('Fehler');
  // Belohnung: zwei verschiedene Profile → Sieger 2 Coins, Verlierer 1 Coin
  await expect(phone.locator('.reward')).toContainText('+2');
  await expect(pad.locator('.reward')).toContainText('+1');
  await expect(phone.locator('.overlay')).toContainText('Glimmi');
  await phone.screenshot({ path: 'test-results/sieg-handy.png' });
  await pad.screenshot({ path: 'test-results/sieg-ipad.png' });

  // --- Revanche: beide wieder in der Lobby, Einstellungen bleiben
  await pad.getByRole('button', { name: 'Revanche!' }).tap();
  await expect(phone.getByText('Fairness')).toBeVisible();
  await expect(pad.getByText('Fairness')).toBeVisible();
  await expect(phone.locator('.table .stepper').nth(1)).toContainText('30');

  // --- Dritte Person wird abgewiesen
  const third = await (await browser.newContext()).newPage();
  await third.goto(link);
  await expect(third.getByText('Dieser Raum ist schon voll.')).toBeVisible();

  expect(errors).toEqual([]);
});

test('Lösungen stecken nicht im App-Code', async () => {
  const pool = JSON.parse(readFileSync('shared/src/puzzles.json', 'utf8')) as Record<string, { p: string; s: string }[]>;
  test.skip(!!process.env.E2E_BASE_URL, 'prüft den lokalen Build');
  const js = readdirSync('dist/assets').filter((f) => f.endsWith('.js')).map((f) => readFileSync(`dist/assets/${f}`, 'utf8')).join('');
  for (const list of Object.values(pool)) for (const e of list) expect(js.includes(e.s)).toBe(false);
});
