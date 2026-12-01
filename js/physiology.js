// การคำนวณทางสรีรวิทยา: MaxHR, โซนหัวใจ (Karvonen / %MaxHR), แคลอรี่ (Keytel), BMI

export const DEFAULT_ZONE_PCTS = [50, 60, 70, 80, 90]; // ขอบล่างของ Z1..Z5 (%)

export function num(v) {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

// MaxHR โดยประมาณ: ชาย = Tanaka, หญิง = Gulati
export function estimateMaxHr({ sex, age }) {
  const a = num(age);
  if (!a) return null;
  return Math.round(sex === 'F' ? 206 - 0.88 * a : 208 - 0.7 * a);
}

// ค่าพื้นฐาน: กรอกเอง > สูตร > 190
export function baseMaxHr(p) {
  return num(p.maxHr) ?? estimateMaxHr(p) ?? 190;
}

// ค่าที่ใช้จริง = มากกว่าระหว่างค่าพื้นฐานกับค่าที่วัดได้ระหว่างเล่น
export function maxHr(p) {
  return Math.max(baseMaxHr(p), num(p.maxHrLearned) ?? 0);
}

export function maxHrSource(p) {
  if ((num(p.maxHrLearned) ?? 0) > baseMaxHr(p)) return 'learned';
  return num(p.maxHr) ? 'manual' : 'formula';
}

// เรียนรู้ MaxHR: HR ต้องสูงกว่าค่าปัจจุบันต่อเนื่อง HOLD วินาที แล้วใช้ค่าต่ำสุดในช่วงนั้น
export class MaxHrLearner {
  constructor({ hold = 5, ceiling = 230, maxJump = 25 } = {}) {
    Object.assign(this, { hold, ceiling, maxJump });
    this.reset();
  }

  reset() {
    this.run = [];
    this.prev = null;
  }

  // เรียกทุก 1 วินาที คืนค่า MaxHR ใหม่ หรือ null
  push(hr, currentMax) {
    const jump = this.prev != null && Math.abs(hr - this.prev) > this.maxJump;
    this.prev = hr;
    if (!hr || hr > this.ceiling || jump) { this.run = []; return null; }
    if (hr <= currentMax) { this.run = []; return null; }
    this.run.push(hr);
    if (this.run.length < this.hold) return null;
    const next = Math.min(...this.run.slice(-this.hold));
    this.run = [];
    return next > currentMax ? next : null;
  }
}

export function zoneMethod(p) {
  return num(p.rhr) ? 'karvonen' : 'percent';
}

// คืนค่า bpm 6 จุด: [Z1 ล่าง, Z2 ล่าง, Z3 ล่าง, Z4 ล่าง, Z5 ล่าง, MaxHR]
export function zoneBounds(p, pcts = DEFAULT_ZONE_PCTS) {
  const max = maxHr(p);
  const rhr = num(p.rhr);
  const fr = [...pcts.map((x) => x / 100), 1];
  return fr.map((f) => Math.round(rhr ? rhr + f * (max - rhr) : f * max));
}

// 0 = ไม่มีข้อมูล, 1..5 = โซน (ต่ำกว่า Z2 นับเป็น Z1, เกิน MaxHR นับเป็น Z5)
export function zoneOf(hr, b) {
  if (!hr) return 0;
  for (let z = 5; z >= 2; z--) if (hr >= b[z - 1]) return z;
  return 1;
}

export function pctOfMax(hr, p) {
  return Math.round((hr / maxHr(p)) * 100);
}

// Keytel et al. 2005 — kcal ต่อนาที
export function keytelKcalPerMin(hr, p) {
  const w = num(p.weight);
  const a = num(p.age);
  if (!hr || !w || !a) return 0;
  const kj =
    p.sex === 'F'
      ? -20.4022 + 0.4472 * hr - 0.1263 * w + 0.074 * a
      : -55.0969 + 0.6309 * hr + 0.1988 * w + 0.2017 * a;
  return Math.max(0, kj / 4.184);
}

export function bmi(p) {
  const w = num(p.weight);
  const h = num(p.height);
  if (!w || !h) return null;
  return Math.round((w / (h / 100) ** 2) * 10) / 10;
}
