// End-to-end ด้วย Playwright + โหมดจำลอง (รัน: python3 -m http.server 8765 แล้ว node tests/e2e.mjs)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import assert from 'node:assert/strict';

const URL = process.env.URL || 'http://localhost:8765/?sim=manual';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && !/fonts\.g/.test(m.text()) && errors.push(m.text()));
page.on('response', (r) => r.status() >= 400 && !/fonts\.g/.test(r.url()) && errors.push(`${r.status()} ${r.url()}`));
await page.clock.install();
await page.goto(URL);
await page.waitForSelector('.card');

assert.equal(await page.locator('#ver').textContent(), 'v1.4.0', 'ต้องแสดงเลขเวอร์ชัน');
assert.ok(await page.locator('.brand img.logo').evaluate((i) => i.complete && i.naturalWidth > 0), 'โลโก้ต้องโหลดได้');
const cards = page.locator('.card');
assert.equal(await cards.count(), 6, 'ต้องมี 6 การ์ด');

// โปรไฟล์ 0 = นุ่น (หญิง 28, RHR 58 → Karvonen, hold Z2–Z3)
const b0 = await page.evaluate(() => {
  const p = __zb.store.active[0];
  return { name: p.name, mode: p.alert.mode };
});
assert.equal(b0.mode, 'hold');

const setAll = (hrs) => page.evaluate((h) => h.forEach((v, i) => __zb.setHr(i, v)), hrs);
// เริ่มเซสชัน
await page.click('#btnStart');
// นุ่น HR 100 (ต่ำกว่า Z2) ที่เหลือ HR ต่างๆ
for (let s = 0; s < 6; s++) { await setAll([100, 120, 140, 160, 175, 185]); await page.clock.runFor(1000); }

const zones = await cards.evaluateAll((els) => els.map((e) => e.dataset.zone));
console.log('zones', zones);
assert.ok(zones.every((z) => z !== '0'), 'ทุกการ์ดต้องมีโซน');
assert.equal(await cards.nth(0).getAttribute('data-zone'), '1');
assert.ok(await cards.nth(0).evaluate((e) => e.classList.contains('cue-low')), 'นุ่นต้องขึ้นป้าย เร่งขึ้น');

let log = await page.evaluate(() => __zb.alertLog.map((a) => `${a.name}:${a.type}:${a.zone}`));
console.log('alerts', log);
assert.ok(log.includes('นุ่น:low:1'));

// Christopher (index 3) touch Z5 → ดันขึ้น Z5
for (let s = 0; s < 4; s++) { await setAll([140, 120, 140, 195, 175, 185]); await page.clock.runFor(1000); }
log = await page.evaluate(() => __zb.alertLog.map((a) => `${a.name}:${a.type}:${a.zone}`));
console.log('alerts', log);
assert.ok(log.some((x) => x.startsWith('Christopher:touch:5')));
assert.ok(log.includes('นุ่น:ok:3') || log.includes('นุ่น:ok:2'), 'นุ่นกลับเข้าช่วงต้องมีเสียง ok');

await page.waitForTimeout(700);
await page.screenshot({ path: (process.env.SHOT || 'shot-board.png').replace('board', 'live') });

// สถิติ
const st = await page.evaluate(() => { const s = __zb.rt(1).stats; return { avg: Math.round(s.sum / s.count), max: s.max, kcal: s.kcal }; });
console.log('stats เบียร์', st);
assert.equal(st.avg, 120);
assert.equal(st.max, 120);
assert.ok(st.kcal > 0);
assert.equal(await cards.nth(1).locator('.avg').textContent(), '120');

// สัญญาณหาย > 5 วินาที → warn
await page.clock.runFor(6000);
assert.equal(await cards.nth(2).getAttribute('data-state'), 'warn');

await page.waitForTimeout(700);
await page.screenshot({ path: process.env.SHOT || 'shot-board.png' });

// จบเซสชัน → สรุป
await page.click('#btnEnd');
assert.ok(await page.locator('#dlgSummary').isVisible());
assert.equal(await page.locator('#smTable tr').count(), 7);
await page.screenshot({ path: (process.env.SHOT || 'shot-board.png').replace('board', 'summary') });
await page.click('#smClose');

// เปิดฟอร์มแก้ไข แล้วตรวจตารางโซน
await cards.nth(0).hover();
await cards.nth(0).locator('.act-edit').click();
const prev = await page.locator('#pfPreview').textContent();
assert.match(prev, /Karvonen/);
await page.fill('input[name="rhr"]', '');
assert.match(await page.locator('#pfPreview').textContent(), /%MaxHR/);
await page.screenshot({ path: (process.env.SHOT || 'shot-board.png').replace('board', 'profile') });

await page.click('#pfCancel');

// เรียนรู้ MaxHR: Christopher (index 3) MaxHR 191 จากสูตร
const chris = () => page.evaluate(() => { const p = __zb.store.active[3]; return { learned: p.maxHrLearned, status: document.querySelectorAll('.card')[3].querySelector('.status').textContent }; });
// ยังไม่ได้จับเวลา → ไม่เรียนรู้
for (let s = 0; s < 7; s++) { await page.evaluate(() => __zb.setHr(3, 197)); await page.clock.runFor(1000); }
assert.equal((await chris()).learned, null, 'ไม่จับเวลา ต้องไม่เรียนรู้');
await page.click('#btnStart');
for (let s = 0; s < 7; s++) { await page.evaluate(() => __zb.setHr(3, 197)); await page.clock.runFor(1000); }
const c = await chris();
console.log('christopher', c, await page.evaluate(() => __zb.maxLog));
assert.equal(c.learned, 197);
assert.match(c.status, /Max 197 \(วัดจริง\)/);
assert.equal(await cards.nth(3).locator('.pctv').textContent(), '100');
await page.waitForTimeout(300);
await page.screenshot({ path: (process.env.SHOT || 'shot-board.png').replace('board', 'maxhr') });
// รีเซ็ตในโปรไฟล์
await cards.nth(3).hover();
await cards.nth(3).locator('.act-edit').click();
await page.click('#pfResetMax');
await page.click('#pfForm button[type="submit"]');
assert.equal(await page.evaluate(() => __zb.store.active[3].maxHrLearned), null);

assert.deepEqual(errors, [], 'ไม่ควรมี error ใน console');
console.log('E2E OK');
await browser.close();
