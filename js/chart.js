// กราฟวาดด้วย <canvas>: เส้นเล็กในการ์ด และกราฟใหญ่ที่มีแถบสีตามโซน

import { LIVE_WINDOW } from './athletes.js?v=1.4.0';

function fit(c) {
  const dpr = window.devicePixelRatio || 1;
  const w = c.clientWidth;
  const h = c.clientHeight;
  const W = Math.max(1, Math.round(w * dpr));
  const H = Math.max(1, Math.round(h * dpr));
  if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
  const ctx = c.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

export function zoneColors() {
  const cs = getComputedStyle(document.documentElement);
  return [0, 1, 2, 3, 4, 5].map((z) => cs.getPropertyValue(`--z${z}`).trim() || '#888');
}

// values: อาร์เรย์ HR ต่อวินาที (null = ไม่มีข้อมูล)
export function drawSpark(c, values, bounds, color) {
  const { ctx, w, h } = fit(c);
  if (w < 4 || h < 4 || values.length < 2) return;
  const lo = bounds[0] - 10;
  const hi = bounds[5] + 5;
  const y = (v) => h - ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * (h - 4) - 2;
  const n = values.length;
  const step = w / (Math.min(LIVE_WINDOW, Math.max(60, n)) - 1); // เริ่มที่ 60 วินาที ขยายถึง 5 นาที
  ctx.lineWidth = 2.5;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.beginPath();
  let pen = false;
  for (let i = 0; i < n; i++) {
    const v = values[i];
    const x = w - (n - 1 - i) * step;
    if (v == null) { pen = false; continue; }
    if (pen) ctx.lineTo(x, y(v)); else { ctx.moveTo(x, y(v)); pen = true; }
  }
  ctx.stroke();
}

// hist: [[วินาที, hr], ...]
export function drawBig(c, hist, bounds) {
  const { ctx, w, h } = fit(c);
  const colors = zoneColors();
  const padL = 44, padR = 12, padT = 10, padB = 26;
  const cw = w - padL - padR;
  const ch = h - padT - padB;
  const hrs = hist.map((p) => p[1]);
  const lo = Math.min(bounds[0] - 10, ...(hrs.length ? [Math.min(...hrs) - 5] : []));
  const hi = Math.max(bounds[5] + 5, ...(hrs.length ? [Math.max(...hrs) + 5] : []));
  const y = (v) => padT + ch - ((v - lo) / (hi - lo)) * ch;
  const tMax = Math.max(60, hist.length ? hist[hist.length - 1][0] : 0);
  const x = (t) => padL + (t / tMax) * cw;

  // แถบโซน
  for (let z = 1; z <= 5; z++) {
    const top = z === 5 ? hi : bounds[z];
    const bot = z === 1 ? lo : bounds[z - 1];
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = colors[z];
    ctx.fillRect(padL, y(top), cw, y(bot) - y(top));
  }
  ctx.globalAlpha = 1;

  // ป้ายแกน Y
  ctx.fillStyle = '#D9D9D9';
  ctx.font = '12px Kanit, system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let z = 1; z <= 5; z++) ctx.fillText(String(bounds[z - 1]), padL - 6, y(bounds[z - 1]));

  // ป้ายแกน X (นาที)
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const mins = tMax / 60;
  const stepMin = mins <= 10 ? 1 : mins <= 30 ? 5 : mins <= 90 ? 10 : 15;
  for (let m = 0; m <= mins; m += stepMin) ctx.fillText(`${m}′`, x(m * 60), padT + ch + 6);

  if (!hist.length) {
    ctx.textBaseline = 'middle';
    ctx.fillText('ยังไม่มีข้อมูล — กด “เริ่ม” เพื่อบันทึกกราฟ', padL + cw / 2, padT + ch / 2);
    return;
  }

  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  hist.forEach(([t, v], i) => (i ? ctx.lineTo(x(t), y(v)) : ctx.moveTo(x(t), y(v))));
  ctx.stroke();
}
