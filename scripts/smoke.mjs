import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const browser = await chromium.launch({ headless: true });
try {
  const loadingPage = await browser.newPage({ javaScriptEnabled: false });
  await loadingPage.goto(process.env.DAYBOOK_URL || 'http://127.0.0.1:1420');
  assert.match(await loadingPage.getByRole('status').innerText(), /Opening your journal/);
  assert.equal(
    await loadingPage.evaluate(() => getComputedStyle(document.body).backgroundColor),
    'rgb(250, 249, 245)',
  );
  await loadingPage.close();
  const page = await browser.newPage({ viewport: { width: 1240, height: 820 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(process.env.DAYBOOK_URL || 'http://127.0.0.1:1420');
  await page.getByLabel('Note title').fill('A quieter kind of day');
  await page
    .getByLabel('Note content')
    .fill(
      '## Small things\n\nA walk outside. Coffee with a friend.\n\n- Finish the journal\n- Make time to read',
    );
  await page.getByRole('status').filter({ hasText: 'All changes saved' }).waitFor();
  await page.reload();
  await page.getByLabel('Note title').filter({ visible: true }).waitFor();
  await page.waitForFunction(
    () => document.querySelector('[aria-label="Note title"]').value === 'A quieter kind of day',
  );
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await page.getByRole('heading', { name: 'Small things' }).waitFor();
  await page.getByLabel('Search notes').fill('Coffee');
  await page.getByRole('button').filter({ hasText: 'A quieter kind of day' }).waitFor();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Back up notes' }).click();
  const saved = await download;
  const backup = JSON.parse(await fs.readFile(await saved.path(), 'utf8'));
  assert.equal(backup.notes.length, 1);
  await page.getByRole('button', { name: 'Write', exact: true }).click();
  await page.getByLabel('Search notes').fill('');
  await page.getByRole('button', { name: 'Previous day' }).click();
  await page.waitForFunction(
    () => document.querySelector('[aria-label="Note title"]').value === '',
  );
  await page.getByLabel('Note content').fill('Yesterday was a good day.');
  await page.getByRole('button', { name: 'Today’s note' }).click();
  await page.waitForFunction(
    () => document.querySelector('[aria-label="Note title"]').value === 'A quieter kind of day',
  );
  await page.getByRole('button', { name: 'Dismiss' }).click();
  await fs.mkdir('artifacts', { recursive: true });
  await page.screenshot({ path: 'artifacts/daybook.png', fullPage: true });
  await page.locator('input[type="file"]').setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        version: 1,
        notes: [
          { ...backup.notes[0], title: 'Must not replace existing title' },
          { date: '2020-01-01', title: 'Imported memory', body: 'A new beginning', updated_at: '' },
        ],
      }),
    ),
  });
  await page
    .getByRole('status')
    .filter({ hasText: 'Backup imported (1 entries processed)' })
    .waitFor();
  assert.equal(await page.getByLabel('Note title').inputValue(), 'A quieter kind of day');
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new Error('Simulated disk full');
    };
  });
  await page.getByLabel('Note content').fill('A thought that must not be lost.');
  await page.getByRole('button', { name: 'Previous day' }).click();
  await page.getByRole('alert').filter({ hasText: 'Simulated disk full' }).waitFor();
  assert.equal(
    await page.getByLabel('Note content').inputValue(),
    'A thought that must not be lost.',
  );
  assert.equal(await page.getByLabel('Note title').inputValue(), 'A quieter kind of day');
  assert.deepEqual(errors, []);
  console.log(
    'PASS: autosave, reload, Markdown preview, search, backup export/import, pending-save navigation, failed-save protection; no browser errors.',
  );
} finally {
  await browser.close();
}
