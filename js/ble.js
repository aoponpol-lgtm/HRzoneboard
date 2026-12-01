// เชื่อมต่อสายคาดอกผ่าน Web Bluetooth (Heart Rate Service มาตรฐาน 0x180D / 0x2A37)

import { FastHr } from './rr.js?v=1.4.0';

export const HR_SERVICE = 'heart_rate';
export const HR_CHAR = 'heart_rate_measurement';

// byte 0 = flags; bit0 = 1 → ค่า HR เป็น uint16, 0 → uint8
export function parseHeartRate(dv) {
  const flags = dv.getUint8(0);
  return flags & 0x01 ? dv.getUint16(1, true) : dv.getUint8(1);
}

// อ่านข้อมูลทั้งหมด: { hr, rr: [ms...] }
// flags: bit0 = HR uint16, bit3 = มี Energy Expended (2 byte), bit4 = มี RR (uint16 หน่วย 1/1024 วินาที)
export function parseMeasurement(dv) {
  const flags = dv.getUint8(0);
  const wide = flags & 0x01;
  const hr = wide ? dv.getUint16(1, true) : dv.getUint8(1);
  let i = wide ? 3 : 2;
  if (flags & 0x08) i += 2;
  const rr = [];
  if (flags & 0x10) for (; i + 1 < dv.byteLength; i += 2) rr.push(Math.round((dv.getUint16(i, true) * 1000) / 1024));
  return { hr, rr };
}

export function bluetoothSupport() {
  if (!window.isSecureContext) return { ok: false, reason: 'insecure' };
  if (!navigator.bluetooth) return { ok: false, reason: 'browser' };
  return { ok: true };
}

export class HrDevice extends EventTarget {
  static async request() {
    const device = await navigator.bluetooth.requestDevice({
      filters: [{ services: [HR_SERVICE] }],
    });
    const d = new HrDevice(device);
    await d.connect();
    return d;
  }

  constructor(device) {
    super();
    this.device = device;
    this.status = 'idle';
    this.retry = 0;
    this.manual = false;
    this.fastMode = true;   // ใช้ RR ถ้าสายคาดส่งมา
    this.rrActive = false;  // ตอนนี้กำลังใช้ค่าจาก RR อยู่หรือไม่
    this.noRR = 0;
    this.fast = new FastHr();
    this._onValue = (e) => {
      const m = parseMeasurement(e.target.value);
      let hr = m.hr;
      if (this.fastMode && m.rr.length) {
        let v = null;
        for (const ms of m.rr) v = this.fast.push(ms);
        if (v) { hr = v; this.rrActive = true; this.noRR = 0; }
      } else if (this.fastMode && this.rrActive) {
        // บางแพ็กเก็ตไม่มี RR (หัวใจเต้นช้ากว่ารอบส่ง) → ใช้ค่าไวล่าสุดไปก่อน ถ้าหายนานค่อยกลับไปใช้ค่าสายคาด
        if (++this.noRR > 5) { this.rrActive = false; this.fast.reset(); } else hr = this.fast.bpm() || hr;
      } else {
        this.rrActive = false;
      }
      if (hr > 0) this.dispatchEvent(new CustomEvent('hr', { detail: hr }));
    };
    device.addEventListener('gattserverdisconnected', () => this._onDisconnect());
  }

  get id() { return this.device.id; }
  get name() { return this.device.name || 'HR Strap'; }

  _setStatus(s) {
    this.status = s;
    this.dispatchEvent(new CustomEvent('status', { detail: s }));
  }

  async connect() {
    this._setStatus('connecting');
    const server = await this.device.gatt.connect();
    const svc = await server.getPrimaryService(HR_SERVICE);
    if (this.char) this.char.removeEventListener('characteristicvaluechanged', this._onValue);
    this.char = await svc.getCharacteristic(HR_CHAR);
    this.char.addEventListener('characteristicvaluechanged', this._onValue);
    await this.char.startNotifications();
    this.retry = 0;
    this.fast.reset();
    this.rrActive = false;
    this._setStatus('connected');
  }

  _onDisconnect() {
    if (this.manual) return;
    this._setStatus('reconnecting');
    this._scheduleReconnect();
  }

  // ต่อใหม่อัตโนมัติ: รอ 1, 2, 4, 8 ... สูงสุด 30 วินาที
  _scheduleReconnect() {
    clearTimeout(this.timer);
    const delay = Math.min(30000, 1000 * 2 ** this.retry++);
    this.timer = setTimeout(async () => {
      if (this.manual) return;
      try {
        await this.connect();
      } catch {
        if (!this.manual) {
          this._setStatus('reconnecting');
          this._scheduleReconnect();
        }
      }
    }, delay);
  }

  disconnect() {
    this.manual = true;
    clearTimeout(this.timer);
    try { if (this.device.gatt.connected) this.device.gatt.disconnect(); } catch { /* ignore */ }
    this._setStatus('disconnected');
  }
}
