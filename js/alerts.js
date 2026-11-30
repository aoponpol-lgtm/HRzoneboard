// เสียงเตือน 2 โหมด
//  - touch: เตือนเมื่อ "เข้า" โซนเป้าหมาย (เช่น Z4, Z5)
//  - hold : ประคองให้อยู่ในช่วง holdMin..holdMax ต่ำกว่า = 'low', สูงกว่า = 'high' เตือนซ้ำทุก repeatSec

export class AlertEngine {
  constructor() { this.reset(); }

  reset() {
    this.stable = 0;      // โซนที่ยืนยันแล้ว (ผ่าน debounce)
    this.cand = 0;
    this.candSince = 0;
    this.holdState = 'ok';
    this.lastAlertAt = 0;
  }

  // zone: 0..5, now: ms, cfg: {mode, touchZones, holdMin, holdMax, debounceSec, repeatSec}
  update(zone, now, cfg) {
    if (!zone) { this.reset(); return null; }
    if (zone !== this.cand) { this.cand = zone; this.candSince = now; }
    let changed = false;
    let prev = this.stable;
    if (this.cand !== this.stable && now - this.candSince >= cfg.debounceSec * 1000) {
      this.stable = this.cand;
      changed = true;
    }
    if (!this.stable) return null;

    if (cfg.mode === 'touch') {
      if (changed && cfg.touchZones.includes(this.stable) && prev !== this.stable) {
        return { type: 'touch', zone: this.stable };
      }
      return null;
    }

    if (cfg.mode === 'hold') {
      const s = this.stable < cfg.holdMin ? 'low' : this.stable > cfg.holdMax ? 'high' : 'ok';
      if (s !== this.holdState) {
        const was = this.holdState;
        this.holdState = s;
        this.lastAlertAt = now;
        if (s === 'ok') return was !== 'ok' ? { type: 'ok', zone: this.stable } : null;
        return { type: s, zone: this.stable };
      }
      if (s !== 'ok' && now - this.lastAlertAt >= cfg.repeatSec * 1000) {
        this.lastAlertAt = now;
        return { type: s, zone: this.stable, repeat: true };
      }
    }
    return null;
  }

  get cue() {
    return this.stable && this.holdState !== 'ok' ? this.holdState : null;
  }
}

// สร้างเสียงด้วย Web Audio + พูดด้วย SpeechSynthesis
const PATTERNS = {
  touch: [[880, 0.14], [1320, 0.22]],             // ติ๊ง-ต่อง ขึ้น
  low: [[330, 0.25], [0, 0.1], [330, 0.25]],       // ต่ำ 2 ครั้ง = เร่งขึ้น
  high: [[1400, 0.1], [0, 0.06], [1400, 0.1], [0, 0.06], [1400, 0.1]], // สูง 3 ครั้ง = ผ่อนลง
  ok: [[660, 0.12], [990, 0.18]],
};

export class AlertPlayer {
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    this.ctx?.resume?.();
  }

  beep(type) {
    const ctx = this.ctx;
    if (!ctx) return;
    let t = ctx.currentTime + 0.02;
    for (const [freq, dur] of PATTERNS[type] || []) {
      if (freq) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        o.frequency.value = freq;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.35, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g).connect(ctx.destination);
        o.start(t);
        o.stop(t + dur + 0.02);
      }
      t += dur;
    }
  }

  speak(text) {
    if (!('speechSynthesis' in window)) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'th-TH';
    const v = speechSynthesis.getVoices().find((x) => x.lang && x.lang.toLowerCase().startsWith('th'));
    if (v) u.voice = v;
    u.rate = 1.05;
    speechSynthesis.speak(u);
  }

  play(ev, name, voice) {
    this.beep(ev.type);
    if (!voice) return;
    const text = {
      touch: `${name} โซน ${ev.zone}`,
      low: `${name} เร่งขึ้น`,
      high: `${name} ผ่อนลง`,
    }[ev.type];
    if (text) this.speak(text);
  }
}
