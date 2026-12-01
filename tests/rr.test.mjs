import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMeasurement, HrDevice } from '../js/ble.js';
import { FastHr } from '../js/rr.js';

const dv = (...b) => new DataView(new Uint8Array(b).buffer);
const u16 = (v) => [v & 0xff, v >> 8];
const rrRaw = (ms) => u16(Math.round((ms * 1024) / 1000));

test('parseMeasurement: ไม่มี RR / มี RR / Energy + RR / HR uint16 + RR', () => {
  assert.deepEqual(parseMeasurement(dv(0x00, 72)), { hr: 72, rr: [] });
  assert.deepEqual(parseMeasurement(dv(0x10, 120, ...rrRaw(500))), { hr: 120, rr: [500] });
  assert.deepEqual(parseMeasurement(dv(0x10, 150, ...rrRaw(400), ...rrRaw(402))), { hr: 150, rr: [400, 402] });
  assert.deepEqual(parseMeasurement(dv(0x18, 130, ...u16(345), ...rrRaw(460))), { hr: 130, rr: [460] });
  assert.deepEqual(parseMeasurement(dv(0x11, ...u16(180), ...rrRaw(333))), { hr: 180, rr: [333] });
});

test('FastHr: RR คงที่ / ค่าเพี้ยนถูกปัดทิ้ง / HR เปลี่ยนจริง', () => {
  const f = new FastHr();
  let v;
  for (let i = 0; i < 5; i++) v = f.push(500);
  assert.equal(v, 120);
  assert.equal(f.push(300), 120, 'จังหวะเพี้ยน 1 ครั้งต้องถูกปัดทิ้ง');
  assert.equal(f.push(5000), 120, 'นอกช่วง 270–2000 ms ไม่นับ');
  for (let i = 0; i < 3; i++) v = f.push(400); // เปลี่ยน 20% → รับทันที
  assert.equal(v, 150);
  const g = new FastHr();
  for (let i = 0; i < 5; i++) g.push(600); // 100 bpm
  g.push(380); g.push(380);
  assert.equal(g.bpm(), 100, 'กระโดด 37% สองครั้งยังไม่เชื่อ');
  assert.equal(g.push(380), 158, 'ครั้งที่ 3 ติดกัน = เปลี่ยนจริง → เริ่มใหม่');
});

function fakeDevice() {
  const t = new EventTarget();
  t.id = 'x'; t.name = 'COOSPO H9Z';
  return t;
}
function feed(d, bytes) {
  const out = [];
  const h = (e) => out.push(e.detail);
  d.addEventListener('hr', h);
  d._onValue({ target: { value: dv(...bytes) } });
  d.removeEventListener('hr', h);
  return out[0];
}

test('HrDevice: ใช้ RR เมื่อมี และกลับไปใช้ค่าสายคาดเมื่อไม่มีหรือปิดโหมดไว', () => {
  const d = new HrDevice(fakeDevice());
  // สายคาดยังเฉลี่ยอยู่ที่ 130 แต่หัวใจจริงเร่งขึ้นเป็น 150 แล้ว (RR 400)
  feed(d, [0x10, 130, ...rrRaw(400)]);
  feed(d, [0x10, 132, ...rrRaw(400)]);
  assert.equal(feed(d, [0x10, 135, ...rrRaw(400)]), 150);
  assert.equal(d.rrActive, true);
  // แพ็กเก็ตที่ไม่มี RR → ใช้ค่าไวล่าสุด
  assert.equal(feed(d, [0x00, 138]), 150);
  // ไม่มี RR นานเกิน 5 แพ็กเก็ต → กลับไปใช้ค่าสายคาด
  for (let i = 0; i < 5; i++) feed(d, [0x00, 140]);
  assert.equal(feed(d, [0x00, 141]), 141);
  assert.equal(d.rrActive, false);
  // ปิดโหมดไว
  const e = new HrDevice(fakeDevice());
  e.fastMode = false;
  assert.equal(feed(e, [0x10, 130, ...rrRaw(400)]), 130);
  assert.equal(e.rrActive, false);
});
