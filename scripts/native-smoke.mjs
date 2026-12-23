import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
let browser;
for (let attempt = 0; attempt < 30; attempt++) {
  try {
    browser = await chromium.connectOverCDP('http://127.0.0.1:9223');
    break;
  } catch (error) {
    if (attempt === 29) throw error;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}
try {
  const page = browser.contexts()[0].pages()[0];
  await page.waitForFunction(() => {
    const title = document.querySelector('[aria-label="Note title"]');
    return title && !title.disabled;
  });
  const result = await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('list_notes'));
  assert.ok(Array.isArray(result));
  assert.equal(
    await page.evaluate(() => getComputedStyle(document.body).backgroundColor),
    'rgb(250, 249, 245)',
  );
  await page.waitForFunction(async () =>
    window.__TAURI_INTERNALS__.invoke('plugin:window|is_visible', { label: 'main' }),
  );
  const savedTitle = await page.getByLabel('Note title').inputValue();
  const savedBody = await page.getByLabel('Note content').inputValue();
  const selectedDate = await page.getByLabel('Go to date').getAttribute('data-date');
  const savedNote = result.find((note) => note.date === selectedDate);
  if (savedNote) {
    assert.equal(savedTitle, savedNote.title);
    assert.equal(savedBody, savedNote.body);
  }
  await page.reload();
  await page.getByRole('status').filter({ hasText: 'All changes saved' }).waitFor();
  await page.getByRole('button', { name: 'Maximize window', exact: true }).click();
  await page.getByRole('button', { name: 'Restore window', exact: true }).waitFor();
  assert.equal(
    await page.evaluate(() =>
      window.__TAURI_INTERNALS__.invoke('plugin:window|is_maximized', { label: 'main' }),
    ),
    true,
  );
  await page.getByRole('button', { name: 'Restore window', exact: true }).click();
  await page.getByRole('button', { name: 'Maximize window', exact: true }).waitFor();
  assert.equal(
    await page.evaluate(() =>
      window.__TAURI_INTERNALS__.invoke('plugin:window|is_maximized', { label: 'main' }),
    ),
    false,
  );
  assert.equal(await page.getByLabel('Note title').inputValue(), savedTitle);
  assert.equal(await page.getByLabel('Note content').inputValue(), savedBody);
  await page.getByRole('status').filter({ hasText: 'All changes saved' }).waitFor();
  await fs.mkdir('artifacts', { recursive: true });
  await page.screenshot({ path: 'artifacts/daybook-desktop.png' });
  if (process.argv.includes('--close')) {
    await page.getByRole('button', { name: 'Minimize window', exact: true }).click();
    await page.waitForFunction(async () =>
      window.__TAURI_INTERNALS__.invoke('plugin:window|is_minimized', { label: 'main' }),
    );
    const closed = page.waitForEvent('close');
    await page.evaluate(() => document.querySelector('[aria-label="Close window"]').click());
    await closed;
  }
  console.log(
    'PASS: desktop startup, SQLite bridge, saved-note reload, and maximize/restore controls.',
  );
} finally {
  await browser.close().catch(() => {});
}
