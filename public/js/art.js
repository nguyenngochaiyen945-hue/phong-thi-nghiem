// Nhân vật nhà khoa học nhí của học sinh (SVG nguyên bản) và dụng cụ thí nghiệm nhận được khi dự đoán đúng.
import { AVATARS } from './shared/lab.mjs';

const shade = (hex, f) => {
  const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  if (f >= 0) { r += (255 - r) * f; g += (255 - g) * f; b += (255 - b) * f; } else { r *= 1 + f; g *= 1 + f; b *= 1 + f; }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
};
export const COLORS = ['#ff5fa2', '#3fa9f5', '#ffc83d', '#7ee06a', '#a855f7', '#ff7a3d', '#22d3c5', '#ff4b5c'];
// màu da, tóc, kiểu tóc, phụ kiện riêng của từng nhà khoa học
const LOOK = {
  nova: { skin: '#f6c9a0', hair: '#2b2350', style: 'bun' },
  volt: { skin: '#e9b48a', hair: '#ffcf33', style: 'spiky' },
  mam: { skin: '#d79a6c', hair: '#3b2414', style: 'braids' },
  banh: { skin: '#f2c29b', hair: '#7a4a24', style: 'cap' },
  byte: { skin: '#c98b5e', hair: '#141822', style: 'short' },
  binh: { skin: '#f7d1b0', hair: '#c2185b', style: 'pigtails' },
  tu: { skin: '#e8b994', hair: '#e9eef5', style: 'wild' },
  sao: { skin: '#b9784c', hair: '#5b2a86', style: 'curly' },
};
// dụng cụ vẽ chồng lên nhân vật (khung 100×104)
const ITEM_SVG = {
  goggles: `<g><rect x="24" y="34" width="52" height="5" rx="2.5" fill="#334155"/><circle cx="38" cy="37" r="9" fill="#a5f3fc" fill-opacity=".55" stroke="#0f766e" stroke-width="3"/><circle cx="62" cy="37" r="9" fill="#a5f3fc" fill-opacity=".55" stroke="#0f766e" stroke-width="3"/><path d="M33 33 l4 -3" stroke="#fff" stroke-width="2" stroke-linecap="round"/></g>`,
  tube: `<g transform="rotate(18 84 76)"><rect x="79" y="58" width="11" height="32" rx="5.5" fill="#e0f2fe" fill-opacity=".85" stroke="#0369a1" stroke-width="2"/><rect x="80" y="74" width="9" height="15" rx="4.5" fill="#22c55e"/><circle cx="84" cy="70" r="2" fill="#86efac"/><rect x="77" y="56" width="15" height="4" rx="2" fill="#0369a1"/></g>`,
  gear: `<g transform="translate(16 80)"><circle r="11" fill="#facc15" stroke="#a16207" stroke-width="2"/>${Array.from({ length: 8 }, (_, i) => `<rect x="-3" y="-15" width="6" height="6" rx="1" fill="#facc15" stroke="#a16207" stroke-width="1.5" transform="rotate(${i * 45})"/>`).join('')}<circle r="4" fill="#a16207"/></g>`,
  bolt: `<path d="M78 6 L66 26 L75 26 L69 42 L86 18 L77 18 L83 6 Z" fill="#fde047" stroke="#ca8a04" stroke-width="2" stroke-linejoin="round"/>`,
  magnet: `<g transform="rotate(-25 18 26)"><path d="M8 14 v14 a10 10 0 0 0 20 0 v-14 h-7 v14 a3 3 0 0 1 -6 0 v-14 z" fill="#ef4444" stroke="#7f1d1d" stroke-width="2"/><rect x="8" y="12" width="7" height="6" fill="#e5e7eb" stroke="#7f1d1d" stroke-width="1.5"/><rect x="21" y="12" width="7" height="6" fill="#e5e7eb" stroke="#7f1d1d" stroke-width="1.5"/></g>`,
  medal: `<g><path d="M42 82 L38 96 L50 92 L62 96 L58 82" fill="#3b82f6" stroke="#1e3a8a" stroke-width="1.5"/><circle cx="50" cy="84" r="9" fill="#fbbf24" stroke="#b45309" stroke-width="2"/><path d="M50 79 l1.6 3.3 3.6.5 -2.6 2.5 .6 3.6 -3.2 -1.7 -3.2 1.7 .6 -3.6 -2.6 -2.5 3.6 -.5z" fill="#fff7"/></g>`,
};
const ITEM_DRAW = ['gear', 'tube', 'magnet', 'medal', 'goggles', 'bolt'];

