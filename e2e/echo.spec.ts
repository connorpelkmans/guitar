import { expect, test } from '@playwright/test';
import { autoPlay, dock, openWithSim } from './helpers';

test('echo mode answers with the note that was played', async ({ page }) => {
  await openWithSim(page, '/echo');
  await expect(page.getByText('experimental')).toBeVisible();
  await expect(page.getByText('Wear headphones.')).toBeVisible();
  await page.keyboard.press('Space');
  await page.keyboard.press('g');
  await expect(page.getByTestId('echo-note')).toHaveText('D3');
  await expect(page.getByTestId('echo-lag')).toContainText(/\d+ ms after/);
  await dock(page).getByRole('button', { name: 'Free play' }).click();
  await dock(page).getByRole('button', { name: 'low E' }).click();
  await expect(page.getByTestId('echo-note')).toHaveText('E2');
  await page.getByLabel('Octave').selectOption({ label: 'one up' });
  await dock(page).getByRole('button', { name: 'low E' }).click();
  await expect(page.getByTestId('echo-note')).toHaveText('E3');
  await page.getByRole('heading', { name: 'Echo mode' }).click();
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: /Start echo/ })).toBeVisible();
});

test('notes go to a MIDI instrument, and none is left hanging', async ({ page }) => {
  // A pretend MIDI port: headless Chrome has none.
  await page.addInitScript(() => {
    const sent: number[][] = [];
    (window as unknown as { sent: number[][] }).sent = sent;
    const port = { id: 'p1', name: 'Test piano', send: (b: number[]) => void sent.push([...b]) };
    navigator.requestMIDIAccess = () => Promise.resolve({ outputs: new Map([['p1', port]]), inputs: new Map(), sysexEnabled: false, onstatechange: null } as unknown as MIDIAccess);
  });
  await openWithSim(page, '/echo');
  await page.getByRole('button', { name: 'Send to a MIDI instrument' }).click();
  await expect(page.getByLabel('MIDI out')).toHaveValue('p1');
  await page.keyboard.press('Space');
  await autoPlay(page);
  const sent = (): Promise<number[][]> => page.evaluate(() => (window as unknown as { sent: number[][] }).sent);
  await expect.poll(async () => (await sent()).filter((b) => b[0] === 0x90).length, { timeout: 15_000 }).toBeGreaterThanOrEqual(4);
  await page.getByRole('heading', { name: 'Echo mode' }).click();
  await page.keyboard.press('Space');
  await page.waitForTimeout(300);
  const all = await sent();
  expect(all.filter((b) => b[0] === 0x90).slice(0, 4).map((b) => b[1])).toEqual([50, 52, 55, 57]);
  expect(all.filter((b) => b[0] === 0x90).length).toBe(all.filter((b) => b[0] === 0x80).length);
});

test('no MIDI permission is explained', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.requestMIDIAccess = () => Promise.reject(new DOMException('no', 'SecurityError'));
  });
  await openWithSim(page, '/echo');
  await page.getByRole('button', { name: 'Send to a MIDI instrument' }).click();
  await expect(page.getByText('Chrome didn’t allow MIDI.')).toBeVisible();
});
