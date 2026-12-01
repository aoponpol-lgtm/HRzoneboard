// โปรไฟล์ผู้ใช้ + การตั้งค่า เก็บใน localStorage

import { DEFAULT_ZONE_PCTS } from './physiology.js?v=1.4.0';
import { AlertEngine } from './alerts.js?v=1.4.0';
import { MaxHrLearner } from './physiology.js?v=1.4.0';

export const MAX_ATHLETES = 6;
export const LIVE_WINDOW = 300; // วินาทีที่แสดงในกราฟเล็ก

function uid() {
  return (crypto.randomUUID && crypto.randomUUID()) || `p${Date.now()}${Math.random().toString(16).slice(2)}`;
}

export function defaultSettings() {
  return { voice: true, autoMax: true, fastMode: true, muted: false, debounceSec: 2, repeatSec: 10, zonePcts: [...DEFAULT_ZONE_PCTS] };
}

export function newProfile() {
  return {
    id: uid(),
    name: '',
    sex: 'M',
    age: null,
    weight: null,
    height: null,
    rhr: null,
    maxHr: null,
    maxHrLearned: null,
    active: true,
    muted: false,
    deviceName: '',
    alert: { mode: 'off', touchZones: [4, 5], holdMin: 2, holdMax: 3 },
  };
}

export function emptyStats() {
  return { sum: 0, count: 0, max: 0, kcal: 0, zoneSec: [0, 0, 0, 0, 0] };
}

export function newRuntime() {
  return {
    device: null,
    status: 'idle',
    hr: null,
    lastAt: 0,
    live: [],
    hist: [],
    stats: emptyStats(),
    engine: new AlertEngine(),
    learner: new MaxHrLearner(),
    cue: null,
    el: null,
  };
}

export class Store {
  constructor(key) {
    this.key = key;
    let data = null;
    try { data = JSON.parse(localStorage.getItem(key)); } catch { /* ignore */ }
    this.profiles = Array.isArray(data?.profiles) ? data.profiles : [];
    const saved = data?.settings || {};
    // ย้ายค่าเก่า: เวอร์ชันก่อนรอ 3 วินาทีก่อนเตือน → ลดเป็น 2 วินาทีสำหรับคลาสมวย/Circuit
    if (saved.fastMode === undefined && saved.debounceSec === 3) saved.debounceSec = 2;
    this.settings = { ...defaultSettings(), ...saved };
  }

  save() {
    try {
      localStorage.setItem(this.key, JSON.stringify({ profiles: this.profiles, settings: this.settings }));
    } catch { /* ignore */ }
  }

  get active() { return this.profiles.filter((p) => p.active); }
  get inactive() { return this.profiles.filter((p) => !p.active); }
  get(id) { return this.profiles.find((p) => p.id === id); }

  upsert(p) {
    const i = this.profiles.findIndex((x) => x.id === p.id);
    if (i >= 0) this.profiles[i] = p; else this.profiles.push(p);
    this.save();
  }

  remove(id) {
    this.profiles = this.profiles.filter((p) => p.id !== id);
    this.save();
  }
}