function hairBack(k, H) {
  switch (k) {
    case 'braids': return `<path d="M22 58 Q14 80 22 96" stroke="${H}" stroke-width="9" fill="none" stroke-linecap="round"/><path d="M78 58 Q86 80 78 96" stroke="${H}" stroke-width="9" fill="none" stroke-linecap="round"/><circle cx="22" cy="96" r="4" fill="#22c55e"/><circle cx="78" cy="96" r="4" fill="#22c55e"/>`;
    case 'pigtails': return `<circle cx="17" cy="46" r="11" fill="${H}"/><circle cx="83" cy="46" r="11" fill="${H}"/><circle cx="24" cy="40" r="3.5" fill="#fde047"/><circle cx="76" cy="40" r="3.5" fill="#fde047"/>`;
    case 'bun': return `<circle cx="50" cy="16" r="11" fill="${H}"/><path d="M44 12 l12 6" stroke="#fde047" stroke-width="2.5" stroke-linecap="round"/>`;
    case 'curly': return `${[18, 28, 40, 52, 64, 76, 84].map((x, i) => `<circle cx="${x}" cy="${36 - (i % 2) * 6 - (i > 1 && i < 5 ? 8 : 0)}" r="11" fill="${H}"/>`).join('')}<circle cx="16" cy="52" r="9" fill="${H}"/><circle cx="84" cy="52" r="9" fill="${H}"/>`;
    default: return '';
  }
}
function hairFront(k, H) {
  switch (k) {
    case 'spiky': return `<path d="M22 50 L20 28 L32 36 L34 16 L44 30 L50 10 L56 30 L66 16 L68 36 L80 28 L78 50 Q50 34 22 50Z" fill="${H}" stroke="${shade(H, -0.3)}" stroke-width="1.5" stroke-linejoin="round"/>`;
    case 'wild': return `<path d="M20 52 Q10 40 18 30 Q14 18 28 18 Q32 6 46 12 Q56 2 64 12 Q80 8 80 22 Q92 28 84 40 Q92 48 80 52 Q60 36 50 40 Q36 34 20 52Z" fill="${H}" stroke="#94a3b8" stroke-width="1.5"/>`;
    case 'cap': return `<path d="M20 44 Q22 20 50 18 Q78 20 80 44 Z" fill="#f97316"/><path d="M50 44 L92 46 Q88 52 50 50 Z" fill="#ea580c"/><g transform="translate(50 30)"><circle r="6" fill="#fde68a" stroke="#92400e" stroke-width="1.5"/><circle r="2" fill="#92400e"/></g><path d="M22 46 Q30 40 40 44" stroke="${H}" stroke-width="5" fill="none"/>`;
    case 'short': return `<path d="M20 50 Q18 22 50 20 Q82 22 80 50 Q74 36 60 34 Q44 40 30 34 Q22 40 20 50Z" fill="${H}"/>`;
    case 'curly': return `<path d="M24 46 Q34 30 50 34 Q66 30 76 46 Q66 38 50 40 Q34 38 24 46Z" fill="${H}"/>`;
    default: return `<path d="M20 52 Q18 22 50 22 Q82 22 80 52 Q72 34 56 36 Q50 30 44 36 Q28 34 20 52Z" fill="${H}"/>`;
  }
}
function accessory(k) {
  switch (k) {
    case 'nova': return `<path d="M72 20 l2 4.5 5 .6 -3.7 3.4 1 4.9 -4.3 -2.4 -4.3 2.4 1 -4.9 -3.7 -3.4 5 -.6z" fill="#fde047" stroke="#ca8a04" stroke-width="1"/>`;
    case 'volt': return `<path d="M30 20 l-5 9 h4 l-3 8 8 -11 h-4 l3 -6z" fill="#fff" stroke="#f59e0b" stroke-width="1"/>`;
    case 'mam': return `<path d="M50 22 Q50 12 50 8" stroke="#16a34a" stroke-width="3" fill="none"/><path d="M50 12 Q40 2 34 10 Q42 16 50 12Z" fill="#4ade80"/><path d="M50 10 Q60 0 66 8 Q58 14 50 10Z" fill="#22c55e"/>`;
    case 'byte': return `<path d="M16 54 Q16 18 50 18 Q84 18 84 54" stroke="#0e7490" stroke-width="5" fill="none"/><rect x="10" y="48" width="12" height="18" rx="5" fill="#06b6d4" stroke="#0e7490" stroke-width="2"/><rect x="78" y="48" width="12" height="18" rx="5" fill="#06b6d4" stroke="#0e7490" stroke-width="2"/>`;
    case 'tu': return `<circle cx="38" cy="57" r="9" fill="none" stroke="#1f2937" stroke-width="2.5"/><circle cx="62" cy="57" r="9" fill="none" stroke="#1f2937" stroke-width="2.5"/><path d="M47 57 h6" stroke="#1f2937" stroke-width="2.5"/>`;
    case 'sao': return `<rect x="26" y="32" width="48" height="5" rx="2.5" fill="#7c3aed"/><circle cx="39" cy="34" r="7.5" fill="#fde68a" stroke="#7c3aed" stroke-width="2.5"/><circle cx="61" cy="34" r="7.5" fill="#fde68a" stroke="#7c3aed" stroke-width="2.5"/>`;
    case 'binh': return `<g transform="translate(80 18) rotate(20)"><path d="M-4 -8 h8 v6 l6 12 a3 3 0 0 1 -3 4 h-14 a3 3 0 0 1 -3 -4 l6 -12z" fill="#fbcfe8" stroke="#be185d" stroke-width="1.5"/><path d="M-7 6 h14 l2 4 a3 3 0 0 1 -3 4 h-12 a3 3 0 0 1 -3 -4z" fill="#ec4899"/></g>`;
    default: return '';
  }
}
export function avatarSvg(key, size = 64, color, items = []) {
  const A = AVATARS[key] || AVATARS.nova; const Lk = LOOK[key] || LOOK.nova; const ring = color || '#ffffff';
  const S = Lk.skin, H = Lk.hair, C = A.color;
  const id = 'g' + key + (color || '').replace('#', '');
  const eyes = `<ellipse cx="39" cy="58" rx="4.6" ry="5.4" fill="#1f1530"/><ellipse cx="61" cy="58" rx="4.6" ry="5.4" fill="#1f1530"/><circle cx="40.6" cy="56" r="1.8" fill="#fff"/><circle cx="62.6" cy="56" r="1.8" fill="#fff"/>`;
  const brows = `<path d="M33 48 Q39 45 44 48" stroke="${shade(H === '#e9eef5' ? '#64748b' : H, -0.1)}" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="M56 48 Q61 45 67 48" stroke="${shade(H === '#e9eef5' ? '#64748b' : H, -0.1)}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`;
  const mouth = `<path d="M43 69 Q50 76 57 69 Q50 72 43 69Z" fill="#7f1d1d" stroke="#7f1d1d" stroke-width="2" stroke-linejoin="round"/>`;
  const cheeks = `<ellipse cx="30" cy="66" rx="5.5" ry="3.5" fill="#fb7185" opacity=".45"/><ellipse cx="70" cy="66" rx="5.5" ry="3.5" fill="#fb7185" opacity=".45"/>`;
  // áo blouse trắng + cổ áo màu riêng
  const coat = `<path d="M18 104 Q20 84 38 80 L50 90 L62 80 Q80 84 82 104 Z" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.5"/><path d="M38 80 L50 90 L44 100 Z" fill="${C}"/><path d="M62 80 L50 90 L56 100 Z" fill="${C}"/><rect x="64" y="92" width="10" height="7" rx="1.5" fill="none" stroke="#94a3b8" stroke-width="1.3"/><path d="M67 92 v-4" stroke="${C}" stroke-width="2"/>`;
  const acc = ITEM_DRAW.filter(k => (items || []).includes(k)).map(k => ITEM_SVG[k]).join('');
  return `<svg class="av-svg" width="${size}" height="${size}" viewBox="0 0 100 104" aria-hidden="true"><defs><radialGradient id="${id}" cx=".4" cy=".35" r=".75"><stop offset="0" stop-color="${shade(S, 0.25)}"/><stop offset=".7" stop-color="${S}"/><stop offset="1" stop-color="${shade(S, -0.18)}"/></radialGradient></defs>`
    + `<circle cx="50" cy="54" r="48" fill="${ring}" opacity=".22"/>`
    + coat + hairBack(Lk.style, H)
    + `<ellipse cx="21" cy="60" rx="5" ry="7" fill="${S}"/><ellipse cx="79" cy="60" rx="5" ry="7" fill="${S}"/>`
    + `<ellipse cx="50" cy="56" rx="29" ry="28" fill="url(#${id})"/>`
    + hairFront(Lk.style, H) + brows + eyes + cheeks + mouth + accessory(key) + acc + `</svg>`;
}
export function itemSvg(key, size = 36) {
  const body = ITEM_SVG[key] || ''; const box = { goggles: '20 34 60 26', tube: '70 50 26 44', gear: '0 64 32 32', bolt: '62 4 28 40', magnet: '2 2 34 40', medal: '34 72 32 26' }[key] || '0 0 100 104';
  return `<svg width="${size}" height="${size}" viewBox="${box}" aria-hidden="true">${body}</svg>`;
}
const avImgCache = new Map();
export function avatarImage(key, color, items = []) {
  const k = key + '|' + (color || '') + '|' + items.join(','); if (avImgCache.has(k)) return avImgCache.get(k);
  const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(avatarSvg(key, 128, color, items).replace('class="av-svg" ', 'xmlns="http://www.w3.org/2000/svg" '));
  avImgCache.set(k, img); return img;
}
// khung canvas tự co giãn theo phần tử chứa
export function makeCanvas(el) {
  const cv = document.createElement('canvas'); cv.className = 'fx-canvas'; el.appendChild(cv);
  const ctx = cv.getContext('2d'); const st = { w: 0, h: 0, dpr: 1 };
  const fit = () => { const r = el.getBoundingClientRect(); st.dpr = Math.min(2, window.devicePixelRatio || 1); st.w = Math.max(1, r.width); st.h = Math.max(1, r.height); cv.width = Math.round(st.w * st.dpr); cv.height = Math.round(st.h * st.dpr); cv.style.width = st.w + 'px'; cv.style.height = st.h + 'px'; ctx.setTransform(st.dpr, 0, 0, st.dpr, 0, 0); };
  new ResizeObserver(fit).observe(el); fit();
  return { cv, ctx, st };
}
