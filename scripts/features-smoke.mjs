import { chromium, devices } from '@playwright/test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const browser=await chromium.launch({headless:true});
try {
 for(const phone of [false,true]) {
  const context=await browser.newContext(phone?{...devices['Pixel 7'],timezoneId:'Europe/Berlin'}:{viewport:{width:1240,height:820},timezoneId:'Europe/Berlin'});
  const page=await context.newPage(), errors=[]; page.on('pageerror',e=>errors.push(e.message));
  await page.clock.setFixedTime(new Date('2026-11-30T12:00:00Z'));
  await page.addInitScript(()=>{if(!localStorage.getItem('daybook-preview-v1'))localStorage.setItem('daybook-preview-v1',JSON.stringify([
   {date:'2026-11-30',title:'Evening reflection',body:'A little space to reflect.',tags:['ideas'],updated_at:''},
   {date:'2026-11-29',title:'Walk by the river',body:'A quiet Sunday outside.',tags:['personal'],updated_at:''},
   {date:'2026-11-28',title:'Planning a project',body:'A new direction for work.',tags:['work'],updated_at:''},
   {date:'2025-01-01',title:'An older memory',body:'A fresh beginning.',tags:['work'],updated_at:''}
  ]));});
  await page.goto(process.env.DAYBOOK_URL || 'http://127.0.0.1:4173');
  const openRail=async()=>{if(phone && !(await page.locator('.app').evaluate(el=>el.classList.contains('journal-open'))))await page.getByRole('button',{name:'Open journal',exact:true}).click();};
  await page.getByLabel('Note title').waitFor();
  await page.getByLabel('Add a tag').fill(' #Work, Personal '); await page.getByLabel('Add a tag').press('Enter');
  await page.locator('.tags-editor .tag-chip').filter({hasText:'personal'}).waitFor();
  await page.getByRole('button',{name:'Remove tag ideas',exact:true}).click();
  await page.getByRole('status').filter({hasText:'All changes saved'}).waitFor();
  await openRail();
  const toggle=page.getByRole('button',{name:'Dark mode',exact:true}); await toggle.click();
  assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
  assert.equal(await page.evaluate(()=>getComputedStyle(document.body).backgroundColor),'rgb(29, 36, 30)');
  await page.reload(); await page.getByLabel('Note title').waitFor();
  assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
  assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('daybook-preview-v1')).find(n=>n.date==='2026-11-30').tags),['personal','work']);
  await openRail();
  await page.getByLabel('Search notes').fill('work');
  await page.waitForFunction(()=>document.querySelectorAll('.entries .entry').length===3);
  await page.getByRole('button',{name:'Filters',exact:true}).click();
  const setDate=async(label,date)=>{await page.getByRole('button',{name:label,exact:true}).click();const d=page.getByRole('dialog',{name:'Choose a day.'});await d.getByLabel('Jump to a date').fill(date);await d.getByRole('button',{name:'Go',exact:true}).click();await d.waitFor({state:'hidden'});};
  await setDate('Search from date','2026-11-29'); await setDate('Search to date','2026-11-30');
  await page.getByRole('group',{name:'Filter by tag'}).getByRole('button',{name:'#work',exact:true}).click();
  assert.equal(await page.locator('.entries .entry').count(),1);
  assert.match(await page.locator('.entries .entry').innerText(),/Evening reflection/);
  await page.getByRole('button',{name:'Clear search',exact:true}).click();
  await page.getByRole('button',{name:'Writing activity',exact:true}).click();
  const activity=page.getByRole('dialog',{name:'Your year in words.'}); await activity.waitFor();
  assert.equal(await activity.locator('.activity-grid button').count(),365);
  assert.equal(await activity.locator('.activity-stats > div').nth(0).locator('strong').innerText(),'3');
  assert.match(await activity.locator('.activity-stats > div').nth(2).innerText(),/3/);
  const bounds=await activity.boundingBox(), viewport=page.viewportSize();
  assert.ok(bounds.x>=0&&bounds.x+bounds.width<=viewport.width&&bounds.y+bounds.height<=viewport.height,'Activity dialog fits screen');
  await fs.mkdir('artifacts',{recursive:true}); await page.screenshot({path:`artifacts/features-${phone?'phone':'desktop'}-activity.png`});
  await activity.getByRole('button',{name:'Previous activity year'}).click();
  assert.equal(await activity.locator('.activity-stats > div').nth(0).locator('strong').innerText(),'1');
  await activity.getByRole('button',{name:'Previous activity year'}).click(); assert.equal(await activity.locator('.activity-grid button').count(),366);
  await activity.getByRole('button',{name:'Next activity year'}).click(); await activity.getByRole('button',{name:'Next activity year'}).click();
  await activity.locator('[data-activity-date="2026-11-29"]').click();
  await activity.waitFor({state:'hidden'}); assert.equal(await page.getByLabel('Note title').inputValue(),'Walk by the river');
  if(phone)await page.getByRole('button',{name:'Open journal',exact:true}).click();
  await page.getByRole('button',{name:'Writing activity',exact:true}).click();
  await activity.locator('[data-activity-date="2026-11-29"]').focus(); await page.keyboard.press('ArrowUp'); await page.keyboard.press('Enter');
  await activity.waitFor({state:'hidden'}); assert.equal(await page.getByLabel('Note title').inputValue(),'Planning a project');
  await fs.writeFile(`.tools/features-${phone?'phone':'desktop'}-notes.json`,JSON.stringify(await page.evaluate(()=>JSON.parse(localStorage.getItem('daybook-preview-v1')))));
  if(!phone){await page.getByRole('button',{name:'Back up notes',exact:true}).click();}
  await openRail(); await page.getByRole('button',{name:'Dark mode',exact:true}).click();
  assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
  await page.screenshot({path:`artifacts/features-${phone?'phone':'desktop'}-light.png`});
  assert.deepEqual(errors,[]); await context.close();
 }
 console.log('PASS: tags add/remove/persist, dark theme persistence, combined text/tag/date search, annual activity statistics, leap year, keyboard/day navigation, desktop and phone layout.');
} finally {await browser.close();}
