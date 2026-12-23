// Hoạt cảnh mô phỏng của từng mẫu thí nghiệm – vẽ bằng Canvas, dùng chung cho điện thoại học sinh và màn chiếu.
// Hình ảnh LUÔN đi theo kết quả máy chủ đã tính (sim) từ thông số thật: không có hoạt cảnh ngẫu nhiên quyết định kết quả.
// drawSim(c, box, view, params, sim, k, t): box = {x,y,w,h}; view = mô hình (tpl, defs, code, expr, options…);
// params = thông số đang chọn; sim = kết quả (null khi chưa kích hoạt); k = tiến độ hoạt cảnh 0..1; t = thời gian (giây).
import { PAINT, fmtNum, fillCode } from './shared/lab.mjs';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
const back = (k) => { k = clamp(k, 0, 1); const s = 1.70158; return 1 + (s + 1) * Math.pow(k - 1, 3) + s * Math.pow(k - 1, 2); };
function rr(c, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
const font = (c, px, w = 800, mono = false) => { c.font = `${w} ${Math.max(8, px)}px ${mono ? 'ui-monospace, "Cascadia Code", Consolas, monospace' : '"Baloo 2", system-ui, sans-serif'}`; };
function text(c, s, x, y, px, col = '#fff', align = 'center', w = 800, mono = false, maxW = 0) {
  font(c, px, w, mono); if (maxW) { let p = px; while (p > 9 && c.measureText(s).width > maxW) { p -= 1; font(c, p, w, mono); } }
  c.fillStyle = col; c.textAlign = align; c.textBaseline = 'middle'; c.fillText(s, x, y);
}
const shade = (hex, f) => { const n = parseInt(String(hex).slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255; if (f >= 0) { r += (255 - r) * f; g += (255 - g) * f; b += (255 - b) * f; } else { r *= 1 + f; g *= 1 + f; b *= 1 + f; } return `rgb(${r | 0},${g | 0},${b | 0})`; };
const vstr = (v) => Array.isArray(v) ? '[' + v.join(', ') + ']' : typeof v === 'boolean' ? (v ? 'BẬT' : 'TẮT') : typeof v === 'number' ? fmtNum(v) : String(v ?? '');
function panel(c, x, y, w, h, col = '#0b1a2e', edge = '#38bdf8') { c.save(); c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = 12; rr(c, x, y, w, h, Math.min(16, h * 0.08)); c.fillStyle = col; c.fill(); c.restore(); rr(c, x, y, w, h, Math.min(16, h * 0.08)); c.strokeStyle = edge; c.lineWidth = 2; c.stroke(); }
function qmark(c, x, y, r, t) { c.save(); c.translate(x, y); c.scale(1 + Math.sin(t * 4) * 0.06, 1 + Math.sin(t * 4) * 0.06); c.fillStyle = 'rgba(250,204,21,.18)'; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill(); text(c, '?', 0, 2, r * 1.3, '#facc15', 'center', 900); c.restore(); }
function bubbles(c, x, y, w, h, t, n, col, speed = 1) {
  c.save(); c.fillStyle = col;
  for (let i = 0; i < n; i++) { const s = Math.sin(i * 91.7) * 0.5 + 0.5; const ph = (t * (0.25 + s * 0.4) * speed + i * 0.37) % 1; const bx = x + w * ((i * 0.618) % 1) + Math.sin(t * 3 + i) * 4; const by = y + h - ph * h; c.globalAlpha = 0.25 + (1 - ph) * 0.5; c.beginPath(); c.arc(bx, by, 2 + s * 4, 0, TAU); c.fill(); }
  c.restore();
}

// ---------------- Chương trình Python ----------------
function drawCode(c, b, view, params, sim, k, t) {
  const src = (sim && sim.src) || fillCode(view.code || '', params || {});
  const lines = src.split('\n');
  const consoleH = b.h * 0.3; const codeH = b.h - consoleH - 10;
  const lh = clamp(codeH / Math.max(lines.length + 0.6, 5), 12, 34); const px = lh * 0.62;
  panel(c, b.x, b.y, b.w * 0.68, codeH, '#0f172a', '#38bdf8');
  // dòng đang chạy (đi theo bản ghi thực thi thật)
  const tr = sim && sim.trace && sim.trace.length ? sim.trace : null;
  const step = tr ? Math.min(tr.length - 1, Math.floor(ease(k) * tr.length)) : -1; const cur = tr ? tr[Math.max(0, step)] : null;
  const errLine = sim && sim.errLine && k >= 1 ? sim.errLine : 0;
  lines.forEach((ln, i) => {
    const y = b.y + 10 + lh * (i + 0.6);
    if (cur && cur.line === i + 1 && k < 1) { c.fillStyle = 'rgba(250,204,21,.22)'; c.fillRect(b.x + 4, y - lh / 2, b.w * 0.68 - 8, lh); text(c, '▶', b.x + 12, y, px * 0.8, '#facc15'); }
    if (errLine === i + 1) { c.fillStyle = 'rgba(239,68,68,.3)'; c.fillRect(b.x + 4, y - lh / 2, b.w * 0.68 - 8, lh); }
    text(c, String(i + 1), b.x + 34, y, px * 0.8, '#475569', 'right', 600, true);
    // tô màu cú pháp đơn giản
    font(c, px, 600, true); c.textAlign = 'left'; c.textBaseline = 'middle';
    let x = b.x + 44; const parts = ln.split(/(\b(?:for|in|range|if|elif|else|while|print|and|or|not|True|False|len|append|break)\b|"[^"]*"|'[^']*'|\b\d+(?:\.\d+)?\b|#.*$)/);
    for (const p of parts) { if (!p) continue; c.fillStyle = /^(for|in|if|elif|else|while|and|or|not|break)$/.test(p) ? '#f472b6' : /^(range|print|len|append)$/.test(p) ? '#38bdf8' : /^["']/.test(p) ? '#a3e635' : /^\d/.test(p) || /^(True|False)$/.test(p) ? '#fbbf24' : /^#/.test(p) ? '#64748b' : '#e2e8f0'; c.fillText(p, x, y); x += c.measureText(p).width; }
  });
  // bảng biến
  const vx = b.x + b.w * 0.7; const vw = b.w * 0.3;
  panel(c, vx, b.y, vw, codeH, '#111827', '#a78bfa');
  text(c, 'Biến', vx + vw / 2, b.y + 18, 15, '#c4b5fd', 'center', 800);
  const vars = cur ? cur.vars : (sim && sim.vars) || Object.fromEntries(Object.entries(params || {}).map(([a, v]) => [a, vstr(v)]));
  Object.entries(vars || {}).slice(0, 8).forEach(([n, v], i) => { const y = b.y + 46 + i * clamp(codeH / 9, 18, 34); text(c, n, vx + 12, y, 15, '#e9d5ff', 'left', 800, true); text(c, String(v).slice(0, 14), vx + vw - 12, y, 15, '#fde68a', 'right', 800, true, vw * 0.55); });
  // màn hình kết quả
  const cy = b.y + codeH + 10; panel(c, b.x, cy, b.w, consoleH, '#020617', sim && sim.error && k >= 1 ? '#ef4444' : '#22c55e');
  text(c, 'KẾT QUẢ IN RA', b.x + 14, cy + 14, 12, '#4ade80', 'left', 800);
  if (!sim) { text(c, '… chờ kích hoạt …', b.x + b.w / 2, cy + consoleH / 2 + 6, 18, '#64748b'); return; }
  let out = String(sim.display || '');
  if (tr && k < 1) { const n = cur ? cur.out : 0; out = String(sim.value || '').slice(0, n); }
  const ol = out.split('\n').slice(-4); const olh = clamp((consoleH - 26) / Math.max(ol.length, 1), 12, 30);
  ol.forEach((l, i) => text(c, l, b.x + 16, cy + 28 + olh * (i + 0.5), olh * 0.72, sim.error && k >= 1 && /Lỗi/.test(l) ? '#fca5a5' : '#86efac', 'left', 700, true, b.w - 30));
}

// ---------------- Công thức (máy bánh răng) ----------------
function gear(c, x, y, r, teeth, rot, col) {
  c.save(); c.translate(x, y); c.rotate(rot); c.fillStyle = col; c.beginPath();
  for (let i = 0; i < teeth * 2; i++) { const a = i * Math.PI / teeth; const rad = i % 2 ? r * 0.82 : r; c.lineTo(Math.cos(a - 0.12) * rad, Math.sin(a - 0.12) * rad); c.lineTo(Math.cos(a + 0.12) * rad, Math.sin(a + 0.12) * rad); }
  c.closePath(); c.fill(); c.fillStyle = shade(col, -0.35); c.beginPath(); c.arc(0, 0, r * 0.3, 0, TAU); c.fill(); c.restore();
}
function drawFormula(c, b, view, params, sim, k, t) {
  const cx = b.x + b.w / 2; const cy = b.y + b.h * 0.5;
  const spin = sim ? (k < 1 ? k * 14 : 0) + t * 0.3 : t * 0.3;
  gear(c, cx - b.w * 0.12, cy, b.h * 0.2, 12, spin, '#facc15'); gear(c, cx + b.w * 0.1, cy - b.h * 0.08, b.h * 0.14, 9, -spin * 1.3, '#fb923c'); gear(c, cx + b.w * 0.02, cy + b.h * 0.2, b.h * 0.1, 8, spin * 1.6, '#fde047');
  // đầu vào
  const defs = (view.defs || []).filter(d => d.kind !== 'list');
  defs.slice(0, 4).forEach((d, i) => { const y = b.y + b.h * (0.18 + i * 0.2); const x = b.x + b.w * 0.12 + (sim && k < 0.5 ? ease(k * 2) * b.w * 0.18 : 0);
    c.fillStyle = '#1e293b'; c.beginPath(); c.arc(x, y, b.h * 0.075, 0, TAU); c.fill(); c.strokeStyle = '#facc15'; c.lineWidth = 3; c.stroke(); text(c, vstr(params?.[d.name]), x, y + 2, b.h * 0.06, '#fde68a', 'center', 900, false, b.h * 0.13); text(c, d.name, x, y - b.h * 0.105, b.h * 0.045, '#94a3b8'); });
  if (view.expr) { panel(c, cx - b.w * 0.25, b.y + 6, b.w * 0.5, b.h * 0.13, '#1e1b4b', '#facc15'); text(c, view.expr, cx, b.y + 6 + b.h * 0.065, b.h * 0.065, '#fef08a', 'center', 800, true, b.w * 0.46); }
  // đầu ra
  const ox = b.x + b.w * 0.86, oy = cy; panel(c, ox - b.w * 0.12, oy - b.h * 0.13, b.w * 0.24, b.h * 0.26, '#022c22', '#4ade80');
  if (sim && k >= 0.6) { const s = back((k - 0.6) / 0.4); c.save(); c.translate(ox, oy); c.scale(s, s); text(c, sim.display, 0, 2, b.h * 0.09, '#86efac', 'center', 900, false, b.w * 0.22); c.restore(); }
  else qmark(c, ox, oy, b.h * 0.08, t);
}

// ---------------- Mạch logic ----------------
function drawCircuit(c, b, view, params, sim, k, t) {
  const defs = (view.defs || []).filter(d => d.kind === 'bool'); const n = Math.max(1, defs.length);
  const gx = b.x + b.w * 0.5, gy = b.y + b.h * 0.5; const gw = b.w * 0.26, gh = b.h * 0.5;
  defs.forEach((d, i) => {
    const y = b.y + b.h * ((i + 1) / (n + 1)); const x = b.x + b.w * 0.1 + 34; const on = !!params?.[d.name];
    c.strokeStyle = on ? '#facc15' : '#475569'; c.lineWidth = 5; c.beginPath(); c.moveTo(x + 30, y); c.bezierCurveTo(gx - gw, y, gx - gw, gy + (i - (n - 1) / 2) * 20, gx - gw / 2, gy + (i - (n - 1) / 2) * 20); c.stroke();
    if (on) { const ph = (t * 1.2 + i * 0.3) % 1; c.fillStyle = '#fff59d'; c.beginPath(); c.arc(lerp(x + 30, gx - gw / 2, ph), lerp(y, gy + (i - (n - 1) / 2) * 20, ph * ph), 4, 0, TAU); c.fill(); }
    rr(c, x - 26, y - 18, 56, 36, 18); c.fillStyle = on ? '#22c55e' : '#334155'; c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(on ? x + 12 : x - 8, y, 13, 0, TAU); c.fill();
    text(c, d.name, x - 44, y, 20, '#e2e8f0', 'right', 900);
  });
  panel(c, gx - gw / 2, gy - gh / 2, gw, gh, '#2e1065', '#a78bfa'); text(c, 'CỔNG LOGIC', gx, gy - gh * 0.3, 13, '#c4b5fd'); text(c, view.expr || '', gx, gy + 4, 18, '#ede9fe', 'center', 800, true, gw - 12);
  // đèn
  const lx = b.x + b.w * 0.86, ly = gy; const lit = sim && k >= 0.55 ? !!sim.lamp : null;
  c.strokeStyle = lit ? '#facc15' : '#475569'; c.lineWidth = 5; c.beginPath(); c.moveTo(gx + gw / 2, gy); c.lineTo(lx - 30, ly); c.stroke();
  if (lit) { const g = c.createRadialGradient(lx, ly, 5, lx, ly, b.h * 0.4); g.addColorStop(0, 'rgba(253,224,71,.85)'); g.addColorStop(1, 'rgba(253,224,71,0)'); c.fillStyle = g; c.beginPath(); c.arc(lx, ly, b.h * 0.4, 0, TAU); c.fill(); }
  c.fillStyle = lit ? '#fef08a' : lit === false ? '#1f2937' : '#334155'; c.beginPath(); c.arc(lx, ly - 8, 30, 0, TAU); c.fill(); c.strokeStyle = lit ? '#fde047' : '#64748b'; c.lineWidth = 3; c.stroke();
  c.fillStyle = '#64748b'; c.fillRect(lx - 14, ly + 18, 28, 16);
  if (lit === null) qmark(c, lx, ly - 8, 22, t); else text(c, lit ? 'SÁNG' : 'TẮT', lx, ly + 54, 20, lit ? '#fde047' : '#94a3b8', 'center', 900);
}

// ---------------- Nổi – chìm ----------------
const LIQ_COL = { 'Nước': '#38bdf8', 'Dầu ăn': '#facc15', 'Nước muối': '#7dd3fc', 'Rượu': '#e0f2fe', 'Mật ong': '#f59e0b', 'Thủy ngân': '#cbd5e1' };
function drawFloat(c, b, view, params, sim, k, t) {
  const tx = b.x + b.w * 0.25, tw = b.w * 0.5, ty = b.y + b.h * 0.12, th = b.h * 0.8; const lvl = ty + th * 0.3;
  const col = LIQ_COL[params?.chat] || '#38bdf8';
  c.fillStyle = 'rgba(148,163,184,.12)'; rr(c, tx, ty, tw, th, 14); c.fill();
  c.fillStyle = col; c.globalAlpha = 0.6; c.fillRect(tx + 4, lvl + Math.sin(t * 2) * 2, tw - 8, ty + th - lvl - 4); c.globalAlpha = 1;
  bubbles(c, tx + 10, lvl, tw - 20, ty + th - lvl - 8, t, 14, 'rgba(255,255,255,.7)');
  c.strokeStyle = '#cbd5e1'; c.lineWidth = 4; rr(c, tx, ty, tw, th, 14); c.stroke();
  text(c, params?.chat || '', tx + tw / 2, ty + th - 20, 18, '#0f172a', 'center', 900);
  // khối vật
  const bs = b.h * 0.16; let by = ty + 6; let tilt = 0;
  if (sim) { const target = sim.value === 0 ? lvl - bs * 0.55 : sim.value === 1 ? (lvl + ty + th) / 2 - bs / 2 : ty + th - bs - 8; const kk = clamp(k / 0.85, 0, 1); by = lerp(ty + 6, target, back(kk)); if (kk >= 1) by = target + Math.sin(t * 2.2) * (sim.value === 0 ? 3 : 1); tilt = Math.sin(t * 1.7) * 0.05; }
  c.save(); c.translate(tx + tw / 2, by + bs / 2); c.rotate(tilt); c.fillStyle = '#ef4444'; rr(c, -bs / 2, -bs / 2, bs, bs, 8); c.fill(); c.strokeStyle = '#7f1d1d'; c.lineWidth = 3; c.stroke();
  text(c, fmtNum(+params?.d || 0), 0, -4, bs * 0.32, '#fff', 'center', 900); text(c, 'g/cm³', 0, bs * 0.25, bs * 0.18, '#fee2e2', 'center', 700); c.restore();
  if (sim && k >= 0.9) text(c, sim.display.toUpperCase(), b.x + b.w * 0.88, b.y + b.h * 0.5, b.h * 0.09, '#fef08a', 'center', 900, false, b.w * 0.22);
  else if (!sim) qmark(c, b.x + b.w * 0.88, b.y + b.h * 0.5, b.h * 0.07, t);
}

// ---------------- Trạng thái của nước ----------------
function drawWater(c, b, view, params, sim, k, t) {
  const T = +params?.t || 0; const vx = b.x + b.w * 0.1, vy = b.y + b.h * 0.1, vh = b.h * 0.8;
  // nhiệt kế
  c.fillStyle = '#e2e8f0'; rr(c, vx - 10, vy, 20, vh, 10); c.fill(); const lv = clamp((T + 30) / 160, 0, 1); c.fillStyle = T >= 100 ? '#ef4444' : T > 0 ? '#f97316' : '#3b82f6';
  rr(c, vx - 5, vy + vh * (1 - lv), 10, vh * lv, 5); c.fill(); c.beginPath(); c.arc(vx, vy + vh + 6, 16, 0, TAU); c.fill();
  text(c, `${T} °C`, vx + 26, vy + vh * (1 - lv), 20, '#fff', 'left', 900);
  // cốc
  const bx = b.x + b.w * 0.38, bw = b.w * 0.36, by = b.y + b.h * 0.25, bh = b.h * 0.65; const st = sim && k >= 0.25 ? sim.value : null;
  c.strokeStyle = '#cbd5e1'; c.lineWidth = 4; c.beginPath(); c.moveTo(bx, by); c.lineTo(bx + 8, by + bh); c.lineTo(bx + bw - 8, by + bh); c.lineTo(bx + bw, by); c.stroke();
  const wl = by + bh * 0.35;
  if (st === null) { c.fillStyle = 'rgba(56,189,248,.35)'; c.fillRect(bx + 8, wl, bw - 16, by + bh - wl - 3); qmark(c, bx + bw / 2, (wl + by + bh) / 2, 24, t); }
  else {
    if (st >= 1 && st <= 3) { c.fillStyle = 'rgba(56,189,248,.55)'; c.fillRect(bx + 8, wl + (st === 3 ? Math.sin(t * 12) * 2 : 0), bw - 16, by + bh - wl - 3); }
    if (st <= 1) for (let i = 0; i < (st === 0 ? 6 : 3); i++) { const ix = bx + 18 + (i % 3) * (bw - 40) / 3, iy = (st === 0 ? wl : wl - 6) + Math.floor(i / 3) * 40 + (st === 1 ? Math.sin(t * 2 + i) * 3 : 0); c.fillStyle = 'rgba(224,242,254,.92)'; rr(c, ix, iy, 34, 30, 6); c.fill(); c.strokeStyle = '#7dd3fc'; c.lineWidth = 2; c.stroke(); }
    if (st === 0) { c.fillStyle = 'rgba(186,230,253,.5)'; c.fillRect(bx + 8, wl + 70, bw - 16, by + bh - wl - 73); }
    if (st === 3) bubbles(c, bx + 12, wl, bw - 24, by + bh - wl - 6, t * 2.5, 22, 'rgba(255,255,255,.85)', 2);
    if (st >= 3) for (let i = 0; i < 7; i++) { const ph = (t * 0.6 + i / 7) % 1; c.fillStyle = `rgba(241,245,249,${0.55 * (1 - ph)})`; c.beginPath(); c.arc(bx + bw * (0.2 + (i % 4) * 0.2) + Math.sin(t + i) * 10, (st === 4 ? by + bh * 0.6 : wl) - ph * b.h * 0.3, 14 + ph * 20, 0, TAU); c.fill(); }
    if (st === 3 || st === 4) { c.fillStyle = '#f97316'; for (let i = 0; i < 5; i++) { const fx = bx + bw * (0.15 + i * 0.18); c.beginPath(); c.moveTo(fx - 10, by + bh + 26); c.quadraticCurveTo(fx, by + bh + 4 - Math.sin(t * 9 + i) * 8, fx + 10, by + bh + 26); c.fill(); } }
  }
  if (sim && k >= 0.6) text(c, sim.display, b.x + b.w * 0.56, b.y + b.h * 0.1, b.h * 0.08, '#fef08a', 'center', 900, false, b.w * 0.6);
}

// ---------------- Đòn bẩy ----------------
function drawLever(c, b, view, params, sim, k, t) {
  const cx = b.x + b.w / 2, cy = b.y + b.h * 0.62; const L = b.w * 0.42; const P = params || {};
  const dir = sim ? (sim.value === 0 ? -1 : sim.value === 2 ? 1 : 0) : 0; const ang = dir * 0.22 * (sim ? back(clamp(k / 0.8, 0, 1)) : 0) + (sim && k >= 1 && dir === 0 ? Math.sin(t * 2) * 0.01 : 0);
  c.fillStyle = '#64748b'; c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx - 34, cy + b.h * 0.25); c.lineTo(cx + 34, cy + b.h * 0.25); c.closePath(); c.fill();
  c.save(); c.translate(cx, cy); c.rotate(ang); c.fillStyle = '#a16207'; rr(c, -L, -8, L * 2, 16, 6); c.fill();
  for (let i = 1; i <= 5; i++) { c.fillStyle = '#fde68a'; c.fillRect(-L * i / 5 - 1, -8, 2, 16); c.fillRect(L * i / 5 - 1, -8, 2, 16); }
  const wt = (side, m, d) => { const x = side * L * (d || 1) / 5; const s = b.h * (0.08 + (m || 1) * 0.012); c.fillStyle = side < 0 ? '#3b82f6' : '#ef4444'; rr(c, x - s / 2, -8 - s, s, s, 5); c.fill(); text(c, `${m}kg`, x, -8 - s / 2, s * 0.34, '#fff', 'center', 900); };
  wt(-1, P.m1, P.d1); wt(1, P.m2, P.d2); c.restore();
  text(c, `${P.m1} × ${P.d1} = ${(P.m1 || 0) * (P.d1 || 0)}`, cx - L / 2, b.y + b.h * 0.14, b.h * 0.07, '#93c5fd', 'center', 900);
  text(c, `${P.m2} × ${P.d2} = ${(P.m2 || 0) * (P.d2 || 0)}`, cx + L / 2, b.y + b.h * 0.14, b.h * 0.07, '#fca5a5', 'center', 900);
  if (sim && k >= 0.85) text(c, sim.display, cx, b.y + b.h * 0.95, b.h * 0.07, '#fef08a', 'center', 900); else if (!sim) qmark(c, cx, b.y + b.h * 0.32, 20, t);
}

// ---------------- Pha màu ----------------
function drawMix(c, b, view, params, sim, k, t) {
  const P = params || {}; const cx = b.x + b.w / 2;
  const tube = (x, col, name, pour) => { c.save(); c.translate(x, b.y + b.h * 0.25); c.rotate(pour * (x < cx ? 0.9 : -0.9)); c.fillStyle = '#e2e8f0'; rr(c, -24, -60, 48, 90, 10); c.fill(); c.fillStyle = col; rr(c, -18, -20, 36, 46, 8); c.fill(); c.restore(); text(c, name, x, b.y + b.h * 0.25 + 62, 16, '#e2e8f0', 'center', 800);
    if (pour > 0.5 && k < 0.8) { c.strokeStyle = col; c.lineWidth = 8; c.beginPath(); c.moveTo(x + (x < cx ? 40 : -40), b.y + b.h * 0.3); c.quadraticCurveTo(cx + (x < cx ? -20 : 20), b.y + b.h * 0.4, cx + (x < cx ? -10 : 10), b.y + b.h * 0.65); c.stroke(); } };
  const pour = sim ? ease(clamp(k / 0.3, 0, 1)) : 0;
  tube(b.x + b.w * 0.2, PAINT[P.mau1] || '#999', P.mau1 || '', pour); tube(b.x + b.w * 0.8, PAINT[P.mau2] || '#999', P.mau2 || '', pour);
  // bát trộn
  const bw = b.w * 0.32, by = b.y + b.h * 0.6; c.fillStyle = '#cbd5e1'; c.beginPath(); c.ellipse(cx, by, bw / 2, 18, 0, 0, TAU); c.fill();
  c.beginPath(); c.moveTo(cx - bw / 2, by); c.quadraticCurveTo(cx, by + b.h * 0.45, cx + bw / 2, by); c.fillStyle = '#94a3b8'; c.fill();
  const done = sim && k >= 0.55; const mixK = sim ? clamp((k - 0.3) / 0.4, 0, 1) : 0;
  c.save(); c.beginPath(); c.ellipse(cx, by + 2, bw / 2 - 8, 13, 0, 0, TAU); c.clip();
  if (sim) { c.fillStyle = PAINT[P.mau1] || '#999'; c.fillRect(cx - bw / 2, by - 20, bw / 2, 40); c.fillStyle = PAINT[P.mau2] || '#999'; c.fillRect(cx, by - 20, bw / 2, 40); c.globalAlpha = mixK; c.fillStyle = sim.hex || '#999'; c.fillRect(cx - bw / 2, by - 20, bw, 40); c.globalAlpha = 1;
    c.strokeStyle = 'rgba(255,255,255,.4)'; c.lineWidth = 3; c.beginPath(); c.arc(cx, by + 2, 20 + Math.sin(t * 3) * 4, t * 3, t * 3 + 3); c.stroke(); } else { c.fillStyle = '#475569'; c.fillRect(cx - bw / 2, by - 20, bw, 40); }
  c.restore();
  if (done) text(c, sim.display.toUpperCase(), cx, b.y + b.h * 0.12, b.h * 0.1, sim.hex || '#fff', 'center', 900); else if (!sim) qmark(c, cx, b.y + b.h * 0.15, 22, t);
}

// ---------------- Rơi tự do ----------------
function drawFall(c, b, view, params, sim, k, t) {
  const h = +params?.h || 10; const top = b.y + b.h * 0.1, bot = b.y + b.h * 0.9; const tx = b.x + b.w * 0.3;
  c.fillStyle = '#334155'; c.fillRect(tx - 30, top, 24, bot - top); for (let i = 0; i <= 8; i++) { const y = lerp(bot, top, i / 8); c.fillStyle = '#94a3b8'; c.fillRect(tx - 6, y - 1, 14, 2); text(c, fmtNum(Math.round(h * i / 8)), tx - 36, y, 12, '#94a3b8', 'right', 700); }
  c.fillStyle = '#16a34a'; c.fillRect(b.x, bot, b.w, 8);
  const tt = sim ? +sim.value || 0 : 0; const kk = sim ? clamp(k / 0.85, 0, 1) : 0; const y = lerp(top + 18, bot - 18, kk * kk);
  c.fillStyle = '#f97316'; c.beginPath(); c.arc(tx + 40, y, 18, 0, TAU); c.fill(); c.strokeStyle = '#7c2d12'; c.lineWidth = 3; c.stroke();
  if (sim && kk > 0.05 && kk < 1) for (let i = 1; i < 5; i++) { c.globalAlpha = 0.15 * (5 - i); c.beginPath(); c.arc(tx + 40, y - i * 14, 18 - i * 2, 0, TAU); c.fill(); } c.globalAlpha = 1;
  const clockX = b.x + b.w * 0.75, clockY = b.y + b.h * 0.4; panel(c, clockX - b.w * 0.16, clockY - 44, b.w * 0.32, 88, '#0c0a09', '#f97316');
  text(c, sim ? `${fmtNum(+(tt * kk).toFixed(1), 1)} s` : '? s', clockX, clockY + 2, 44, '#fdba74', 'center', 900, true);
  text(c, `h = ${h} m`, clockX, clockY + 70, 22, '#e2e8f0', 'center', 800);
  if (sim && k >= 0.9) text(c, sim.display, clockX, clockY + 108, 26, '#fef08a', 'center', 900);
}

// ---------------- Định luật Ôm ----------------
function drawOhm(c, b, view, params, sim, k, t) {
  const P = params || {}; const x0 = b.x + b.w * 0.15, x1 = b.x + b.w * 0.85, y0 = b.y + b.h * 0.2, y1 = b.y + b.h * 0.82;
  const I = sim && k >= 0.3 ? +sim.value || 0 : 0; const flow = I > 0;
  c.strokeStyle = flow ? '#fbbf24' : '#64748b'; c.lineWidth = 6; rr(c, x0, y0, x1 - x0, y1 - y0, 20); c.stroke();
  if (flow) { const per = 2 * ((x1 - x0) + (y1 - y0)); const sp = Math.min(3, 0.3 + I * 0.5); for (let i = 0; i < 16; i++) { let d = ((t * 90 * sp + i * per / 16) % per); let px, py; const w = x1 - x0, hh = y1 - y0; if (d < w) { px = x0 + d; py = y0; } else if ((d -= w) < hh) { px = x1; py = y0 + d; } else if ((d -= hh) < w) { px = x1 - d; py = y1; } else { d -= w; px = x0; py = y1 - d; } c.fillStyle = '#fef08a'; c.beginPath(); c.arc(px, py, 4, 0, TAU); c.fill(); } }
  // pin
  c.fillStyle = '#0f172a'; c.fillRect(x0 - 30, (y0 + y1) / 2 - 40, 60, 80); c.fillStyle = '#22c55e'; c.fillRect(x0 - 26, (y0 + y1) / 2 - 36, 52, 34); c.fillStyle = '#ef4444'; c.fillRect(x0 - 26, (y0 + y1) / 2, 52, 36); text(c, `${P.U} V`, x0, (y0 + y1) / 2 + 58, 20, '#86efac', 'center', 900);
  // điện trở
  const rx = (x0 + x1) / 2; c.fillStyle = '#0f172a'; c.fillRect(rx - 60, y0 - 18, 120, 36); c.strokeStyle = '#f472b6'; c.lineWidth = 4; c.beginPath(); for (let i = 0; i <= 10; i++) c.lineTo(rx - 50 + i * 10, y0 + (i % 2 ? -10 : 10)); c.stroke(); text(c, `${P.R} Ω`, rx, y0 - 34, 20, '#f9a8d4', 'center', 900);
  // bóng đèn
  const lx = x1, ly = (y0 + y1) / 2; const br = clamp(I / 3, 0, 1);
  if (br > 0) { const g = c.createRadialGradient(lx, ly, 4, lx, ly, 90); g.addColorStop(0, `rgba(253,224,71,${0.3 + br * 0.6})`); g.addColorStop(1, 'rgba(253,224,71,0)'); c.fillStyle = g; c.beginPath(); c.arc(lx, ly, 90, 0, TAU); c.fill(); }
  c.fillStyle = br > 0 ? `rgb(254,${240 - br * 20},${138 - br * 80})` : '#334155'; c.beginPath(); c.arc(lx, ly, 28, 0, TAU); c.fill();
  // ampe kế
  const ax = rx, ay = y1; c.fillStyle = '#f8fafc'; c.beginPath(); c.arc(ax, ay, 40, 0, TAU); c.fill(); c.strokeStyle = '#0f172a'; c.lineWidth = 3; c.stroke();
  const ang = -Math.PI * 0.85 + Math.PI * 0.7 * clamp(I / 5, 0, 1) * (sim ? ease(clamp((k - 0.3) / 0.5, 0, 1)) : 0); c.strokeStyle = '#ef4444'; c.beginPath(); c.moveTo(ax, ay + 10); c.lineTo(ax + Math.cos(ang) * 32, ay + 10 + Math.sin(ang) * 32); c.stroke(); text(c, 'A', ax, ay + 22, 14, '#0f172a');
  if (sim && k >= 0.8) text(c, `I = ${sim.display}`, rx, (y0 + y1) / 2, b.h * 0.1, '#fef08a', 'center', 900); else if (!sim) qmark(c, rx, (y0 + y1) / 2, 24, t);
}

// ---------------- Sắp xếp & tìm kiếm ----------------
function bars(c, b, arr, hi, col, t, done = -1, sortedFrom = 99) {
  const n = arr.length; const gap = 8; const bw = (b.w - gap * (n + 1)) / n; const mx = Math.max(...arr, 1);
  arr.forEach((v, i) => { const h = (b.h - 40) * (0.15 + 0.85 * v / mx); const x = b.x + gap + i * (bw + gap); const y = b.y + b.h - 26 - h; const isHi = hi.includes(i); const sorted = i >= sortedFrom || i <= done;
    c.fillStyle = isHi ? '#facc15' : sorted ? '#4ade80' : col; rr(c, x, y - (isHi ? Math.abs(Math.sin(t * 8)) * 6 : 0), bw, h, 6); c.fill();
    text(c, String(v), x + bw / 2, b.y + b.h - 12, clamp(bw * 0.42, 12, 26), '#fff', 'center', 900); });
}
function drawSort(c, b, view, params, sim, k, t) {
  const arr = params?.day || [];
  if (!sim || !sim.steps) { bars(c, { x: b.x, y: b.y + 30, w: b.w, h: b.h - 30 }, arr, [], '#fb923c', t); text(c, `${view.tpl === 'bubble' ? 'Nổi bọt' : 'Chọn'} – ${params?.k} ${view.tpl === 'bubble' ? 'lượt' : 'bước'}`, b.x + b.w / 2, b.y + 14, 18, '#fed7aa'); return; }
  const st = sim.steps; const i = Math.min(st.length - 1, Math.floor(ease(k) * st.length)); const s = st[i];
  const sortedFrom = view.tpl === 'bubble' && s.done !== undefined ? s.done : 99; const done = view.tpl === 'selection' && s.done !== undefined ? s.done : -1;
  bars(c, { x: b.x, y: b.y + 30, w: b.w, h: b.h - 30 }, s.a, s.hi || [], '#fb923c', t, done, sortedFrom);
  text(c, k >= 1 ? `Kết quả: ${sim.display}` : `Lượt ${s.pass || 0}${s.hi && s.hi.length === 2 ? (s.swap ? ' – đổi chỗ!' : view.tpl === 'bubble' ? ' – giữ nguyên' : '') : ''}`, b.x + b.w / 2, b.y + 14, 18, k >= 1 ? '#fef08a' : '#fed7aa', 'center', 900);
}
function drawSearch(c, b, view, params, sim, k, t) {
  const arr = params?.day || []; const x = params?.x; const n = arr.length; const gap = 6; const bw = Math.min(90, (b.w - gap * (n + 1)) / n); const ox = b.x + (b.w - (bw * n + gap * (n - 1))) / 2; const y = b.y + b.h * 0.42;
  const st = sim && sim.steps ? sim.steps : []; const i = sim ? Math.min(st.length - 1, Math.floor(ease(k) * st.length)) : -1; const s = st[i];
  arr.forEach((v, j) => { const bx = ox + j * (bw + gap); const out = s && view.tpl === 'bsearch' && (j < s.lo || j > s.hi); const cur = s && s.i === j; const hit = cur && s.hit;
    c.globalAlpha = out ? 0.25 : 1; c.fillStyle = hit ? '#22c55e' : cur ? '#facc15' : '#1e3a8a'; rr(c, bx, y - (cur ? 8 : 0), bw, bw, 10); c.fill(); text(c, String(v), bx + bw / 2, y + bw / 2 - (cur ? 8 : 0), bw * 0.4, hit || cur ? '#0f172a' : '#e0e7ff', 'center', 900); text(c, String(j), bx + bw / 2, y + bw + 14, 12, '#64748b', 'center', 700); c.globalAlpha = 1; });
  text(c, `Tìm x = ${x}`, b.x + b.w / 2, b.y + b.h * 0.15, 26, '#fde68a', 'center', 900);
  if (s) { const bx = ox + s.i * (bw + gap) + bw / 2; c.fillStyle = '#f472b6'; c.beginPath(); c.moveTo(bx, y - 20); c.lineTo(bx - 12, y - 40); c.lineTo(bx + 12, y - 40); c.fill(); }
  text(c, sim ? (k >= 1 ? `${sim.display}` : `So sánh lần ${i + 1}: ${s.v} ${s.hit ? '= x ✔' : s.v < x ? '< x' : '> x'}`) : 'Số lần so sánh: ?', b.x + b.w / 2, b.y + b.h * 0.88, 24, sim && k >= 1 ? '#fef08a' : '#e2e8f0', 'center', 900, false, b.w - 20);
}

// ---------------- Quy tắc của giáo viên / cỗ máy tri thức ----------------
function drawRules(c, b, view, params, sim, k, t) {
  const defs = view.defs || []; const cx = b.x + b.w / 2;
  defs.slice(0, 4).forEach((d, i) => { const x = b.x + b.w * (0.12 + i * 0.25 / Math.max(1, Math.min(4, defs.length) / 4)) ; const y = b.y + b.h * 0.2; panel(c, x - 60, y - 30, 120, 60, '#1f2937', '#f472b6'); text(c, d.label, x, y - 14, 12, '#f9a8d4', 'center', 800, false, 110); text(c, vstr(params?.[d.name]), x, y + 12, 20, '#fff', 'center', 900, false, 110); });
  // máy
  const mx = cx, my = b.y + b.h * 0.62; c.fillStyle = '#831843'; rr(c, mx - b.w * 0.22, my - b.h * 0.2, b.w * 0.44, b.h * 0.34, 20); c.fill();
  for (let i = 0; i < 3; i++) gear(c, mx - b.w * 0.12 + i * b.w * 0.12, my - b.h * 0.05, 18, 8, (i % 2 ? -1 : 1) * t * (sim && k < 0.7 ? 6 : 0.6), '#f9a8d4');
  c.fillStyle = '#0f172a'; c.fillRect(mx - b.w * 0.16, my + b.h * 0.06, b.w * 0.32, 10);
  if (sim) { const kk = clamp((k - 0.5) / 0.4, 0, 1); const cy = my + b.h * 0.06 - 6 + back(kk) * b.h * 0.18; if (kk > 0) { panel(c, mx - b.w * 0.2, cy, b.w * 0.4, b.h * 0.14, '#fdf2f8', '#db2777'); text(c, sim.display, mx, cy + b.h * 0.07, b.h * 0.06, '#831843', 'center', 900, false, b.w * 0.38); } }
  else qmark(c, mx, my + b.h * 0.22, 22, t);
}

const DRAW = { code: drawCode, formula: drawFormula, circuit: drawCircuit, float: drawFloat, water: drawWater, lever: drawLever, mix: drawMix, fall: drawFall, ohm: drawOhm, bubble: drawSort, selection: drawSort, bsearch: drawSearch, linear: drawSearch, rules: drawRules };
export function drawSim(c, b, view, params, sim, k = 1, t = 0) {
  if (!view || !DRAW[view.tpl]) return false;
  c.save(); c.beginPath(); c.rect(b.x - 4, b.y - 4, b.w + 8, b.h + 8); c.clip();
  try { DRAW[view.tpl](c, b, view, params || {}, sim || null, sim ? clamp(k, 0, 1) : 0, t); } catch (e) { console.error(e); }
  c.restore(); return true;
}
// thời lượng hoạt cảnh (giây) theo mẫu – sắp xếp / chương trình chạy theo số bước thật
export function simDuration(view, sim) {
  if (!sim) return 0;
  if (view?.tpl === 'code') return clamp(0.6 + (sim.trace?.length || 1) * 0.18, 1.2, 6);
  if (view?.tpl === 'bubble' || view?.tpl === 'selection') return clamp((sim.steps?.length || 1) * 0.45, 1.5, 7);
  if (view?.tpl === 'bsearch' || view?.tpl === 'linear') return clamp((sim.steps?.length || 1) * 0.7, 1.5, 6);
  if (view?.tpl === 'fall') return clamp(+sim.value || 1, 1.2, 4.5);
  return 2.2;
}
