// Phòng thí nghiệm khổng lồ – đồ họa hoạt hình 2.5D vẽ hoàn toàn bằng Canvas (nguyên bản, không dùng ảnh hay emoji):
// tường máy móc, ống dẫn chất lỏng chạy, bể sủi bọt, cuộn dây phóng tia sét, tường bánh răng, bảng điều khiển nhấp nháy,
// màn hình thí nghiệm lớn ở giữa (vẽ mô phỏng thật), sáu cỗ máy theo khu vực, Giáo sư Siêu Quậy và robot trợ lý Bu-Lông.
// Máy quay tự đổi góc theo diễn biến; tình huống bất ngờ chỉ là hiệu ứng (bóng khổng lồ, phủ bọt, robot nhảy, bánh răng quay ngược,
// cỗ máy đổi màu, thiết bị bí mật trồi lên).
import { audioSettings, cue } from './audio.js';
import { ZONES, ZONE_KEYS } from './shared/lab.mjs';
import { avatarImage } from './art.js';

export const W = 1600, H = 900;
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
const hr = (i, k = 0) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
export const shade = (hex, f) => {
  const n = parseInt(String(hex).slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  if (f >= 0) { r += (255 - r) * f; g += (255 - g) * f; b += (255 - b) * f; } else { r *= 1 + f; g *= 1 + f; b *= 1 + f; }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
};
const rgba = (hex, a) => { const n = parseInt(String(hex).slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
function rr(c, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
const lin = (c, x0, y0, x1, y1, stops) => { const g = c.createLinearGradient(x0, y0, x1, y1); stops.forEach(([o, col]) => g.addColorStop(o, col)); return g; };
const rad = (c, x, y, r, stops) => { const g = c.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r); stops.forEach(([o, col]) => g.addColorStop(o, col)); return g; };
function ball(c, x, y, r, col) { c.fillStyle = rad(c, x, y, r, [[0, shade(col, 0.5)], [0.6, col], [1, shade(col, -0.35)]]); c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
function text(c, s, x, y, px, col = '#fff', align = 'center', w = 900, maxW = 0) { c.font = `${w} ${px}px "Baloo 2", system-ui, sans-serif`; if (maxW) { let p = px; while (p > 10 && c.measureText(s).width > maxW) { p -= 2; c.font = `${w} ${p}px "Baloo 2", system-ui, sans-serif`; } } c.fillStyle = col; c.textAlign = align; c.textBaseline = 'middle'; c.fillText(s, x, y); }
function gear(c, x, y, r, teeth, rot, col, hole = true) {
  c.save(); c.translate(x, y); c.rotate(rot); c.fillStyle = col; c.beginPath();
  for (let i = 0; i < teeth * 2; i++) { const a = i * Math.PI / teeth; const rr2 = i % 2 ? r * 0.8 : r; c.lineTo(Math.cos(a - 0.13) * rr2, Math.sin(a - 0.13) * rr2); c.lineTo(Math.cos(a + 0.13) * rr2, Math.sin(a + 0.13) * rr2); }
  c.closePath(); c.fill(); c.fillStyle = shade(col, 0.25); c.beginPath(); c.arc(0, 0, r * 0.62, 0, TAU); c.fill(); c.fillStyle = col; c.beginPath(); c.arc(0, 0, r * 0.52, 0, TAU); c.fill();
  if (hole) { c.fillStyle = shade(col, -0.45); c.beginPath(); c.arc(0, 0, r * 0.18, 0, TAU); c.fill(); for (let i = 0; i < 4; i++) { c.save(); c.rotate(i * TAU / 4); c.fillStyle = shade(col, -0.2); c.fillRect(-r * 0.06, r * 0.22, r * 0.12, r * 0.26); c.restore(); } }
  c.restore();
}
function bolt(c, x0, y0, x1, y1, seed, col = '#a5f3fc', w = 4) {
  c.save(); c.strokeStyle = col; c.lineWidth = w; c.shadowColor = col; c.shadowBlur = 18; c.lineJoin = 'round'; c.beginPath(); c.moveTo(x0, y0);
  const n = 7; for (let i = 1; i < n; i++) { const k = i / n; c.lineTo(lerp(x0, x1, k) + (hr(seed, i) - 0.5) * 50, lerp(y0, y1, k) + (hr(seed, i + 9) - 0.5) * 24); } c.lineTo(x1, y1); c.stroke();
  c.lineWidth = w * 0.4; c.strokeStyle = '#fff'; c.stroke(); c.restore();
}

// ---------------- Giáo sư Siêu Quậy (thiết kế nguyên bản) ----------------
// st: { face: 'happy'|'wow'|'laugh'|'think'|'oops'|'proud', talk, jump, dance, foam (0..1), lean, point }
export function drawProfessor(c, x, y, s, t, st = {}) {
  const face = st.face || 'happy'; const dance = st.dance || 0;
  const bob = Math.sin(t * 2.4) * 3 * s - (st.jump || 0) * 46 * s - dance * Math.abs(Math.sin(t * 7)) * 22 * s;
  c.save(); c.translate(x, y);
  c.fillStyle = 'rgba(0,0,0,.33)'; c.beginPath(); c.ellipse(0, 4 * s, 90 * s, 16 * s, 0, 0, TAU); c.fill();
  c.translate(0, bob); c.rotate((st.lean || 0) * 0.1 + Math.sin(t * 1.4) * 0.025 + dance * Math.sin(t * 7) * 0.12);
  // chân + giày đỏ to
  [-1, 1].forEach(k => { const lift = dance ? Math.max(0, Math.sin(t * 7 + (k > 0 ? Math.PI : 0))) * 18 * s : 0; c.fillStyle = '#334155'; c.fillRect(k * 22 * s - 9 * s, -56 * s - lift, 18 * s, 46 * s); c.fillStyle = '#ef4444'; rr(c, k * 22 * s - (k < 0 ? 30 : 6) * s, -16 * s - lift, 40 * s, 18 * s, 9 * s); c.fill(); c.fillStyle = '#fff'; c.fillRect(k * 22 * s - (k < 0 ? 26 : 2) * s, -6 * s - lift, 32 * s, 4 * s); });
  // áo blouse dáng quả lê, có vết hóa chất nhiều màu
  c.fillStyle = lin(c, -70 * s, -200 * s, 70 * s, -40 * s, [[0, '#ffffff'], [1, '#dbe4ee']]);
  c.beginPath(); c.moveTo(-46 * s, -200 * s); c.quadraticCurveTo(-92 * s, -110 * s, -74 * s, -50 * s); c.lineTo(74 * s, -50 * s); c.quadraticCurveTo(92 * s, -110 * s, 46 * s, -200 * s); c.closePath(); c.fill();
  c.strokeStyle = '#94a3b8'; c.lineWidth = 2.5 * s; c.stroke();
  [['#a855f7', -44, -90, 9], ['#22c55e', 40, -120, 7], ['#f97316', 20, -72, 6], ['#38bdf8', -30, -140, 5]].forEach(([col, a, b2, r]) => { c.fillStyle = rgba(col, 0.55); c.beginPath(); c.ellipse(a * s, b2 * s, r * s, r * 0.7 * s, 0.4, 0, TAU); c.fill(); });
  c.strokeStyle = '#cbd5e1'; c.lineWidth = 2 * s; c.beginPath(); c.moveTo(0, -196 * s); c.lineTo(0, -54 * s); c.stroke();
  [-160, -128, -96].forEach(yy => { c.fillStyle = '#facc15'; c.beginPath(); c.arc(-6 * s, yy * s, 4 * s, 0, TAU); c.fill(); });
  // túi áo có bút
  c.fillStyle = '#e2e8f0'; c.fillRect(28 * s, -150 * s, 26 * s, 22 * s); c.fillStyle = '#ef4444'; c.fillRect(32 * s, -164 * s, 5 * s, 18 * s); c.fillStyle = '#3b82f6'; c.fillRect(40 * s, -160 * s, 5 * s, 14 * s);
  // tay
  const armL = st.point ? -1.9 : -0.5 + Math.sin(t * 2) * 0.08 + dance * Math.sin(t * 7) * 1.1;
  const armR = st.point ? 0.6 : 0.35 + Math.sin(t * 2.3) * 0.1 - dance * Math.sin(t * 7 + 1) * 1.2;
  const arm = (side, ang, hold) => { c.save(); c.translate(side * 58 * s, -178 * s); c.rotate(side * ang); c.fillStyle = '#f8fafc'; rr(c, -12 * s, 0, 24 * s, 74 * s, 12 * s); c.fill(); c.strokeStyle = '#94a3b8'; c.lineWidth = 2 * s; c.stroke(); c.fillStyle = '#fbcfa5'; c.beginPath(); c.arc(0, 80 * s, 13 * s, 0, TAU); c.fill();
    if (hold) { // bình thí nghiệm sủi bọt
      c.translate(0, 92 * s); c.fillStyle = 'rgba(224,242,254,.85)'; c.beginPath(); c.moveTo(-7 * s, -14 * s); c.lineTo(7 * s, -14 * s); c.lineTo(7 * s, -4 * s); c.lineTo(20 * s, 22 * s); c.quadraticCurveTo(0, 32 * s, -20 * s, 22 * s); c.lineTo(-7 * s, -4 * s); c.closePath(); c.fill();
      c.fillStyle = '#22c55e'; c.beginPath(); c.moveTo(-15 * s, 12 * s); c.lineTo(15 * s, 12 * s); c.lineTo(20 * s, 22 * s); c.quadraticCurveTo(0, 32 * s, -20 * s, 22 * s); c.closePath(); c.fill();
      for (let i = 0; i < 4; i++) { const ph = (t * 0.9 + i * 0.25) % 1; c.fillStyle = `rgba(134,239,172,${1 - ph})`; c.beginPath(); c.arc(Math.sin(t * 3 + i) * 6 * s, (-16 - ph * 40) * s, (3 + ph * 4) * s, 0, TAU); c.fill(); }
    }
    c.restore(); };
  arm(-1, armL, false); arm(1, armR, true);
  // nơ cổ chấm bi
  c.save(); c.translate(0, -198 * s); c.fillStyle = '#facc15'; c.beginPath(); c.moveTo(0, 0); c.lineTo(-24 * s, -12 * s); c.lineTo(-24 * s, 12 * s); c.closePath(); c.moveTo(0, 0); c.lineTo(24 * s, -12 * s); c.lineTo(24 * s, 12 * s); c.closePath(); c.fill(); c.fillStyle = '#e11d48'; [[-15, -3], [-12, 5], [14, -4], [16, 5]].forEach(([a, b2]) => { c.beginPath(); c.arc(a * s, b2 * s, 2.6 * s, 0, TAU); c.fill(); }); c.beginPath(); c.arc(0, 0, 5 * s, 0, TAU); c.fill(); c.restore();
  // đầu
  c.save(); c.translate(0, -262 * s); c.rotate(Math.sin(t * 1.8) * 0.05 + dance * Math.sin(t * 7) * 0.15);
  // mái tóc bông kẹo màu ngọc lam → hồng (đặc trưng riêng)
  const puffs = [[-62, -10, 30], [-48, -46, 34], [-14, -66, 36], [24, -64, 34], [56, -40, 32], [66, -4, 28], [-70, 22, 22], [72, 26, 22], [0, -34, 30]];
  puffs.forEach(([a, b2, r], i) => { const wob = Math.sin(t * 2 + i) * 2 * s; c.fillStyle = rad(c, a * s, b2 * s + wob, r * s, [[0, '#ccfbf1'], [0.5, i % 2 ? '#5eead4' : '#f9a8d4'], [1, i % 2 ? '#14b8a6' : '#ec4899']]); c.beginPath(); c.arc(a * s, b2 * s + wob, r * s, 0, TAU); c.fill(); });
  // tai + mặt
  c.fillStyle = '#f2b98b'; c.beginPath(); c.ellipse(-52 * s, 8 * s, 10 * s, 14 * s, 0, 0, TAU); c.ellipse(52 * s, 8 * s, 10 * s, 14 * s, 0, 0, TAU); c.fill();
  c.fillStyle = rad(c, 0, 4 * s, 54 * s, [[0, '#ffe0c2'], [0.7, '#fbcfa5'], [1, '#eaa877']]); c.beginPath(); c.ellipse(0, 6 * s, 50 * s, 52 * s, 0, 0, TAU); c.fill();
  // kính bảo hộ to bằng đồng đẩy lên trán
  c.fillStyle = '#7c2d12'; c.fillRect(-50 * s, -36 * s, 100 * s, 9 * s);
  [-20, 20].forEach(a => { c.fillStyle = '#b45309'; c.beginPath(); c.arc(a * s, -32 * s, 17 * s, 0, TAU); c.fill(); c.fillStyle = rad(c, a * s, -32 * s, 13 * s, [[0, '#e0f2fe'], [1, '#38bdf8']]); c.beginPath(); c.arc(a * s, -32 * s, 12.5 * s, 0, TAU); c.fill(); c.fillStyle = 'rgba(255,255,255,.8)'; c.beginPath(); c.arc((a - 4) * s, -36 * s, 3.5 * s, 0, TAU); c.fill(); });
  // lông mày rậm biểu cảm
  const browUp = face === 'wow' || face === 'oops' ? -8 : face === 'think' ? -4 : 0;
  c.strokeStyle = '#0f766e'; c.lineWidth = 7 * s; c.lineCap = 'round';
  c.beginPath(); c.moveTo(-34 * s, (-8 + browUp) * s); c.quadraticCurveTo(-20 * s, (-16 + browUp) * s, -8 * s, (face === 'think' ? -12 : -8 + browUp) * s); c.stroke();
  c.beginPath(); c.moveTo(34 * s, (-8 + browUp) * s); c.quadraticCurveTo(20 * s, (-16 + browUp) * s, 8 * s, (-8 + browUp) * s); c.stroke();
  // mắt
  const blink = (t % 4.3) < 0.12;
  [-20, 20].forEach(a => {
    if (face === 'laugh' || face === 'proud') { c.strokeStyle = '#1f2937'; c.lineWidth = 4 * s; c.beginPath(); c.arc(a * s, 8 * s, 8 * s, Math.PI * 1.1, Math.PI * 1.9); c.stroke(); return; }
    c.fillStyle = '#fff'; c.beginPath(); c.ellipse(a * s, 6 * s, 11 * s, blink ? 1.5 * s : (face === 'wow' || face === 'oops' ? 14 : 12) * s, 0, 0, TAU); c.fill();
    if (!blink) { const look = face === 'think' ? -4 : Math.sin(t * 0.8) * 2; c.fillStyle = '#1f2937'; c.beginPath(); c.arc((a + look) * s, (face === 'think' ? 2 : 8) * s, 6 * s, 0, TAU); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc((a + look + 2) * s, (face === 'think' ? 0 : 5) * s, 2 * s, 0, TAU); c.fill(); }
  });
  // mũi tròn hồng
  ball(c, 0, 24 * s, 11 * s, '#fb7185');
  // ria mép xoăn màu ngọc lam
  c.fillStyle = '#0d9488'; [-1, 1].forEach(k => { c.beginPath(); c.moveTo(0, 32 * s); c.quadraticCurveTo(k * 22 * s, 24 * s, k * 34 * s, 36 * s); c.quadraticCurveTo(k * 42 * s, 28 * s, k * 38 * s, 22 * s); c.quadraticCurveTo(k * 46 * s, 30 * s, k * 36 * s, 42 * s); c.quadraticCurveTo(k * 18 * s, 44 * s, 0, 38 * s); c.fill(); });
  // miệng
  const talk = st.talk ? Math.abs(Math.sin(t * 16)) : 0;
  c.fillStyle = '#7f1d1d';
  if (face === 'wow' || face === 'oops') { c.beginPath(); c.ellipse(0, 50 * s, 9 * s, 12 * s, 0, 0, TAU); c.fill(); }
  else if (face === 'laugh' || face === 'proud') { c.beginPath(); c.moveTo(-18 * s, 44 * s); c.quadraticCurveTo(0, 68 * s, 18 * s, 44 * s); c.closePath(); c.fill(); c.fillStyle = '#fda4af'; c.beginPath(); c.ellipse(0, 56 * s, 8 * s, 4 * s, 0, 0, TAU); c.fill(); }
  else if (face === 'think') { c.strokeStyle = '#7f1d1d'; c.lineWidth = 4 * s; c.beginPath(); c.moveTo(-10 * s, 48 * s); c.quadraticCurveTo(0, 44 * s, 12 * s, 50 * s); c.stroke(); }
  else { c.beginPath(); c.moveTo(-15 * s, 44 * s); c.quadraticCurveTo(0, (54 + talk * 10) * s, 15 * s, 44 * s); c.quadraticCurveTo(0, (48 + talk * 4) * s, -15 * s, 44 * s); c.fill(); }
  // má hồng
  c.fillStyle = 'rgba(251,113,133,.35)'; c.beginPath(); c.ellipse(-34 * s, 28 * s, 9 * s, 6 * s, 0, 0, TAU); c.ellipse(34 * s, 28 * s, 9 * s, 6 * s, 0, 0, TAU); c.fill();
  c.restore();
  // bọt màu phủ kín (tình huống bất ngờ)
  const foam = st.foam || 0;
  if (foam > 0) {
    const cols = ['#f9a8d4', '#a5f3fc', '#fde68a', '#c4b5fd', '#bbf7d0'];
    for (let i = 0; i < 46; i++) { const k = i / 46; if (k > foam) break; const fx = (hr(i, 2) - 0.5) * 170 * s; const fy = -30 * s - hr(i, 5) * 320 * s; const fr = (16 + hr(i, 7) * 20) * s * (1 + Math.sin(t * 3 + i) * 0.05);
      c.fillStyle = cols[i % cols.length]; c.globalAlpha = 0.92; c.beginPath(); c.arc(fx, fy, fr, 0, TAU); c.fill(); c.fillStyle = 'rgba(255,255,255,.7)'; c.beginPath(); c.arc(fx - fr * 0.3, fy - fr * 0.3, fr * 0.25, 0, TAU); c.fill(); c.globalAlpha = 1; }
    if (foam > 0.8) { [-20, 20].forEach(a => { c.fillStyle = '#fff'; c.beginPath(); c.arc(a * s, -268 * s, 10 * s, 0, TAU); c.fill(); c.fillStyle = '#1f2937'; c.beginPath(); c.arc(a * s, -266 * s, 5 * s, 0, TAU); c.fill(); }); }
  }
  c.restore();
}

// ---------------- Robot trợ lý Bu-Lông ----------------
export function drawRobot(c, x, y, s, t, st = {}) {
  const dance = st.dance || 0; const mood = st.mood || 'happy';
  const bob = Math.sin(t * 3) * 3 * s - (st.jump || 0) * 36 * s - dance * Math.abs(Math.sin(t * 8)) * 26 * s;
  c.save(); c.translate(x, y);
  c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.ellipse(0, 4 * s, 62 * s, 12 * s, 0, 0, TAU); c.fill();
  c.translate(0, bob); c.rotate(dance * Math.sin(t * 8) * 0.2);
  // bánh xích
  c.fillStyle = '#334155'; rr(c, -54 * s, -30 * s, 108 * s, 30 * s, 15 * s); c.fill(); for (let i = 0; i < 6; i++) { const ox = ((i * 18 + t * 40 * (dance ? 3 : 1)) % 108) - 54; c.fillStyle = '#64748b'; c.fillRect(ox * s, -28 * s, 6 * s, 26 * s); }
  [-36, 0, 36].forEach(a => { c.fillStyle = '#94a3b8'; c.beginPath(); c.arc(a * s, -15 * s, 10 * s, 0, TAU); c.fill(); });
  // thân hình trụ
  c.fillStyle = lin(c, -46 * s, 0, 46 * s, 0, [[0, '#f59e0b'], [0.5, '#fcd34d'], [1, '#d97706']]); rr(c, -46 * s, -120 * s, 92 * s, 92 * s, 18 * s); c.fill(); c.strokeStyle = '#92400e'; c.lineWidth = 3 * s; c.stroke();
  c.fillStyle = '#1e293b'; rr(c, -30 * s, -104 * s, 60 * s, 40 * s, 8 * s); c.fill();
  for (let i = 0; i < 5; i++) { c.fillStyle = ['#ef4444', '#22c55e', '#38bdf8', '#facc15', '#a855f7'][i]; c.globalAlpha = 0.4 + 0.6 * ((Math.sin(t * 5 + i * 1.3) + 1) / 2); c.beginPath(); c.arc((-20 + i * 10) * s, -92 * s, 3.5 * s, 0, TAU); c.fill(); } c.globalAlpha = 1;
  // kim đồng hồ đo
  c.strokeStyle = '#4ade80'; c.lineWidth = 2.5 * s; c.beginPath(); c.moveTo(0, -70 * s); c.lineTo(Math.cos(-Math.PI / 2 + Math.sin(t * 2) * 0.8) * 16 * s, -70 * s + Math.sin(-Math.PI / 2 + Math.sin(t * 2) * 0.8) * 16 * s); c.stroke();
  // tay kẹp
  const arm = (k) => { const a = k * (0.5 + Math.sin(t * 2.2 + k) * 0.15 + dance * Math.sin(t * 8 + (k > 0 ? 0 : Math.PI)) * 1.2 + (st.wave && k > 0 ? -1.6 + Math.sin(t * 10) * 0.4 : 0));
    c.save(); c.translate(k * 46 * s, -96 * s); c.rotate(a); c.strokeStyle = '#64748b'; c.lineWidth = 9 * s; c.lineCap = 'round'; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, 54 * s); c.stroke(); c.fillStyle = '#94a3b8'; c.beginPath(); c.arc(0, 0, 9 * s, 0, TAU); c.fill();
    c.strokeStyle = '#475569'; c.lineWidth = 6 * s; c.beginPath(); c.moveTo(-8 * s, 66 * s); c.lineTo(0, 54 * s); c.lineTo(8 * s, 66 * s); c.stroke(); c.restore(); };
  arm(-1); arm(1);
  // cổ lò xo + đầu vòm có màn hình mặt
  c.strokeStyle = '#94a3b8'; c.lineWidth = 4 * s; c.beginPath(); for (let i = 0; i <= 8; i++) c.lineTo((i % 2 ? -10 : 10) * s, (-120 - i * 2.5) * s); c.stroke();
  c.save(); c.translate(0, -172 * s); c.rotate(Math.sin(t * 1.7) * 0.08 + (st.spin || 0) * TAU);
  c.fillStyle = lin(c, -50 * s, -40 * s, 50 * s, 40 * s, [[0, '#e2e8f0'], [1, '#94a3b8']]); rr(c, -52 * s, -38 * s, 104 * s, 76 * s, 30 * s); c.fill(); c.strokeStyle = '#475569'; c.lineWidth = 3 * s; c.stroke();
  c.fillStyle = '#0f172a'; rr(c, -40 * s, -26 * s, 80 * s, 52 * s, 20 * s); c.fill();
  const ec = mood === 'wow' ? '#fde047' : mood === 'sad' ? '#93c5fd' : '#5eead4'; c.fillStyle = ec; c.shadowColor = ec; c.shadowBlur = 12 * s;
  if (mood === 'happy' || mood === 'party') { [-16, 16].forEach(a => { c.beginPath(); c.arc(a * s, -2 * s, 9 * s, Math.PI, TAU); c.lineWidth = 5 * s; c.strokeStyle = ec; c.stroke(); }); }
  else if (mood === 'wow') { [-16, 16].forEach(a => { c.beginPath(); c.arc(a * s, -4 * s, 9 * s, 0, TAU); c.fill(); }); }
  else { [-16, 16].forEach(a => { c.fillRect((a - 8) * s, -6 * s, 16 * s, 5 * s); }); }
  c.beginPath(); c.arc(0, 12 * s, mood === 'wow' ? 5 * s : 8 * s, 0, Math.PI); c.fill(); c.shadowBlur = 0;
  // ăng-ten bóng đèn
  c.strokeStyle = '#64748b'; c.lineWidth = 3 * s; c.beginPath(); c.moveTo(0, -38 * s); c.lineTo(0, -60 * s); c.stroke(); const lit = 0.5 + 0.5 * Math.sin(t * 6); c.fillStyle = `rgba(248,113,113,${0.5 + lit * 0.5})`; c.shadowColor = '#f87171'; c.shadowBlur = 16 * lit; c.beginPath(); c.arc(0, -64 * s, 8 * s, 0, TAU); c.fill(); c.shadowBlur = 0;
  [-1, 1].forEach(k => { c.fillStyle = '#64748b'; c.beginPath(); c.arc(k * 54 * s, 0, 9 * s, 0, TAU); c.fill(); });
  c.restore();
  c.restore();
}

// ---------------- Cỗ máy của từng khu vực ----------------
function drawMachine(c, zone, x, y, s, t, st = {}) {
  const Z = ZONES[zone] || ZONES.general; const col = Z.color; const run = st.run || 0; const shake = run ? Math.sin(t * 60) * 3 * run * s : 0;
  c.save(); c.translate(x + shake, y);
  if (st.hue) c.filter = `hue-rotate(${st.hue}deg) saturate(1.4)`;
  c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(0, 6 * s, 170 * s, 26 * s, 0, 0, TAU); c.fill();
  // bệ máy kim loại
  c.fillStyle = lin(c, 0, -60 * s, 0, 0, [[0, '#64748b'], [1, '#334155']]); rr(c, -150 * s, -56 * s, 300 * s, 58 * s, 14 * s); c.fill();
  for (let i = 0; i < 7; i++) { c.fillStyle = (Math.floor(t * 4) + i) % 7 < 2 + run * 5 ? col : '#1e293b'; c.beginPath(); c.arc((-108 + i * 36) * s, -28 * s, 7 * s, 0, TAU); c.fill(); }
  c.fillStyle = 'repeating-linear-gradient'; c.fillStyle = '#facc15'; for (let i = 0; i < 10; i++) { c.save(); c.beginPath(); c.rect(-150 * s, -6 * s, 300 * s, 8 * s); c.clip(); c.fillStyle = i % 2 ? '#111827' : '#facc15'; c.beginPath(); c.moveTo((-150 + i * 32) * s, 2 * s); c.lineTo((-134 + i * 32) * s, -6 * s); c.lineTo((-118 + i * 32) * s, -6 * s); c.lineTo((-134 + i * 32) * s, 2 * s); c.fill(); c.restore(); }
  c.translate(0, -56 * s);
  const body = (w, h) => { c.fillStyle = lin(c, -w / 2, 0, w / 2, 0, [[0, shade(col, -0.35)], [0.45, col], [1, shade(col, -0.45)]]); rr(c, -w / 2, -h, w, h, 22 * s); c.fill(); c.strokeStyle = shade(col, -0.55); c.lineWidth = 4 * s; c.stroke(); };
  switch (zone) {
    case 'code': {
      body(230 * s, 190 * s); c.fillStyle = '#020617'; rr(c, -90 * s, -170 * s, 180 * s, 110 * s, 12 * s); c.fill();
      c.font = `800 ${22 * s}px ui-monospace, monospace`; c.textAlign = 'left'; c.textBaseline = 'middle';
      ['for i in', '  x += 2', 'print(x)'].forEach((l, i) => { c.fillStyle = ['#f472b6', '#e2e8f0', '#38bdf8'][i]; c.fillText(l.slice(0, Math.floor((t * 6 + i * 4) % 14)), -78 * s, (-146 + i * 30) * s); });
      if (Math.floor(t * 2) % 2) { c.fillStyle = '#4ade80'; c.fillRect(30 * s, -96 * s, 12 * s, 4 * s); }
      c.fillStyle = '#1e293b'; rr(c, -100 * s, -48 * s, 200 * s, 34 * s, 8 * s); c.fill(); for (let i = 0; i < 12; i++) for (let j = 0; j < 2; j++) { c.fillStyle = (i + j + Math.floor(t * 8)) % 9 === 0 ? col : '#475569'; c.fillRect((-94 + i * 16) * s, (-44 + j * 14) * s, 12 * s, 10 * s); }
      break;
    }
    case 'math': {
      body(230 * s, 170 * s); const sp = t * (0.6 + run * 6) * (st.reverse ? -1 : 1);
      gear(c, -50 * s, -96 * s, 54 * s, 12, sp, '#fde047'); gear(c, 44 * s, -120 * s, 38 * s, 9, -sp * 1.4, '#fb923c'); gear(c, 50 * s, -48 * s, 28 * s, 8, sp * 1.9, '#fef08a');
      text(c, '+ − × ÷', 0, -186 * s, 26 * s, '#fff7ed'); break;
    }
    case 'logic': {
      body(210 * s, 200 * s); c.fillStyle = '#052e16'; rr(c, -84 * s, -180 * s, 168 * s, 150 * s, 10 * s); c.fill();
      c.strokeStyle = '#22c55e'; c.lineWidth = 3 * s; for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(-80 * s, (-166 + i * 24) * s); c.lineTo((-30 + (i % 3) * 20) * s, (-166 + i * 24) * s); c.lineTo((-30 + (i % 3) * 20) * s, -100 * s); c.lineTo(70 * s, -100 * s); c.stroke(); }
      const on = Math.sin(t * 3) > 0 || run; c.fillStyle = on ? '#fef08a' : '#334155'; c.shadowColor = '#fde047'; c.shadowBlur = on ? 30 : 0; c.beginPath(); c.arc(0, -232 * s, 26 * s, 0, TAU); c.fill(); c.shadowBlur = 0; c.fillStyle = '#64748b'; c.fillRect(-12 * s, -210 * s, 24 * s, 14 * s);
      ['A', 'B', 'C'].forEach((l, i) => { const up = (Math.floor(t * 1.5 + i) % 2) === 0; c.fillStyle = up ? '#22c55e' : '#475569'; rr(c, (-70 + i * 50) * s, -60 * s, 34 * s, 22 * s, 11 * s); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc((up ? -44 : -60) * s + i * 50 * s, -49 * s, 8 * s, 0, TAU); c.fill(); });
      break;
    }
    case 'science': {
      c.fillStyle = '#475569'; c.fillRect(-70 * s, -60 * s, 140 * s, 60 * s); for (let i = 0; i < 5; i++) { c.fillStyle = i % 2 ? '#f97316' : '#fde047'; c.beginPath(); c.moveTo((-50 + i * 25) * s, -60 * s); c.quadraticCurveTo((-42 + i * 25) * s, (-90 - Math.sin(t * 12 + i) * 12 - run * 20) * s, (-34 + i * 25) * s, -60 * s); c.fill(); }
      c.fillStyle = 'rgba(224,242,254,.4)'; c.beginPath(); c.moveTo(-22 * s, -260 * s); c.lineTo(22 * s, -260 * s); c.lineTo(22 * s, -200 * s); c.lineTo(100 * s, -70 * s); c.quadraticCurveTo(0, -46 * s, -100 * s, -70 * s); c.lineTo(-22 * s, -200 * s); c.closePath(); c.fill(); c.strokeStyle = '#e0f2fe'; c.lineWidth = 4 * s; c.stroke();
      c.save(); c.clip(); c.fillStyle = rgba(col, 0.85); c.fillRect(-110 * s, (-150 + Math.sin(t * 3) * 4) * s, 220 * s, 120 * s);
      for (let i = 0; i < 14; i++) { const ph = (t * (0.5 + run) + i / 14) % 1; c.fillStyle = 'rgba(255,255,255,.7)'; c.beginPath(); c.arc(((i * 37) % 160 - 80) * s * (1 - ph * 0.6), (-60 - ph * 150) * s, (3 + (i % 3) * 2) * s, 0, TAU); c.fill(); } c.restore();
      break;
    }
    case 'sort': {
      body(280 * s, 120 * s); c.fillStyle = '#1e293b'; rr(c, -140 * s, -140 * s, 280 * s, 26 * s, 13 * s); c.fill();
      for (let i = 0; i < 5; i++) { const ox = ((i * 64 + t * 30 * (1 + run * 4)) % 320) - 160; const h = [40, 70, 30, 55, 85][i]; c.fillStyle = ['#fb923c', '#fdba74', '#f97316', '#fed7aa', '#ea580c'][i]; rr(c, (ox - 22) * s, (-140 - h) * s, 44 * s, h * s, 6 * s); c.fill(); text(c, String([3, 7, 1, 5, 9][i]), ox * s, (-140 - h / 2) * s, 22 * s, '#fff'); }
      [-110, -40, 30, 100].forEach((a, i) => { c.save(); c.translate(a * s, -60 * s); c.rotate(t * 2 * (1 + run * 3)); c.fillStyle = '#64748b'; c.beginPath(); c.arc(0, 0, 18 * s, 0, TAU); c.fill(); c.fillStyle = '#cbd5e1'; c.fillRect(-2 * s, -18 * s, 4 * s, 36 * s); c.restore(); });
      break;
    }
    default: {
      body(220 * s, 150 * s); c.fillStyle = 'rgba(224,242,254,.3)'; c.beginPath(); c.arc(0, -170 * s, 80 * s, Math.PI, TAU); c.fill(); c.strokeStyle = '#e0f2fe'; c.lineWidth = 4 * s; c.stroke();
      // bộ não phát sáng trong vòm kính
      c.fillStyle = '#f9a8d4'; [[-30, -190, 30], [10, -205, 32], [36, -180, 26], [-6, -170, 28]].forEach(([a, b2, r]) => { c.beginPath(); c.arc(a * s, b2 * s, r * s, 0, TAU); c.fill(); });
      c.strokeStyle = '#db2777'; c.lineWidth = 3 * s; c.beginPath(); c.moveTo(-40 * s, -195 * s); c.quadraticCurveTo(-10 * s, -215 * s, 10 * s, -190 * s); c.quadraticCurveTo(30 * s, -170 * s, 50 * s, -185 * s); c.stroke();
      if (run || Math.sin(t * 2) > 0.7) bolt(c, -70 * s, -150 * s, 70 * s, -230 * s, Math.floor(t * 12), '#f0abfc', 3 * s);
      break;
    }
  }
  // cần gạt kích hoạt bên phải
  c.save(); c.translate(150 * s, -40 * s); c.fillStyle = '#334155'; rr(c, -14 * s, -20 * s, 28 * s, 40 * s, 6 * s); c.fill();
  c.rotate(-0.6 + (st.lever || 0) * 1.2); c.fillStyle = '#94a3b8'; c.fillRect(-4 * s, -90 * s, 8 * s, 90 * s); ball(c, 0, -94 * s, 16 * s, '#ef4444'); c.restore();
  c.filter = 'none';
  c.restore();
}
// cỗ máy thu nhỏ ở hàng sau (6 khu vực)
function drawMiniStation(c, zone, x, y, s, t, active) {
  const Z = ZONES[zone]; c.save(); c.translate(x, y);
  if (active) { c.fillStyle = rgba(Z.color, 0.25 + 0.15 * Math.sin(t * 4)); c.beginPath(); c.ellipse(0, 0, 90 * s, 22 * s, 0, 0, TAU); c.fill(); }
  c.fillStyle = shade(Z.color, -0.5); rr(c, -60 * s, -110 * s, 120 * s, 110 * s, 14 * s); c.fill(); c.fillStyle = active ? Z.color : shade(Z.color, -0.2); rr(c, -52 * s, -102 * s, 104 * s, 66 * s, 10 * s); c.fill();
  c.fillStyle = '#0f172a'; rr(c, -44 * s, -96 * s, 88 * s, 54 * s, 8 * s); c.fill();
  text(c, Z.short.toUpperCase(), 0, -69 * s, 17 * s, active ? Z.color : shade(Z.color, 0.2), 'center', 900, 84 * s);
  for (let i = 0; i < 4; i++) { c.fillStyle = (Math.floor(t * 3) + i) % 4 === 0 ? '#fef08a' : '#334155'; c.beginPath(); c.arc((-30 + i * 20) * s, -20 * s, 5 * s, 0, TAU); c.fill(); }
  c.restore();
}

// ---------------- Sân khấu ----------------
const SHOTS = {
  wide: { x: 800, y: 450, z: 1 }, monitor: { x: 800, y: 300, z: 1.32 }, machine: { x: 800, y: 560, z: 1.45 }, lab: { x: 800, y: 420, z: 1.06 },
  prof: { x: 330, y: 560, z: 1.75 }, robot: { x: 1290, y: 600, z: 1.8 }, floor: { x: 1080, y: 650, z: 1.6 }, party: { x: 800, y: 470, z: 1.02 }, gears: { x: 1260, y: 250, z: 1.7 },
};
export class LabStage {
  constructor(canvas, o = {}) {
    this.cv = canvas; this.c = canvas.getContext('2d'); this.mode = o.mode || 'host';
    this.phase = 'lobby'; this.zone = 'code'; this.round = 0; this.total = 0;
    this.cam = { ...SHOTS.wide }; this.shot = 'wide'; this.shotUntil = 0; this.home = 'wide';
    this.prof = { face: 'happy', faceUntil: 0, talkUntil: 0, jump: 0, foam: 0, foamUntil: 0, dance: 0, point: 0 };
    this.bot = { mood: 'happy', moodUntil: 0, jump: 0, dance: 0, danceUntil: 0, spin: 0, wave: 0 };
    this.machine = { run: 0, lever: 0, hue: 0, hueUntil: 0, reverseUntil: 0 };
    this.secret = { at: 0 }; this.bigBubble = null; this.parts = []; this.smoke = []; this.zaps = []; this.banner = null; this.say_ = null;
    this.panel = 0; this.roster = []; this.progress = 0; this.progressShown = 0; this.screenFn = null; this.shake = 0; this.flash = 0; this.lights = 0;
    this.t0 = performance.now(); this.lastNow = this.t0;
    this.resize(); this._rs = () => this.resize(); addEventListener('resize', this._rs);
    const loop = () => { this.loop(); this.raf = requestAnimationFrame(loop); }; loop();
  }
  destroy() { cancelAnimationFrame(this.raf); removeEventListener('resize', this._rs); }
  resize() { const r = this.cv.getBoundingClientRect(); const dpr = Math.min(2, devicePixelRatio || 1); this.cv.width = Math.max(1, r.width * dpr); this.cv.height = Math.max(1, r.height * dpr); }
  setPanel(f) { this.panel = clamp(+f || 0, 0, 0.5); }
  setZone(z) { if (ZONES[z]) this.zone = z; }
  setScreen(fn) { this.screenFn = fn; }
  setRoster(list) { this.roster = (list || []).slice(0, 80); }
  setProgress(p) { this.progress = clamp(p || 0, 0, 1); }
  setShot(s, ms = 0) { if (!SHOTS[s]) return; if (audioSettings.calm && ms && s !== this.home) return; this.shot = s; this.shotUntil = ms ? performance.now() + ms : 0; }
  setHome(s) { this.home = s; if (!this.shotUntil) this.shot = s; }
  face(f, ms = 1600) { this.prof.face = f; this.prof.faceUntil = performance.now() + ms; }
  say(text, ms = 4200) { this.say_ = { text: String(text || '').slice(0, 140), until: performance.now() + ms }; this.prof.talkUntil = performance.now() + Math.min(ms, 600 + String(text).length * 55); }
  banner_(text, color = '#facc15', ms = 2600) { this.banner = { text, color, at: performance.now(), until: performance.now() + ms }; }
  setPhase(ph, info = {}) {
    const prev = this.phase; this.phase = ph; if (info.zone) this.setZone(info.zone); this.round = info.round || this.round; this.total = info.total || this.total;
    if (ph === 'lobby') { this.setHome('wide'); }
    if (ph === 'intro') { this.setHome('wide'); this.setShot('prof', 5500); this.face('laugh', 2500); this.bot.wave = performance.now() + 3000; this.puff(800, 640, '#a78bfa', 18); }
    if (ph === 'observe') { this.setHome('monitor'); this.setShot('machine', 2200); this.banner_(`VÒNG ${this.round}: ${(ZONES[this.zone]?.name || '').toUpperCase()}`, ZONES[this.zone]?.color, 2600); this.face('think', 3000); this.machine.lever = 0; this.puff(800, 600, ZONES[this.zone]?.color || '#fff', 14); cue('whoosh'); }
    if (ph === 'lab') { this.setHome('lab'); this.face('happy'); this.progress = 0; }
    if (ph === 'reveal') { this.boom(); this.setHome('monitor'); }
    if (ph === 'summary') { this.setHome('wide'); this.face('proud', 3000); }
    if (ph === 'results' || ph === 'ended') { this.setHome('party'); this.celebrate(); }
    if (prev !== ph) this.lights = 1;
  }
  boom() { const n = performance.now(); this.machine.run = 1; this.machine.lever = 1; this.shake = 1; this.flash = 0.9; this.setShot('machine', 1600); setTimeout(() => this.setShot('monitor', 0), 1700);
    for (let i = 0; i < 4; i++) this.zaps.push({ at: n + i * 120, seed: Math.random() * 99, x0: 160, y0: 210, x1: 600 + Math.random() * 400, y1: 300 + Math.random() * 300 });
    this.puff(800, 520, ZONES[this.zone]?.color || '#fff', 40); this.burst(800, 420, '#fde047', 40); this.face('wow', 1800); this.bot.mood = 'wow'; this.bot.moodUntil = n + 1800; this.bot.jump = 1; cue('boomReveal'); }
  celebrate() { this.prof.dance = 1; this.bot.dance = 1; this.bot.danceUntil = performance.now() + 1e9; this.confetti(160); this.face('laugh', 6000); this.bot.mood = 'party'; cue('celebrate'); setTimeout(() => this.confetti(120), 1800); }
  fx(e) {
    const n = performance.now();
    if (e.type === 'join') { this.puff(200 + Math.random() * 1200, 860, '#a5f3fc', 4); cue('bubbles'); }
    if (e.type === 'correct') { const x = 500 + Math.random() * 600; this.puff(x, 560, ZONES[this.zone]?.color || '#4ade80', 8); this.burst(x, 520, '#fde047', 12); this.prof.jump = Math.max(this.prof.jump, 0.6); this.machine.run = Math.max(this.machine.run, 0.45); if (!this._lastOk || n - this._lastOk > 900) { cue('correct'); this._lastOk = n; } }
    if (e.type === 'activate') { this.machine.run = Math.max(this.machine.run, 0.3); this.machine.lever = 1; setTimeout(() => { this.machine.lever = 0; }, 500); if (!this._lastAct || n - this._lastAct > 700) { cue('lever'); this._lastAct = n; } }
    if (e.type === 'boom') this.boom();
    if (e.type === 'event') this.event(e.key, e.line);
  }
  event(key, line) {
    const n = performance.now(); this.banner_(line || 'Bất ngờ!', '#f472b6', 3400); this.bot.mood = 'wow'; this.bot.moodUntil = n + 2400;
    if (key === 'bubble') { this.bigBubble = { at: n }; this.setShot('wide', 4200); cue('inflate'); setTimeout(() => cue('pop'), 3800); }
    if (key === 'foam') { this.prof.foamUntil = n + 5200; this.face('oops', 5200); this.setShot('prof', 3600); cue('splat'); setTimeout(() => cue('bubbles'), 300); }
    if (key === 'dance') { this.bot.dance = 1; this.bot.danceUntil = n + 4500; this.bot.mood = 'party'; this.setShot('robot', 3600); cue('robotdance'); }
    if (key === 'gears') { this.machine.reverseUntil = n + 5000; this.setShot('gears', 3200); this.face('wow', 2000); cue('gearbig'); }
    if (key === 'color') { this.machine.hueUntil = n + 5000; this.setShot('machine', 3200); cue('magic'); }
    if (key === 'secret') { this.secret = { at: n }; this.setShot('floor', 3800); this.face('wow', 2400); cue('rumble'); setTimeout(() => cue('robotboot'), 900); }
  }
  puff(x, y, col, n = 10) { for (let i = 0; i < n; i++) this.smoke.push({ x: x + (Math.random() - 0.5) * 120, y: y + (Math.random() - 0.5) * 30, vx: (Math.random() - 0.5) * 1.4, vy: -0.6 - Math.random() * 1.2, r: 20 + Math.random() * 30, life: 1, col }); }
  burst(x, y, col, n = 18) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU; const v = 3 + Math.random() * 7; this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 4, life: 1, col: i % 3 ? col : '#ffffff', r: 3 + Math.random() * 4, star: i % 4 === 0 }); } }
  confetti(n = 120) { const cols = ['#f472b6', '#facc15', '#38bdf8', '#4ade80', '#a78bfa', '#fb923c']; for (let i = 0; i < n; i++) this.parts.push({ x: 800 + (Math.random() - 0.5) * 1500, y: -40 - Math.random() * 400, vx: (Math.random() - 0.5) * 2, vy: 2 + Math.random() * 3, life: 3, col: cols[i % 6], r: 4 + Math.random() * 5, conf: true, rot: Math.random() * TAU }); }

  loop() {
    const now = performance.now(); const dt = Math.min(0.05, (now - this.lastNow) / 1000); this.lastNow = now; const t = (now - this.t0) / 1000;
    const c = this.c; const cw = this.cv.width, ch = this.cv.height; if (!cw || !ch) return;
    // máy quay
    if (this.shotUntil && now > this.shotUntil) { this.shotUntil = 0; this.shot = this.home; }
    const target = SHOTS[this.shot] || SHOTS.wide; const k = 1 - Math.pow(0.04, dt);
    const aspect = cw / ch; const viewW = Math.min(1600, 900 * aspect) / target.z;
    this.cam.x = lerp(this.cam.x, target.x + this.panel * viewW / 2 + (this.shot === 'wide' && this.phase === 'lobby' ? Math.sin(t * 0.15) * 40 : 0), k); this.cam.y = lerp(this.cam.y, target.y, k); this.cam.z = lerp(this.cam.z, target.z, k);
    this.shake = Math.max(0, this.shake - dt * 1.6); this.flash = Math.max(0, this.flash - dt * 1.8); this.lights = Math.max(0, this.lights - dt * 0.8);
    this.machine.run = Math.max(0, this.machine.run - dt * 0.5); this.prof.jump = Math.max(0, this.prof.jump - dt * 2.2); this.bot.jump = Math.max(0, this.bot.jump - dt * 2.2);
    if (this.bot.danceUntil && now > this.bot.danceUntil) { this.bot.dance = 0; this.bot.danceUntil = 0; }
    if (this.prof.faceUntil && now > this.prof.faceUntil) { this.prof.face = 'happy'; this.prof.faceUntil = 0; }
    if (this.bot.moodUntil && now > this.bot.moodUntil) { this.bot.mood = this.bot.dance ? 'party' : 'happy'; this.bot.moodUntil = 0; }
    this.prof.foam = now < this.prof.foamUntil ? Math.min(1, this.prof.foam + dt * 1.5) : Math.max(0, this.prof.foam - dt * 0.7);
    this.machine.hue = now < this.machine.hueUntil ? (this.machine.hue + dt * 240) % 360 : 0;
    this.progressShown = lerp(this.progressShown, this.progress, 1 - Math.pow(0.1, dt));
    const sc = Math.max(cw / W, ch / H) * this.cam.z; const sh = this.shake * 14;
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#0b1020'; c.fillRect(0, 0, cw, ch);
    c.setTransform(sc, 0, 0, sc, cw / 2 - this.cam.x * sc + (Math.random() - 0.5) * sh * sc, ch / 2 - this.cam.y * sc + (Math.random() - 0.5) * sh * sc);
    this.draw(c, t, now, dt);
    c.setTransform(1, 0, 0, 1, 0, 0);
    this.drawSay(c, now, cw, ch, sc);
    if (this.flash > 0) { c.fillStyle = `rgba(255,255,240,${this.flash * 0.55})`; c.fillRect(0, 0, cw, ch); }
    // viền tối ở góc tạo chiều sâu
    const vg = c.createRadialGradient(cw / 2, ch / 2, Math.min(cw, ch) * 0.35, cw / 2, ch / 2, Math.max(cw, ch) * 0.75); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.5)'); c.fillStyle = vg; c.fillRect(0, 0, cw, ch);
  }
  draw(c, t, now, dt) {
    this.drawWall(c, t, now);
    this.drawMonitor(c, t, now);
    this.drawFloor(c, t);
    this.drawSecret(c, t, now);
    const showMachine = !['lobby'].includes(this.phase);
    if (showMachine) drawMachine(c, this.zone, 800, 760, 0.95, t, { run: this.machine.run, lever: this.machine.lever, hue: this.machine.hue, reverse: now < this.machine.reverseUntil });
    else this.drawLogo(c, t);
    drawProfessor(c, 300, 850, 1.12, t, { face: this.prof.face, talk: now < this.prof.talkUntil, jump: this.prof.jump, foam: this.prof.foam, dance: this.prof.dance, point: this.phase === 'observe' ? 1 : 0, lean: this.phase === 'lab' ? 0.3 : 0 });
    drawRobot(c, 1310, 856, 1.05, t, { mood: this.bot.mood, dance: this.bot.dance, jump: this.bot.jump, wave: now < this.bot.wave });
    this.drawCrowd(c, t);
    this.drawSmoke(c, dt); this.drawParts(c, dt); this.drawBubble(c, now, t); this.drawZaps(c, now);
    this.drawBanner(c, now);
  }
  drawWall(c, t, now) {
    c.fillStyle = lin(c, 0, 0, 0, 600, [[0, '#0f172a'], [0.6, '#1e1b4b'], [1, '#312e81']]); c.fillRect(-200, -100, 2000, 720);
    // tấm kim loại có đinh tán
    for (let x = -200; x < 1800; x += 200) for (let y = -100; y < 560; y += 160) { c.strokeStyle = 'rgba(148,163,184,.12)'; c.lineWidth = 3; c.strokeRect(x + 6, y + 6, 188, 148); c.fillStyle = 'rgba(148,163,184,.25)'; [[14, 14], [186, 14], [14, 146], [186, 146]].forEach(([a, b]) => { c.beginPath(); c.arc(x + a, y + b, 3, 0, TAU); c.fill(); }); }
    // ống dẫn trên trần với chất lỏng chạy
    const pipe = (pts, col, w) => { c.strokeStyle = '#475569'; c.lineWidth = w + 8; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.stroke(); c.strokeStyle = col; c.lineWidth = w; c.setLineDash([22, 18]); c.lineDashOffset = -t * 60; c.stroke(); c.setLineDash([]); };
    pipe([[-100, 40], [420, 40], [420, 90]], '#22d3ee', 12); pipe([[1700, 30], [1180, 30], [1180, 90]], '#f472b6', 12); pipe([[150, 110], [150, 40]], '#4ade80', 10); pipe([[1460, 80], [1460, 30]], '#facc15', 10);
    // van có hơi nước
    [[420, 40], [1180, 30]].forEach(([x, y], i) => { c.fillStyle = '#ef4444'; c.beginPath(); c.arc(x, y, 14, 0, TAU); c.fill(); c.fillStyle = '#fca5a5'; c.fillRect(x - 3, y - 14, 6, 28); if ((t + i) % 3 < 0.8) { c.fillStyle = 'rgba(226,232,240,.35)'; for (let k = 0; k < 4; k++) { c.beginPath(); c.arc(x + 20 + k * 14, y - 6 - k * 8, 8 + k * 4, 0, TAU); c.fill(); } } });
    // bể lớn sủi bọt bên trái
    const tank = (x, y, w, h, col) => { c.fillStyle = '#334155'; rr(c, x - 10, y - 16, w + 20, 24, 8); c.fill(); rr(c, x - 10, y + h - 8, w + 20, 24, 8); c.fill(); c.fillStyle = 'rgba(148,163,184,.15)'; c.fillRect(x, y, w, h); c.fillStyle = rgba(col, 0.7); const lv = y + h * 0.25 + Math.sin(t * 1.5) * 4; c.fillRect(x, lv, w, y + h - lv);
      for (let i = 0; i < 12; i++) { const ph = (t * (0.3 + (i % 4) * 0.12) + i / 12) % 1; c.fillStyle = 'rgba(255,255,255,.55)'; c.beginPath(); c.arc(x + 10 + ((i * 41) % (w - 20)), y + h - ph * (y + h - lv), 3 + (i % 3) * 2, 0, TAU); c.fill(); }
      c.strokeStyle = 'rgba(226,232,240,.5)'; c.lineWidth = 3; c.strokeRect(x, y, w, h); c.fillStyle = 'rgba(255,255,255,.12)'; c.fillRect(x + 8, y + 8, 10, h - 16); };
    tank(40, 120, 130, 360, '#22c55e'); tank(1430, 140, 120, 330, '#a855f7');
    // thanh tiến độ cả lớp dạng ống nghiệm khổng lồ (bên phải bể tím)
    if (this.phase === 'lab') { const x = 1388, y = 140, h = 300; c.fillStyle = 'rgba(15,23,42,.8)'; rr(c, x - 26, y - 10, 52, h + 20, 26); c.fill(); c.fillStyle = rgba(ZONES[this.zone]?.color || '#4ade80', 0.9); const ph = h * this.progressShown; rr(c, x - 18, y + h - ph, 36, ph, 18); c.fill(); c.strokeStyle = '#e2e8f0'; c.lineWidth = 3; rr(c, x - 26, y - 10, 52, h + 20, 26); c.stroke(); text(c, `${Math.round(this.progressShown * 100)}%`, x, y - 34, 26, '#e2e8f0'); text(c, 'ĐÃ THỬ', x, y - 62, 16, '#94a3b8'); }
    // cuộn dây phóng sét
    const tx = 250, ty = 300; c.fillStyle = '#475569'; c.fillRect(tx - 30, ty + 120, 60, 40); for (let i = 0; i < 10; i++) { c.fillStyle = i % 2 ? '#b45309' : '#d97706'; c.fillRect(tx - 20, ty + 20 + i * 10, 40, 8); } ball(c, tx, ty, 30, '#94a3b8');
    if (Math.sin(t * 2.3) > 0.82 || this.machine.run > 0.4) { bolt(c, tx, ty, tx + 80 + Math.random() * 60, ty - 90 + Math.random() * 40, Math.floor(t * 20)); bolt(c, tx, ty, tx - 70, ty - 70 + Math.random() * 30, Math.floor(t * 20) + 3, '#c4b5fd', 3); }
    // tường bánh răng bên phải (quay ngược khi có tình huống)
    const dir = now < this.machine.reverseUntil ? -2.5 : 1; const sp = t * 0.5 * dir;
    gear(c, 1212, 260, 64, 14, sp, '#b45309'); gear(c, 1306, 196, 42, 10, -sp * 1.45, '#d97706'); gear(c, 1310, 306, 34, 9, -sp * 1.8, '#f59e0b'); gear(c, 1160, 166, 30, 8, -sp * 2, '#92400e');
    if (now < this.machine.reverseUntil) { c.strokeStyle = '#f472b6'; c.lineWidth = 8; c.beginPath(); c.arc(1212, 260, 92, -0.5 + t * -3, 1.4 + t * -3); c.stroke(); }
    // kệ bình thí nghiệm
    c.fillStyle = '#78350f'; c.fillRect(30, 520, 260, 10); [['#f472b6', 60], ['#38bdf8', 110], ['#facc15', 160], ['#4ade80', 215], ['#a78bfa', 260]].forEach(([col, x], i) => { c.fillStyle = 'rgba(224,242,254,.5)'; c.beginPath(); c.moveTo(x - 6, 470); c.lineTo(x + 6, 470); c.lineTo(x + 6, 488); c.lineTo(x + 18, 518); c.lineTo(x - 18, 518); c.lineTo(x - 6, 488); c.closePath(); c.fill(); c.fillStyle = col; c.beginPath(); c.moveTo(x - 12, 503); c.lineTo(x + 12, 503); c.lineTo(x + 18, 518); c.lineTo(x - 18, 518); c.closePath(); c.fill(); if ((t * 2 + i) % 2 < 1) { c.fillStyle = rgba(col, 0.6); c.beginPath(); c.arc(x + Math.sin(t * 3 + i) * 3, 460 - ((t * 20 + i * 7) % 20), 3, 0, TAU); c.fill(); } });
    // bảng điều khiển nhấp nháy
    c.fillStyle = '#1e293b'; rr(c, 1340, 480, 240, 90, 12); c.fill(); for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) { c.fillStyle = ['#ef4444', '#22c55e', '#facc15', '#38bdf8'][(i + j) % 4]; c.globalAlpha = (Math.sin(t * (2 + i * 0.7) + j * 2) + 1) / 2 * 0.8 + 0.2; c.beginPath(); c.arc(1362 + i * 27, 504 + j * 26, 7, 0, TAU); c.fill(); } c.globalAlpha = 1;
    // đèn sân khấu quét
    const beams = this.phase === 'results' ? 6 : 3;
    for (let i = 0; i < beams; i++) { const bx = 200 + i * (1200 / (beams - 1 || 1)); const ang = Math.sin(t * (0.6 + i * 0.13) + i) * 0.35; const col = ['#f472b6', '#38bdf8', '#facc15', '#4ade80', '#a78bfa', '#fb923c'][i % 6];
      c.save(); c.translate(bx, -20); c.rotate(ang); c.fillStyle = lin(c, 0, 0, 0, 760, [[0, rgba(col, 0.22 + this.lights * 0.2)], [1, rgba(col, 0)]]); c.beginPath(); c.moveTo(-14, 0); c.lineTo(14, 0); c.lineTo(160, 780); c.lineTo(-160, 780); c.closePath(); c.fill(); c.restore(); }
  }
  drawMonitor(c, t, now) {
    const x = 470, y = 70, w = 660, h = 400; const Z = ZONES[this.zone] || ZONES.code;
    c.fillStyle = '#334155'; rr(c, x - 26, y - 26, w + 52, h + 52, 30); c.fill(); c.fillStyle = '#1e293b'; rr(c, x - 14, y - 14, w + 28, h + 28, 22); c.fill();
    [[x - 12, y - 12], [x + w + 12, y - 12], [x - 12, y + h + 12], [x + w + 12, y + h + 12]].forEach(([a, b]) => { c.fillStyle = '#94a3b8'; c.beginPath(); c.arc(a, b, 7, 0, TAU); c.fill(); });
    // sáu đèn khu vực trên khung màn hình: khu đang thí nghiệm sáng lên
    const live = !['lobby', 'results', 'ended'].includes(this.phase);
    ZONE_KEYS.forEach((zk, i) => { const ZZ = ZONES[zk]; const on = live && zk === this.zone; const px = x + 8 + i * 110, pw = 100; c.fillStyle = on ? ZZ.color : rgba(ZZ.color, 0.22 + 0.08 * Math.sin(t * 2 + i)); rr(c, px, y - 40, pw, 26, 13); c.fill();
      if (on) { c.save(); c.shadowColor = ZZ.color; c.shadowBlur = 20 + 10 * Math.sin(t * 5); rr(c, px, y - 40, pw, 26, 13); c.fill(); c.restore(); }
      text(c, ZZ.short.toUpperCase(), px + pw / 2, y - 26, 14, on ? '#0f172a' : '#e2e8f0', 'center', 900, pw - 10); });
    c.fillStyle = '#020617'; rr(c, x, y, w, h, 14); c.fill();
    c.save(); rr(c, x, y, w, h, 14); c.clip();
    const box = { x: x + 18, y: y + 18, w: w - 36, h: h - 36 };
    if (this.screenFn && !['lobby', 'intro', 'summary', 'results', 'ended'].includes(this.phase)) { try { this.screenFn(c, box, t); } catch (e) { console.error(e); } }
    else {
      c.fillStyle = lin(c, x, y, x, y + h, [[0, '#1e1b4b'], [1, '#0f172a']]); c.fillRect(x, y, w, h);
      for (let i = 0; i < 6; i++) gear(c, x + 60 + i * 110, y + h - 30 + Math.sin(i) * 10, 40, 10, t * (i % 2 ? -0.4 : 0.4), rgba(ZONES[ZONE_KEYS[i]].color, 0.25), false);
      text(c, 'PHÒNG THÍ NGHIỆM', x + w / 2, y + 120, 64, '#f0abfc', 'center', 900, w - 40); text(c, 'ĐIÊN RỒ', x + w / 2, y + 196, 84, '#fde047', 'center', 900, w - 40);
      text(c, 'CHUYỆN GÌ SẼ XẢY RA?', x + w / 2, y + 270, 32, '#a5f3fc', 'center', 800, w - 40);
    }
    // vạch quét CRT
    c.fillStyle = 'rgba(255,255,255,.03)'; for (let i = 0; i < h; i += 4) c.fillRect(x, y + i, w, 1); c.fillStyle = 'rgba(255,255,255,.05)'; c.fillRect(x, y + ((t * 80) % h), w, 12);
    c.restore();
    // bảng tên khu vực
    if (!['lobby', 'results', 'ended'].includes(this.phase)) { c.fillStyle = Z.color; rr(c, x + w / 2 - 170, y + h + 18, 340, 44, 22); c.fill(); text(c, `${Z.machine.toUpperCase()}${this.round ? ` • VÒNG ${this.round}/${this.total}` : ''}`, x + w / 2, y + h + 41, 22, '#0f172a', 'center', 900, 320); }
  }
  drawFloor(c, t) {
    c.fillStyle = lin(c, 0, 560, 0, 900, [[0, '#334155'], [1, '#0f172a']]); c.fillRect(-200, 560, 2000, 440);
    c.strokeStyle = 'rgba(148,163,184,.18)'; c.lineWidth = 2; for (let i = -12; i <= 12; i++) { c.beginPath(); c.moveTo(800 + i * 70, 560); c.lineTo(800 + i * 190, 1000); c.stroke(); } for (let j = 0; j < 7; j++) { const y = 560 + Math.pow(j / 7, 1.6) * 440; c.beginPath(); c.moveTo(-200, y); c.lineTo(1800, y); c.stroke(); }
    // bục tròn trung tâm phát sáng theo màu khu vực
    const col = ZONES[this.zone]?.color || '#38bdf8'; c.fillStyle = 'rgba(15,23,42,.8)'; c.beginPath(); c.ellipse(800, 770, 300, 70, 0, 0, TAU); c.fill();
    c.strokeStyle = rgba(col, 0.6 + 0.3 * Math.sin(t * 3)); c.lineWidth = 6; c.beginPath(); c.ellipse(800, 770, 300, 70, 0, 0, TAU); c.stroke();
    for (let i = 0; i < 24; i++) { const a = i / 24 * TAU + t * 0.5; c.fillStyle = i % 2 ? col : '#fff'; c.globalAlpha = 0.7; c.beginPath(); c.arc(800 + Math.cos(a) * 300, 770 + Math.sin(a) * 70, 4, 0, TAU); c.fill(); } c.globalAlpha = 1;
  }
  drawLogo(c, t) {
    // phòng chờ: nồi phản ứng lớn ở giữa sủi bọt nhiều màu
    const x = 800, y = 760; c.fillStyle = '#475569'; c.beginPath(); c.ellipse(x, y, 190, 40, 0, 0, TAU); c.fill();
    c.fillStyle = lin(c, x - 170, 0, x + 170, 0, [[0, '#334155'], [0.5, '#64748b'], [1, '#334155']]); c.beginPath(); c.moveTo(x - 170, y - 150); c.quadraticCurveTo(x - 200, y + 10, x, y + 20); c.quadraticCurveTo(x + 200, y + 10, x + 170, y - 150); c.closePath(); c.fill();
    c.fillStyle = '#a855f7'; c.beginPath(); c.ellipse(x, y - 150, 170, 34, 0, 0, TAU); c.fill();
    for (let i = 0; i < 16; i++) { const ph = (t * 0.6 + i / 16) % 1; const col = ['#f472b6', '#22d3ee', '#facc15', '#4ade80'][i % 4]; c.fillStyle = rgba(col, 0.8 * (1 - ph)); c.beginPath(); c.arc(x + Math.sin(i * 2.1 + t) * 120 * (1 - ph * 0.5), y - 160 - ph * 260, 10 + ph * 26, 0, TAU); c.fill(); }
  }
  drawSecret(c, t, now) {
    const k = this.secret.at ? (now - this.secret.at) / 1000 : 99; if (k > 6.5) return;
    const up = k < 1.2 ? ease(k / 1.2) : k < 5.2 ? 1 : 1 - ease((k - 5.2) / 1.3); const x = 1080, y = 690;
    c.fillStyle = '#020617'; c.beginPath(); c.ellipse(x, y, 110 * Math.min(1, k * 3), 26 * Math.min(1, k * 3), 0, 0, TAU); c.fill();
    c.save(); c.beginPath(); c.rect(x - 200, y - 400, 400, 400); c.clip(); c.translate(x, y + 240 * (1 - up));
    c.fillStyle = '#7c3aed'; rr(c, -60, -200, 120, 200, 20); c.fill(); c.fillStyle = '#c4b5fd'; rr(c, -44, -180, 88, 60, 10); c.fill(); text(c, '???', 0, -150, 34, '#4c1d95');
    c.save(); c.translate(0, -214); c.rotate(t * 14); c.fillStyle = '#f472b6'; c.fillRect(-70, -6, 140, 12); c.restore(); c.fillStyle = '#facc15'; c.beginPath(); c.arc(0, -214, 12, 0, TAU); c.fill();
    for (let i = 0; i < 3; i++) { c.fillStyle = (Math.floor(t * 8) + i) % 3 === 0 ? '#22c55e' : '#334155'; c.beginPath(); c.arc(-30 + i * 30, -90, 10, 0, TAU); c.fill(); }
    c.restore();
  }
  drawCrowd(c, t) {
    if (!['lobby', 'intro', 'results', 'ended'].includes(this.phase) || !this.roster.length) return;
    const list = this.roster; const n = list.length; const per = Math.min(n, 20); const rows = Math.ceil(n / per);
    list.forEach((p, i) => { const row = Math.floor(i / per); const k = i % per; const cnt = row === rows - 1 ? n - per * (rows - 1) : per; const x = 800 + (k - (cnt - 1) / 2) * 74; const y = 906 - row * 46 + Math.sin(t * 3 + i) * (this.phase === 'results' ? 8 : 2);
      const img = avatarImage(p.avatar, p.color != null ? ['#ff5fa2', '#3fa9f5', '#ffc83d', '#7ee06a', '#a855f7', '#ff7a3d', '#22d3c5', '#ff4b5c'][p.color] : null, p.items || []); if (img.complete && img.naturalWidth) c.drawImage(img, x - 34, y - 70, 68, 70); });
  }
  drawSmoke(c, dt) {
    this.smoke = this.smoke.filter(p => p.life > 0);
    for (const p of this.smoke) { p.x += p.vx * dt * 60; p.y += p.vy * dt * 60; p.r += dt * 14; p.life -= dt * 0.45; c.fillStyle = rgba(p.col, Math.max(0, p.life) * 0.35); c.beginPath(); c.arc(p.x, p.y, p.r, 0, TAU); c.fill(); }
  }
  drawParts(c, dt) {
    this.parts = this.parts.filter(p => p.life > 0 && p.y < 1100);
    for (const p of this.parts) {
      p.x += p.vx * dt * 60; p.y += p.vy * dt * 60; if (p.conf) { p.rot += dt * 5; p.vx += Math.sin(p.rot) * 0.05; } else p.vy += 0.25 * dt * 60; p.life -= dt * (p.conf ? 0.3 : 1.1);
      c.save(); c.translate(p.x, p.y); c.globalAlpha = clamp(p.life, 0, 1); c.fillStyle = p.col;
      if (p.conf) { c.rotate(p.rot); c.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); } else if (p.star) { c.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2; const r = i % 2 ? p.r * 0.45 : p.r * 1.4; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.fill(); } else { c.beginPath(); c.arc(0, 0, p.r, 0, TAU); c.fill(); }
      c.restore();
    }
  }
  drawBubble(c, now, t) {
    if (!this.bigBubble) return; const k = (now - this.bigBubble.at) / 4000; if (k > 1.08) { this.bigBubble = null; return; }
    if (k > 1) { if (!this.bigBubble.popped) { this.bigBubble.popped = true; this.burst(800 + 300, 330, '#a5f3fc', 40); } return; }
    const r = 40 + ease(k * 1.6) * 190; const x = lerp(800, 1100, k) + Math.sin(t * 2) * 30; const y = lerp(620, 330, ease(k));
    const g = c.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r); g.addColorStop(0, 'rgba(255,255,255,.35)'); g.addColorStop(0.7, 'rgba(165,243,252,.12)'); g.addColorStop(0.92, 'rgba(244,114,182,.35)'); g.addColorStop(1, 'rgba(250,204,21,.5)');
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = 3; c.stroke(); c.fillStyle = 'rgba(255,255,255,.7)'; c.beginPath(); c.ellipse(x - r * 0.4, y - r * 0.45, r * 0.18, r * 0.09, -0.6, 0, TAU); c.fill();
  }
  drawZaps(c, now) { this.zaps = this.zaps.filter(z => now - z.at < 500); for (const z of this.zaps) if (now >= z.at) bolt(c, z.x0, z.y0, z.x1, z.y1, z.seed + Math.floor(now / 60), '#a5f3fc', 6); }
  // bong bóng lời thoại của giáo sư: vẽ theo màn hình, bám theo đầu giáo sư nhưng luôn nằm trong phần nhìn thấy (không bị khung bên phải che)
  drawSay(c, now, cw, ch, sc) {
    if (!this.say_ || now > this.say_.until) return; const s = this.say_.text;
    const u = Math.max(0.55, Math.min(1.6, Math.min(cw / 1600, ch / 900) * 1.25)); const fs = 26 * u, lh = 34 * u, pad = 22 * u;
    c.font = `800 ${fs}px "Baloo 2", system-ui, sans-serif`; const maxW = Math.min(420 * u, cw * (1 - this.panel) - 60);
    const words = s.split(' '); const lines = []; let cur = '';
    for (const w of words) { const tt = cur ? cur + ' ' + w : w; if (c.measureText(tt).width > maxW && cur) { lines.push(cur); cur = w; } else cur = tt; } if (cur) lines.push(cur);
    const show = lines.slice(0, this.mode === 'phone' ? 2 : 4); const bw = Math.max(...show.map(l => c.measureText(l).width)) + pad * 2; const bh = show.length * lh + pad * 1.2;
    // vị trí đầu giáo sư trên màn hình
    const hx = cw / 2 + (330 - this.cam.x) * sc, hy = ch / 2 + (560 - this.cam.y) * sc;
    const right = cw * (1 - this.panel) - 16; const top = this.mode === 'phone' ? 6 : Math.max(84, ch * 0.1);
    const x = Math.max(16, Math.min(right - bw, hx + 30 * u)); const y = Math.max(top, Math.min(ch - bh - (this.mode === 'phone' ? 6 : 90), hy - bh - 40 * u));
    c.save(); c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = 18; c.fillStyle = 'rgba(255,255,255,.97)'; rr(c, x, y, bw, bh, 22 * u); c.fill(); c.restore();
    // đuôi bong bóng hướng về giáo sư (nếu giáo sư đang ở trong khung hình)
    const tx = Math.max(x + 24 * u, Math.min(x + bw - 40 * u, hx)); if (hx > -40 && hy < ch + 40) { c.fillStyle = 'rgba(255,255,255,.97)'; c.beginPath(); c.moveTo(tx, y + bh - 2); c.lineTo(Math.max(8, Math.min(cw - 8, hx)) - 4, Math.min(ch - 10, y + bh + 34 * u)); c.lineTo(tx + 34 * u, y + bh - 2); c.fill(); }
    c.fillStyle = '#7c3aed'; c.font = `900 ${14 * u}px "Baloo 2", system-ui, sans-serif`; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillText('GIÁO SƯ SIÊU QUẬY', x + pad, y + pad * 0.75);
    show.forEach((l, i) => text(c, l, x + pad, y + pad * 0.6 + lh * 0.55 + i * lh + 8 * u, fs, '#1e1b4b', 'left', 800));
  }
  drawBanner(c, now) {
    const b = this.banner; if (!b || now > b.until) return; const k = (now - b.at) / 400; const out = (b.until - now) / 300; const s = Math.min(1, ease(k)) * Math.min(1, out);
    c.save(); c.translate(800, 150); c.scale(s, s); c.rotate(-0.03); c.fillStyle = 'rgba(15,23,42,.92)'; rr(c, -560, -50, 1120, 100, 50); c.fill(); c.strokeStyle = b.color; c.lineWidth = 6; c.stroke(); text(c, b.text, 0, 4, 44, b.color, 'center', 900, 1060); c.restore();
  }
}
