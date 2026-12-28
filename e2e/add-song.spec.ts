import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { pieces } from '../content/pieces';
import { STYLES, writeTab } from '../tests/tabtext';
import { autoPlay, openWithSim } from './helpers';

const sheet = (name: string): Buffer => readFileSync(new URL(`../tests/fixtures/sheets/${name}.png`, import.meta.url));
const piece = (id: string): (typeof pieces)[number] => pieces.find((p) => p.id === id)!;
const typed = (id: string): string => writeTab(piece(id), STYLES.classic);
const counts = (id: string): string => `${piece(id).bars.length} Bars, ${piece(id).bars.reduce((a, b) => a + b.notes.length, 0)} Notes`;

async function upload(page: Page, name: string, mimeType: string, buffer: Buffer): Promise<void> {
  await openWithSim(page, '/add/riffs');
  await page.getByTestId('file').setInputFiles({ name, mimeType, buffer });
  await expect(page.getByRole('heading', { name: 'Check What I Read' })).toBeVisible({ timeout: 60_000 });
}
async function saveAndPlay(page: Page, title: string, atLeast = 90): Promise<void> {
  await page.getByRole('button', { name: /Save and Play/ }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await autoPlay(page);
  await page.keyboard.press('Space');
  await expect(page.getByTestId('score')).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(1700);
  expect(Number(await page.getByTestId('score').innerText())).toBeGreaterThan(atLeast);
}

test('a pasted tab: fix a note, listen, save, play', async ({ page }) => {
  await openWithSim(page, '/add/riffs');
  await page.getByLabel('Or Paste a Typed Tab').fill(typed('g1-neon-sign'));
  await page.getByRole('button', { name: 'Turn It Into a Song' }).click();
  await expect(page.getByTestId('read-count')).toHaveText(counts('g1-neon-sign'));
  // Change the first note and take it back.
  const first = page.locator('#bar-0 .readbar .note').first();
  await first.click();
  const fret = page.getByRole('status', { name: 'Fret' });
  const was = await fret.innerText();
  await page.getByRole('button', { name: '+', exact: true }).click();
  await expect(fret).toHaveText(String(Number(was) + 1));
  await page.getByRole('button', { name: /Undo/ }).click();
  await page.keyboard.press('Escape');
  await page.getByLabel('Title').fill('Pasted Neon');
  await page.keyboard.press('Escape');
  await saveAndPlay(page, 'Pasted Neon');
});

test('a screenshot of a printed tab', async ({ page }) => {
  await upload(page, 'iron_stairs.png', 'image/png', sheet('g3-iron-stairs.gp-stems'));
  await expect(page.getByTestId('read-count')).toHaveText(counts('g3-iron-stairs'));
  await expect(page.locator('#bar-0 canvas.crop')).toBeVisible();
  await expect(page.getByLabel('Title')).toHaveValue('Iron Stairs');
  await expect(page.getByLabel('Beats per Minute')).toHaveValue('126');
  await page.getByLabel('Title').fill('Stairs From a Picture');
  await saveAndPlay(page, 'Stairs From a Picture');
});

test('a band score in ordinary notes: choose a part, then play it', async ({ page }) => {
  test.slow();
  await openWithSim(page, '/add/riffs');
  await page.getByTestId('file').setInputFiles({ name: 'neon_band.png', mimeType: 'image/png', buffer: readFileSync(new URL('../tests/fixtures/notes/g1-neon-sign.band-lily.png', import.meta.url)) });
  await expect(page.getByText('Which Part Do You Want to Play?')).toBeVisible({ timeout: 90_000 });
  // Singer, two guitars and bass; nobody can play the drums on a guitar. The guitar is chosen already.
  const parts = page.getByRole('radio');
  await expect(parts).toHaveCount(4);
  await expect(parts.nth(1)).toBeChecked();
  await expect(page.getByAltText('The name printed next to it')).toHaveCount(4);
  await parts.nth(3).check();
  await page.getByRole('button', { name: /Continue/ }).click();
  await expect(page.getByTestId('read-count')).toHaveText('8 Bars, 52 Notes');
  await page.getByRole('button', { name: 'Choose Another Part' }).click();
  await parts.nth(1).check();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('read-count')).toHaveText(counts('g1-neon-sign'));
  await expect(page.locator('#bar-0 canvas.crop')).toBeVisible();
  await page.getByLabel('Title').fill('Neon From Notes');
  await page.keyboard.press('Escape');
  await saveAndPlay(page, 'Neon From Notes');
});

