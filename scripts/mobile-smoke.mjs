import { chromium, devices } from '@playwright/test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ ...devices['Pixel 7'] });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(process.env.DAYBOOK_URL || 'http://127.0.0.1:1420');
  await page.getByLabel('Note title').fill('A little space, wherever I am');
  await page
    .getByLabel('Note content')
    .fill(
      '## A small reminder\n\nTake a walk. Notice something good.\n\n- A quiet morning\n- A fresh page',
    );
  await page.getByRole('status').filter({ hasText: 'All changes saved' }).waitFor();
  assert.equal(await page.getByRole('banner', { name: 'Application title bar' }).count(), 0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await page.getByRole('heading', { name: 'A small reminder' }).waitFor();
  await page.getByRole('button', { name: 'Open journal', exact: true }).click();
  assert.match(await page.locator('.brand').innerText(), /Daybook/);
  const touch = await page.context().newCDPSession(page);
  const swipe = async (points) => {
    const [start, ...moves] = points;
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: start[0], y: start[1] }] });
    for (const [x, y] of moves) {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
      await page.waitForTimeout(30);
    }
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(250);
  };
  await page.waitForTimeout(250);
  await swipe([[180, 110], [170, 110]]);
  assert.ok(await page.locator('.app').evaluate(el => el.classList.contains('journal-open')), 'A short touch drag keeps the sidebar open');
  await swipe([[120, 350], [120, 320], [120, 270], [120, 220]]);
  assert.ok(await page.locator('.app').evaluate(el => el.classList.contains('journal-open')), 'Vertical scrolling keeps the sidebar open');
  await swipe([[180, 110], [150, 110], [110, 110], [70, 110], [20, 110]]);
  assert.ok(await page.locator('.app').evaluate(el => !el.classList.contains('journal-open')), 'Swiping left closes the sidebar');
  await page.getByRole('button', { name: 'Open journal', exact: true }).click();
  await page.getByRole('button', { name: 'Bluetooth sync', exact: true }).click();
  await page.getByRole('dialog').waitFor();
  await page.getByRole('button', { name: 'Close sync settings' }).click();
  await page.getByRole('button', { name: 'Today’s note' }).click();
  await page.getByRole('button', { name: 'Write', exact: true }).click();
  await page.reload();
  await page.waitForFunction(
    () =>
      document.querySelector('[aria-label="Note title"]').value === 'A little space, wherever I am',
  );
  await fs.mkdir('artifacts', { recursive: true });
  await page.screenshot({ path: 'artifacts/daybook-android-preview.png' });
  assert.deepEqual(errors, []);
  console.log(
    'PASS: phone layout, sidebar swipe dismissal, vertical gestures, Daybook branding, sync settings, Markdown, autosave, reload, and no horizontal overflow.',
  );
} finally {
  await browser.close();
}



