// ตัวจับเวลาเซสชัน: idle → running ⇄ paused → idle

export class Session {
  constructor() {
    this.state = 'idle';
    this.acc = 0;
    this.since = 0;
  }

  // คืน true ถ้าเป็นการเริ่มเซสชันใหม่ (ต้องล้างสถิติ)
  start(now) {
    if (this.state === 'running') return false;
    const fresh = this.state === 'idle';
    if (fresh) this.acc = 0;
    this.since = now;
    this.state = 'running';
    return fresh;
  }

  pause(now) {
    if (this.state !== 'running') return;
    this.acc += now - this.since;
    this.state = 'paused';
  }

  end(now) {
    if (this.state === 'running') this.acc += now - this.since;
    this.state = 'idle';
    return this.acc;
  }

  elapsed(now) {
    return this.acc + (this.state === 'running' ? now - this.since : 0);
  }
}

export function fmtTime(ms) {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${String(m).padStart(2, '0')}:${ss}`;
}