test('PDFs: typed and scanned', async ({ page, browser }) => {
  const maker = await browser.newPage();
  await maker.setContent(`<pre style="font:12px 'DejaVu Sans Mono'">${typed('g1-neon-sign').replace(/</g, '&lt;')}</pre>`);
  const words = await maker.pdf({ format: 'A4' });
  await maker.setContent(`<img style="width:100%" src="data:image/png;base64,${sheet('r7-bends.gp-both').toString('base64')}">`);
  const scan = await maker.pdf({ format: 'A4' });
  await maker.close();
  await upload(page, 'neon.pdf', 'application/pdf', words);
  await expect(page.getByTestId('read-count')).toHaveText(counts('g1-neon-sign'));
  await page.getByRole('button', { name: 'Start Over' }).click();
  await page.getByTestId('file').setInputFiles({ name: 'scan.pdf', mimeType: 'application/pdf', buffer: scan });
  await expect(page.getByTestId('read-count')).toHaveText(counts('r7-bends'), { timeout: 60_000 });
});

test('several pages, and a file that is no tab', async ({ page }) => {
  await openWithSim(page, '/add/riffs');
  await page.getByTestId('file').setInputFiles([
    { name: 'page 2.png', mimeType: 'image/png', buffer: sheet('r7-bends.gp-both') }, { name: 'page 1.png', mimeType: 'image/png', buffer: sheet('g3-iron-stairs.gp-stems') },
  ]);
  await expect(page.getByTestId('read-count')).toContainText(`${piece('g3-iron-stairs').bars.length + piece('r7-bends').bars.length} Bars`, { timeout: 60_000 });
  await page.getByRole('button', { name: 'Start Over' }).click();
  await page.getByTestId('file').setInputFiles({ name: 'song.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('ID3 not really music, just enough bytes to look at') });
  await expect(page.getByRole('alert')).toBeVisible();
});

test('a bass tab lands on the thick strings', async ({ page }) => {
  await upload(page, 'bass.png', 'image/png', sheet('g3-iron-stairs.gp-bass'));
  await expect(page.getByTestId('remarks')).toContainText('This is a bass part');
  await page.getByLabel('Title').fill('Bass Stairs');
  await saveAndPlay(page, 'Bass Stairs');
});

test('drop D: tune first, then play', async ({ page }) => {
  await openWithSim(page, '/add/riffs');
  const low = ['e', 'B', 'G', 'D', 'A', 'D'].map((n, i) => `${n}|${i > 2 ? '-0---0---3---5---' : '-'.repeat(17)}|${i > 2 ? '-0-------0-------' : '-'.repeat(17)}|`).join('\n');
  await page.getByLabel('Or Paste a Typed Tab').fill(low);
  await page.getByRole('button', { name: 'Turn It Into a Song' }).click();
  await expect(page.locator('.songbar output')).toHaveText('Drop D');
  await page.getByLabel('Title').fill('Low Drop');
  await page.getByRole('button', { name: /Save and Play/ }).click();
  await expect(page.getByRole('alert').or(page.locator('.notice')).filter({ hasText: 'This Song Needs Drop D' })).toContainText('the low E string down to D2');
  await page.getByRole('button', { name: 'Tune Now' }).click();
  await expect(page.getByRole('heading', { name: 'Drop D Tuning' })).toBeVisible();
  await autoPlay(page);
  await expect(page.getByText('All Six in Tune.')).toBeVisible({ timeout: 60_000 });
  await page.getByRole('button', { name: /To the Song/ }).click();
  await expect(page.getByRole('heading', { name: 'Low Drop' })).toBeVisible();
  await expect(page.getByText('This Song Needs Drop D')).toHaveCount(0);
  await page.keyboard.press('Space');
  await expect(page.getByTestId('score')).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(1700);
  expect(Number(await page.getByTestId('score').innerText())).toBeGreaterThan(85);
  // Standard songs ask for standard tuning again.
  await page.evaluate(() => (location.hash = '/play/f3-first-frets'));
  await expect(page.getByText('Tune Back to Standard')).toBeVisible();
});
