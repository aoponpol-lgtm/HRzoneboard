// อุปกรณ์จำลอง ใช้ทดสอบหน้าจอและเสียงโดยไม่ต้องมีสายคาด
// ?sim=1 → ค่า HR ขยับเอง, ?sim=manual → ค่าจะเปลี่ยนเมื่อสั่ง setHr() เท่านั้น (ใช้ในเทสต์)

import { baseMaxHr, num } from './physiology.js?v=1.4.0';

export class SimDevice extends EventTarget {
  constructor(profile, { manual = false } = {}) {
    super();
    this.profile = profile;
    this.id = `sim-${profile.id}`;
    this.name = `SIM-${String(profile.name || 'HR').slice(0, 8)}`;
    this.status = 'connected';
    const rest = num(profile.rhr) || 65;
    this.hr = rest + 20;
    this.t = Math.random() * 600;
    this.speed = 30 + Math.random() * 40;
    if (!manual) this.timer = setInterval(() => this._step(), 1000);
  }

  _step() {
    const p = this.profile;
    const rest = num(p.rhr) || 65;
    const max = baseMaxHr(p);
    this.t += 1;
    const wave = (Math.sin(this.t / this.speed) + 1) / 2; // 0..1
    const spike = Math.sin(this.t / 7) > 0.97 ? 0.12 : 0;
    const target = rest + (max - rest) * (0.35 + 0.6 * wave + spike);
    this.hr += (target - this.hr) * 0.12 + (Math.random() - 0.5) * 3;
    this.emit(Math.round(this.hr));
  }

  emit(hr) {
    this.hr = hr;
    this.dispatchEvent(new CustomEvent('hr', { detail: hr }));
  }

  disconnect() {
    clearInterval(this.timer);
    this.status = 'disconnected';
    this.dispatchEvent(new CustomEvent('status', { detail: 'disconnected' }));
  }
}

export const DEMO_PROFILES = [
  { name: 'นุ่น', sex: 'F', age: 28, weight: 55, height: 162, rhr: 58 },
  { name: 'เบียร์', sex: 'M', age: 34, weight: 78, height: 176, rhr: null },
  { name: 'แพรว', sex: 'F', age: 41, weight: 62, height: 158, rhr: 66 },
  { name: 'Christopher', sex: 'M', age: 25, weight: 82, height: 183, rhr: 52 },
  { name: 'บอส', sex: 'M', age: 47, weight: 90, height: 172, rhr: null },
  { name: 'มายด์', sex: 'F', age: 31, weight: 50, height: 155, rhr: 61 },
];
