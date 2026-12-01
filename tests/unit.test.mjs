// node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { maxHr, baseMaxHr, maxHrSource, MaxHrLearner, zoneBounds, zoneOf, keytelKcalPerMin, bmi, pctOfMax } from '../js/physiology.js';
import { parseHeartRate } from '../js/ble.js';
import { AlertEngine } from '../js/alerts.js';

test('MaxHR: Tanaka (ชาย) และ Gulati (หญิง) และค่าที่กรอกเอง', () => {
  assert.equal(maxHr({ sex: 'M', age: 30 }), 187);
  assert.equal(maxHr({ sex: 'F', age: 30 }), 180);
  assert.equal(maxHr({ sex: 'M', age: 30, maxHr: 195 }), 195);
});

test('โซน Karvonen เมื่อมี RHR', () => {
  const b = zoneBounds({ sex: 'M', age: 30, rhr: 60 });
  assert.deepEqual(b, [124, 136, 149, 162, 174, 187]);
});

test('โซน %MaxHR เมื่อไม่มี RHR', () => {
  const b = zoneBounds({ sex: 'M', age: 30 });
  assert.deepEqual(b, [94, 112, 131, 150, 168, 187]);
});

test('zoneOf', () => {
  const b = [94, 112, 131, 150, 168, 187];
  assert.equal(zoneOf(0, b), 0);
  assert.equal(zoneOf(80, b), 1);
  assert.equal(zoneOf(112, b), 2);
  assert.equal(zoneOf(130, b), 2);
  assert.equal(zoneOf(131, b), 3);
  assert.equal(zoneOf(200, b), 5);
  assert.equal(pctOfMax(150, { sex: 'M', age: 30 }), 80);
});

test('Keytel kcal/นาที', () => {
  // ชาย 30 ปี 70 กก. HR 150 → (−55.0969 + 94.635 + 13.916 + 6.051) / 4.184 ≈ 14.22
  assert.ok(Math.abs(keytelKcalPerMin(150, { sex: 'M', age: 30, weight: 70 }) - 14.222) < 0.01);
  // หญิง 30 ปี 60 กก. HR 140 → (−20.4022 + 62.608 − 7.578 + 2.22) / 4.184 ≈ 8.807
  assert.ok(Math.abs(keytelKcalPerMin(140, { sex: 'F', age: 30, weight: 60 }) - 8.807) < 0.01);
  assert.equal(keytelKcalPerMin(150, { sex: 'M', age: 30 }), 0); // ไม่มีน้ำหนัก
  assert.equal(keytelKcalPerMin(40, { sex: 'M', age: 20, weight: 50 }), 0); // ไม่ติดลบ
  assert.equal(bmi({ weight: 70, height: 175 }), 22.9);
});

test('parseHeartRate uint8 / uint16', () => {
  assert.equal(parseHeartRate(new DataView(new Uint8Array([0x00, 72]).buffer)), 72);
  assert.equal(parseHeartRate(new DataView(new Uint8Array([0x01, 0x2c, 0x01]).buffer)), 300);
  assert.equal(parseHeartRate(new DataView(new Uint8Array([0x16, 155, 0x10, 0x03]).buffer)), 155);
});

const cfg = (o) => ({ debounceSec: 3, repeatSec: 10, touchZones: [4, 5], holdMin: 2, holdMax: 3, ...o });
function run(engine, seq, c) {
  // seq: [zone ต่อวินาที]
  const out = [];
  seq.forEach((z, i) => { const ev = engine.update(z, i * 1000, c); if (ev) out.push([i, ev.type, ev.zone]); });
  return out;
}

test('โหมดแตะโซน: ดังครั้งเดียวเมื่อเข้าโซนเป้าหมายนาน ≥3 วินาที', () => {
  const e = new AlertEngine();
  const ev = run(e, [3, 3, 3, 3, 4, 3, 4, 4, 4, 4, 4, 4, 5, 5, 5, 5], cfg({ mode: 'touch' }));
  assert.deepEqual(ev, [[9, 'touch', 4], [15, 'touch', 5]]); // Z3 ไม่ใช่เป้าหมาย, Z4 แวบเดียวไม่นับ
});

test('โหมดประคองโซน: low/high, เตือนซ้ำ และกลับเข้าช่วง', () => {
  const e = new AlertEngine();
  const seq = [2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 3, 3, 3, 3, 4, 4, 4, 4];
  const ev = run(e, seq, cfg({ mode: 'hold' }));
  assert.deepEqual(ev, [
    [7, 'low', 1],    // อยู่ Z1 ครบ 3 วินาที
    [17, 'low', 1],   // เตือนซ้ำหลัง 10 วินาที
    [21, 'ok', 3],    // กลับเข้าช่วง
    [25, 'high', 4],
  ]);
  assert.equal(e.cue, 'high');
});

test('maxHr ใช้ค่าที่วัดได้เมื่อสูงกว่าค่าพื้นฐาน', () => {
  assert.equal(maxHr({ sex: 'M', age: 30, maxHrLearned: 195 }), 195);
  assert.equal(maxHr({ sex: 'M', age: 30, maxHrLearned: 180 }), 187); // ต่ำกว่าสูตร → ใช้สูตร
  assert.equal(baseMaxHr({ sex: 'M', age: 30, maxHrLearned: 195 }), 187);
  assert.equal(maxHrSource({ sex: 'M', age: 30, maxHrLearned: 195 }), 'learned');
  assert.equal(maxHrSource({ sex: 'M', age: 30, maxHr: 200, maxHrLearned: 195 }), 'manual');
  assert.equal(maxHrSource({ sex: 'M', age: 30 }), 'formula');
  // โซน Karvonen ขยับตาม MaxHR ใหม่
  assert.deepEqual(zoneBounds({ sex: 'M', age: 30, rhr: 60, maxHrLearned: 197 }), [129, 142, 156, 170, 183, 197]);
});

test('MaxHrLearner', () => {
  const run = (seq, max = 187) => { const l = new MaxHrLearner(); let out = null; for (const hr of seq) { const n = l.push(hr, max); if (n) out = n; } return out; };
  assert.equal(run([185, 189, 190, 191, 190]), null);              // เกินแค่ 4 วินาที
  assert.equal(run([185, 189, 192, 191, 190, 193]), 189);          // ครบ 5 วินาที → ค่าต่ำสุดในช่วง
  assert.equal(run([180, 189, 190, 186, 191, 192, 190]), null);    // หลุดลงกลางทาง → เริ่มนับใหม่
  assert.equal(run([160, 190, 191, 192, 193, 194]), null);         // กระโดด +30 → ไม่นับค่านั้น เหลือ 4 วินาที
  assert.equal(run([235, 236, 237, 238, 239]), null);              // เกิน 230 = สัญญาณเพี้ยน
});
