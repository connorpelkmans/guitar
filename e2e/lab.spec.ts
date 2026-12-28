import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { autoPlay, openWithSim } from './helpers';

test('Test Lab: record, keep, export, and score the export on the command line', async ({ page }) => {
  await openWithSim(page, '/lab');
  const say = page.getByTestId('say');
  await expect(page.getByText(/labelled that way/)).toBeVisible();
  await autoPlay(page);

  // A muted string, and a clean chord.
  for (const [name, count] of [[/C chord, G string muted/, 5], [/G chord, clean/, 6]] as const) {
    await page.getByRole('button', { name }).first().click();
    await page.keyboard.press('Space');
    await expect(say).toHaveText('Did you play it like that?', { timeout: 15_000 });
    await page.keyboard.press('k');
    await expect(say).toHaveText(`I heard ${count} of ${count} right.`);
  }
  // Played to clicks.
  await page.getByRole('button', { name: / A string: open, 3, 5, 7, 12/ }).click();
  await page.keyboard.press('Space');
  await expect(say).toHaveText('Did you play it like that?', { timeout: 20_000 });
  await page.keyboard.press('k');
  await expect(say).toHaveText('I heard 5 of 5 right.');
  await expect(page.getByTestId('finished')).toHaveText('1 of 17 done');

  await expect(page.getByRole('button', { name: 'Export 3 takes' })).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export 3 takes' }).click()]);
  expect(download.suggestedFilename()).toMatch(/^fretcoach-takes-\d{4}-\d\d-\d\d\.zip$/);
  const file = join(mkdtempSync(join(tmpdir(), 'fretcoach-e2e-')), 'takes.zip');
  await download.saveAs(file);
  const text = execFileSync('npx', ['tsx', 'cli/fretcoach.ts', 'score', file], { encoding: 'utf8' });
  expect(text).toContain('SIMULATED takes: 3, 16 checks');
  expect(text).not.toContain('REAL takes');
  expect(text).toMatch(/muted string in a chord\s+1\s+0\s+0\s+0\s+100\.0%/);
  expect(text).toMatch(/note\s+5\s+0\s+0\s+0\s+100\.0%/);

  await page.getByRole('button', { name: 'Delete all' }).click();
  await page.getByRole('button', { name: 'Delete all 3' }).click();
  await expect(page.getByRole('button', { name: 'Export 0 takes' })).toBeDisabled();
});

test('Test Lab: a technique prompt is labelled and checked', async ({ page }) => {
  await openWithSim(page, '/lab');
  await autoPlay(page);
  await page.getByRole('button', { name: 'Everything' }).click();
  await page.getByRole('button', { name: /Bends at fret 7/ }).first().click();
  await page.keyboard.press('Space');
  await expect(page.getByTestId('say')).toHaveText('Did you play it like that?', { timeout: 25_000 });
  await page.keyboard.press('k');
  await expect(page.getByTestId('checks')).toContainText('bend: there');
});

test('Test Lab: stopping, and doing a take again', async ({ page }) => {
  await openWithSim(page, '/lab');
  await page.getByRole('button', { name: /Em chord, clean/ }).first().click();
  await page.keyboard.press('Space');
  await expect(page.getByTestId('say')).toHaveText('Strum now.');
  await page.keyboard.press('Space');
  await expect(page.getByTestId('say')).toHaveText('Press record, then strum.');
  await page.keyboard.press('Space');
  await page.keyboard.press('g');
  await expect(page.getByTestId('say')).toHaveText('Did you play it like that?', { timeout: 15_000 });
  await page.keyboard.press('r');
  await expect(page.getByTestId('say')).toHaveText('Strum now.');
  await expect(page.getByRole('button', { name: 'Export 0 takes' })).toBeVisible();
});
