// โหมดไว: คำนวณ BPM จากช่วงห่างระหว่างการเต้นแต่ละครั้ง (RR interval)
// แทนค่า BPM ที่สายคาดเฉลี่ยไว้แล้ว จึงตอบสนองเร็วกว่า (สำคัญกับคลาสมวย / Circuit)

function median(a) {
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export class FastHr {
  constructor({ window = 3, keep = 5, minRR = 270, maxRR = 2000, tol = 0.25, maxReject = 3 } = {}) {
    Object.assign(this, { window, keep, minRR, maxRR, tol, maxReject });
    this.reset();
  }

  reset() {
    this.rr = [];
    this.rejects = 0;
  }

  // รับ RR (ms) 1 ค่า คืน BPM ล่าสุด (หรือ null ถ้ายังไม่มีข้อมูล)
  push(ms) {
    if (!(ms >= this.minRR && ms <= this.maxRR)) return this.bpm(); // 30–222 bpm เท่านั้น
    if (this.rr.length >= 3) {
      const med = median(this.rr.slice(-this.keep));
      if (Math.abs(ms - med) / med > this.tol) {
        // จังหวะเพี้ยน (สายขยับ/โดนชก) → ข้าม แต่ถ้าเพี้ยนติดกันหลายครั้ง แปลว่า HR เปลี่ยนจริง → เริ่มใหม่
        if (++this.rejects >= this.maxReject) { this.rr = [ms]; this.rejects = 0; }
        return this.bpm();
      }
    }
    this.rejects = 0;
    this.rr.push(ms);
    if (this.rr.length > this.keep) this.rr.shift();
    return this.bpm();
  }

  bpm() {
    if (!this.rr.length) return null;
    const last = this.rr.slice(-this.window);
    return Math.round(60000 / (last.reduce((a, x) => a + x, 0) / last.length));
  }
}
