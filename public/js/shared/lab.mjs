// Luật chung của PHÒNG THÍ NGHIỆM ĐIÊN RỒ – dùng cho cả máy chủ và trình duyệt.
// Mỗi thí nghiệm = một mẫu mô phỏng + thông số + quy tắc do giáo viên đặt. Kết quả LUÔN được tính từ thông số thực tế
// (không dùng hoạt hình ngẫu nhiên thay kết quả). Học sinh dự đoán trước, kích hoạt cỗ máy, rồi so sánh với kết quả thật.
import { run, calc, toJs, parse, pyStr, PyError } from './pyrun.mjs';

// ---------------- Thời gian (mặc định 6 phút) ----------------
export const DEFAULTS = {
  joinSec: 60, introSec: 15, rounds: 4, perRound: 1, observeSec: 8, labSec: 40, revealSec: 17,
  summarySec: 15, resultsSec: 10, maxTries: 3, minutes: 6,
};
export const MAX_ROUNDS = 10;
export const roundSec = (observe = DEFAULTS.observeSec, lab = DEFAULTS.labSec, reveal = DEFAULTS.revealSec) => observe + lab + reveal;
export const estimateSec = (rounds = DEFAULTS.rounds, observe, lab, reveal) => DEFAULTS.joinSec + DEFAULTS.introSec + rounds * roundSec(observe, lab, reveal) + DEFAULTS.summarySec + DEFAULTS.resultsSec;
export function suggestRounds(minutes = 6, observe, lab, reveal) {
  const play = minutes * 60 - DEFAULTS.joinSec - DEFAULTS.introSec - DEFAULTS.summarySec - DEFAULTS.resultsSec;
  return clamp(Math.round(play / roundSec(observe, lab, reveal)), 1, MAX_ROUNDS);
}
export const PHASES = {
  lobby: 'Phòng chờ', intro: 'Giới thiệu phòng thí nghiệm', observe: 'Quan sát', lab: 'Dự đoán & thử nghiệm', reveal: 'Bùng nổ kết quả',
  summary: 'Tổng kết kiến thức', results: 'Trao danh hiệu', ended: 'Đã kết thúc',
};

// ---------------- Sáu khu vực thí nghiệm ----------------
export const ZONES = {
  code: { name: 'Phòng lập trình', short: 'Lập trình', color: '#38bdf8', machine: 'Cỗ máy số học', desc: 'Dự đoán kết quả của chương trình trước khi chạy.' },
  math: { name: 'Phòng toán học', short: 'Toán học', color: '#facc15', machine: 'Máy bánh răng công thức', desc: 'Thử nghiệm công thức và quy luật.' },
  logic: { name: 'Phòng logic', short: 'Logic', color: '#a78bfa', machine: 'Bảng mạch logic', desc: 'Bật tắt công tắc, đoán đèn sáng hay tắt.' },
  science: { name: 'Phòng khoa học', short: 'Khoa học', color: '#4ade80', machine: 'Bể thí nghiệm', desc: 'Quan sát hiện tượng được mô phỏng.' },
  sort: { name: 'Phòng sắp xếp', short: 'Sắp xếp', color: '#fb923c', machine: 'Băng chuyền thuật toán', desc: 'Vận hành thuật toán sắp xếp và tìm kiếm.' },
  general: { name: 'Phòng kiến thức tổng hợp', short: 'Tổng hợp', color: '#f472b6', machine: 'Cỗ máy tri thức', desc: 'Giải quyết tình huống thực tế.' },
};
export const ZONE_KEYS = Object.keys(ZONES);

const LIQUIDS = { 'Nước': 1, 'Dầu ăn': 0.8, 'Nước muối': 1.2, 'Rượu': 0.79, 'Mật ong': 1.4, 'Thủy ngân': 13.6 };
const COLORS = ['Đỏ', 'Vàng', 'Lam', 'Trắng'];
const MIXES = ['Đỏ', 'Vàng', 'Lam', 'Trắng', 'Cam', 'Tím', 'Lục', 'Hồng', 'Vàng nhạt', 'Lam nhạt'];
export const PAINT = { 'Đỏ': '#e53935', 'Vàng': '#fdd835', 'Lam': '#1e63d6', 'Trắng': '#fafafa', 'Cam': '#fb8c00', 'Tím': '#8e24aa', 'Lục': '#43a047', 'Hồng': '#f48fb1', 'Vàng nhạt': '#fff59d', 'Lam nhạt': '#90caf9' };
const WATER = ['Rắn (nước đá)', 'Đang nóng chảy (rắn + lỏng)', 'Lỏng (nước)', 'Đang sôi (lỏng + hơi)', 'Khí (hơi nước)'];
const LEVER = ['Nghiêng về bên trái', 'Cân bằng', 'Nghiêng về bên phải'];
const FLOAT = ['Nổi', 'Lơ lửng', 'Chìm'];
const LAMP = ['Đèn SÁNG', 'Đèn TẮT'];

// ---------------- Mẫu mô phỏng ----------------
// answer: number | text | choice | list.  params: thông số mặc định (giáo viên đổi được phạm vi, giá trị, khóa cố định)
export const TEMPLATES = {
  code: { zone: 'code', name: 'Chạy chương trình Python', answer: 'text', desc: 'Giáo viên viết chương trình; dùng {x} để chèn thông số. Học sinh dự đoán nội dung được in ra.',
    params: [{ name: 'x', label: 'Giá trị đầu vào x', kind: 'int', min: 1, max: 10, step: 1, value: 5 }] },
  formula: { zone: 'math', name: 'Công thức / quy luật', answer: 'number', desc: 'Biểu thức tính theo thông số, ví dụ a * b hoặc 2 * n + 1.',
    params: [{ name: 'a', label: 'Chiều dài a', kind: 'int', min: 1, max: 12, step: 1, value: 6 }, { name: 'b', label: 'Chiều rộng b', kind: 'int', min: 1, max: 12, step: 1, value: 4 }] },
  circuit: { zone: 'logic', name: 'Mạch cổng logic', answer: 'choice', options: LAMP, desc: 'Biểu thức logic với công tắc A, B, C…: AND, OR, NOT, XOR.',
    params: [{ name: 'A', label: 'Công tắc A', kind: 'bool', value: true }, { name: 'B', label: 'Công tắc B', kind: 'bool', value: false }, { name: 'C', label: 'Công tắc C', kind: 'bool', value: false }] },
  float: { zone: 'science', name: 'Vật nổi hay chìm', answer: 'choice', options: FLOAT, desc: 'So sánh khối lượng riêng của vật với chất lỏng.',
    params: [{ name: 'd', label: 'Khối lượng riêng của vật (g/cm³)', kind: 'num', min: 0.1, max: 3, step: 0.1, value: 0.6 }, { name: 'chat', label: 'Chất lỏng', kind: 'choice', options: Object.keys(LIQUIDS), value: 'Nước' }] },
  water: { zone: 'science', name: 'Trạng thái của nước', answer: 'choice', options: WATER, desc: 'Nhiệt độ quyết định nước ở thể rắn, lỏng hay khí (ở áp suất thường).',
    params: [{ name: 't', label: 'Nhiệt độ (°C)', kind: 'int', min: -30, max: 130, step: 5, value: 25 }] },
  lever: { zone: 'science', name: 'Đòn bẩy cân bằng', answer: 'choice', options: LEVER, desc: 'So sánh mômen: khối lượng × khoảng cách tới điểm tựa ở hai bên.',
    params: [{ name: 'm1', label: 'Vật trái (kg)', kind: 'int', min: 1, max: 10, step: 1, value: 4 }, { name: 'd1', label: 'Khoảng cách trái (m)', kind: 'int', min: 1, max: 5, step: 1, value: 2 },
      { name: 'm2', label: 'Vật phải (kg)', kind: 'int', min: 1, max: 10, step: 1, value: 2 }, { name: 'd2', label: 'Khoảng cách phải (m)', kind: 'int', min: 1, max: 5, step: 1, value: 4 }] },
  mix: { zone: 'science', name: 'Pha màu', answer: 'choice', options: MIXES, desc: 'Trộn hai màu sơn (màu gốc Đỏ – Vàng – Lam) để ra màu mới.',
    params: [{ name: 'mau1', label: 'Màu thứ nhất', kind: 'choice', options: COLORS, value: 'Đỏ' }, { name: 'mau2', label: 'Màu thứ hai', kind: 'choice', options: COLORS, value: 'Vàng' }] },
  fall: { zone: 'science', name: 'Rơi tự do', answer: 'number', unit: 'giây', decimals: 1, desc: 'Thời gian rơi t = √(2h / g), bỏ qua sức cản không khí (g = 10 m/s²).',
    params: [{ name: 'h', label: 'Độ cao thả rơi h (m)', kind: 'int', min: 5, max: 80, step: 5, value: 20 }] },
  ohm: { zone: 'science', name: 'Định luật Ôm', answer: 'number', unit: 'A', decimals: 2, desc: 'Cường độ dòng điện I = U / R.',
    params: [{ name: 'U', label: 'Hiệu điện thế U (V)', kind: 'int', min: 1, max: 24, step: 1, value: 12 }, { name: 'R', label: 'Điện trở R (Ω)', kind: 'int', min: 1, max: 20, step: 1, value: 4 }] },
  bubble: { zone: 'sort', name: 'Sắp xếp nổi bọt', answer: 'list', desc: 'Dãy số sau k lượt sắp xếp nổi bọt (tăng dần).',
    params: [{ name: 'day', label: 'Dãy số', kind: 'list', len: 5, min: 1, max: 20, value: [9, 4, 7, 1, 5] }, { name: 'k', label: 'Số lượt k', kind: 'int', min: 1, max: 4, step: 1, value: 1 }] },
  selection: { zone: 'sort', name: 'Sắp xếp chọn', answer: 'list', desc: 'Dãy số sau k bước sắp xếp chọn (đưa số nhỏ nhất lên đầu).',
    params: [{ name: 'day', label: 'Dãy số', kind: 'list', len: 5, min: 1, max: 20, value: [9, 4, 7, 1, 5] }, { name: 'k', label: 'Số bước k', kind: 'int', min: 1, max: 4, step: 1, value: 1 }] },
  bsearch: { zone: 'sort', name: 'Tìm kiếm nhị phân', answer: 'number', unit: 'lần so sánh', decimals: 0, desc: 'Số lần so sánh để tìm x trong dãy đã sắp xếp.',
    params: [{ name: 'day', label: 'Dãy đã sắp xếp', kind: 'list', len: 7, min: 1, max: 40, value: [3, 8, 12, 17, 21, 28, 35], sorted: true }, { name: 'x', label: 'Số cần tìm x', kind: 'pick', from: 'day', value: 21 }] },
  linear: { zone: 'sort', name: 'Tìm kiếm tuần tự', answer: 'number', unit: 'lần so sánh', decimals: 0, desc: 'Số lần so sánh khi duyệt lần lượt từ đầu dãy để tìm x.',
    params: [{ name: 'day', label: 'Dãy số', kind: 'list', len: 6, min: 1, max: 30, value: [12, 5, 20, 8, 15, 3] }, { name: 'x', label: 'Số cần tìm x', kind: 'pick', from: 'day', value: 8 }] },
  rules: { zone: 'science', name: 'Quy tắc của giáo viên', answer: 'choice', desc: 'Danh sách “nếu … thì …” do giáo viên đặt; kết quả là quy tắc đầu tiên đúng.',
    params: [{ name: 't', label: 'Nhiệt độ (°C)', kind: 'int', min: 0, max: 50, step: 5, value: 30 }] },
};
export const TEMPLATE_KEYS = Object.keys(TEMPLATES);
export const ANSWER_KINDS = { number: 'Số', text: 'Nội dung in ra', choice: 'Chọn hiện tượng', list: 'Sắp xếp dãy' };

// ---------------- Tình huống bất ngờ (chỉ giải trí, không đổi kết quả) ----------------
export const EVENTS = {
  bubble: { name: 'Bong bóng khổng lồ', line: 'Ôi! Cỗ máy thổi ra một quả bóng khổng lồ!' },
  foam: { name: 'Giáo sư phủ bọt', line: 'Á à! Bọt màu phủ kín giáo sư rồi!' },
  dance: { name: 'Robot nhảy múa', line: 'Robot trợ lý không nhịn được, nhảy một điệu luôn!' },
  gears: { name: 'Bánh răng quay ngược', line: 'Ơ kìa, bánh răng quay ngược chiều!' },
  color: { name: 'Cỗ máy đổi màu', line: 'Cỗ máy đổi màu như cầu vồng!' },
  secret: { name: 'Thiết bị bí mật', line: 'Một thiết bị bí mật trồi lên từ dưới sàn!' },
};
export const EVENT_KEYS = Object.keys(EVENTS);
export const TITLES = {
  genius: { name: 'Nhà khoa học thiên tài', desc: 'Tổng điểm thí nghiệm cao nhất' },
  predictor: { name: 'Bậc thầy dự đoán', desc: 'Dự đoán đúng ngay lần đầu nhiều nhất' },
  experimenter: { name: 'Chuyên gia thực nghiệm', desc: 'Chạy thử và khám phá nhiều thí nghiệm nhất' },
  persistent: { name: 'Nhà nghiên cứu kiên trì', desc: 'Thử lại và tìm ra kết quả đúng nhiều nhất' },
};
export function classTitle(rate) {
  if (rate >= 0.85) return 'Viện nghiên cứu thiên tài';
  if (rate >= 0.65) return 'Phòng thí nghiệm xuất sắc';
  if (rate >= 0.4) return 'Nhóm khám phá đầy triển vọng';
  return 'Những nhà khoa học tập sự hăng say';
}
export const MC_LINES = {
  intro: 'Chào mừng các nhà khoa học nhí đến với Phòng thí nghiệm Điên rồ! Quan sát, dự đoán, rồi kích hoạt cỗ máy để kiểm chứng nhé!',
  observe: ['Hãy quan sát thật kỹ cỗ máy này!', 'Thí nghiệm mới đã sẵn sàng. Mắt tinh nào!', 'Chuyện gì sẽ xảy ra đây nhỉ?'],
  lab: ['Dự đoán đi rồi kéo cần gạt!', 'Chỉnh thông số, dự đoán, kích hoạt!', 'Khoa học là dám dự đoán!'],
  good: ['Tuyệt! Dự đoán trúng phóc!', 'Đúng như giả thuyết!', 'Thiên tài là đây!'],
  bad: ['Ồ, kết quả khác dự đoán! Thử lại nhé!', 'Sai cũng là một phát hiện!', 'Quan sát lại và thử thông số mới nào!'],
};
export const AVATARS = {
  nova: { name: 'Nova', role: 'Nhà thiên văn', color: '#6366f1' }, volt: { name: 'Volt', role: 'Kỹ sư điện', color: '#f59e0b' },
  mam: { name: 'Mầm', role: 'Nhà sinh học', color: '#22c55e' }, banh: { name: 'Bánh Răng', role: 'Kỹ sư cơ khí', color: '#64748b' },
  byte: { name: 'Byte', role: 'Lập trình viên', color: '#06b6d4' }, binh: { name: 'Bình', role: 'Nhà hóa học', color: '#ec4899' },
  tu: { name: 'Từ', role: 'Nhà vật lý', color: '#ef4444' }, sao: { name: 'Sao', role: 'Nhà phát minh', color: '#a855f7' },
};
export const AVATAR_KEYS = Object.keys(AVATARS);
export const ITEMS = {
  goggles: { name: 'Kính bảo hộ' }, tube: { name: 'Ống nghiệm' }, gear: { name: 'Bánh răng vàng' },
  bolt: { name: 'Tia chớp' }, magnet: { name: 'Nam châm' }, medal: { name: 'Huy chương phát minh' },
};
export const ITEM_ORDER = ['goggles', 'tube', 'gear', 'bolt', 'magnet', 'medal'];
export const TRY_FACTOR = [1, 0.6, 0.3];
export const speedBonus = (points, leftRatio) => Math.round(points * 0.2 * clamp(leftRatio, 0, 1));

// ---------------- Thông số ----------------
const r10 = (v, step) => { const d = String(step).split('.')[1]?.length || 0; return +Number(v).toFixed(d); };
export function paramDefs(d) {
  const tp = TEMPLATES[d.tpl]; if (!tp) return [];
  const src = Array.isArray(d.params) && d.params.length ? d.params : tp.params;
  return src.slice(0, 6).map((p0) => {
    const base = tp.params.find(x => x.name === p0.name) || {};
    const p = { ...base, ...p0 };
    p.name = String(p.name || '').replace(/[^a-zA-Z_0-9]/g, '').slice(0, 16) || 'x';
    p.label = String(p.label || p.name).slice(0, 60);
    p.kind = ['int', 'num', 'bool', 'choice', 'list', 'pick'].includes(p.kind) ? p.kind : 'int';
    if (p.kind === 'int' || p.kind === 'num') {
      p.step = Math.abs(+p.step) || (p.kind === 'int' ? 1 : 0.1); if (p.kind === 'int') p.step = Math.max(1, Math.round(p.step));
      p.min = Number.isFinite(+p.min) ? +p.min : 0; p.max = Number.isFinite(+p.max) ? +p.max : 10; if (p.max < p.min) [p.min, p.max] = [p.max, p.min];
      p.value = snap(p, p.value ?? p.min);
    } else if (p.kind === 'bool') p.value = !!p.value;
    else if (p.kind === 'choice') { p.options = (p.options || []).map(String).filter(Boolean).slice(0, 10); if (!p.options.length) p.options = ['A', 'B']; if (!p.options.includes(p.value)) p.value = p.options[0]; }
    else if (p.kind === 'list') {
      p.len = clamp(Math.round(+p.len || (Array.isArray(p.value) ? p.value.length : 5)), 2, 9); p.min = Number.isFinite(+p.min) ? Math.round(+p.min) : 1; p.max = Number.isFinite(+p.max) ? Math.round(+p.max) : 20;
      if (p.max < p.min) [p.min, p.max] = [p.max, p.min];
      let v = Array.isArray(p.value) ? p.value.map(x => clamp(Math.round(+x || 0), p.min, p.max)).slice(0, 9) : [];
      if (v.length < 2) v = Array.from({ length: p.len }, (_, i) => p.min + i); p.len = v.length; if (p.sorted) v.sort((a, b) => a - b); p.value = v;
    } else if (p.kind === 'pick') { p.from = p.from || 'day'; p.value = Math.round(+p.value || 0); }
    p.fixed = !!p.fixed;
    return p;
  });
}
function snap(p, v) { v = +v; if (!Number.isFinite(v)) v = p.min; v = clamp(v, p.min, p.max); v = p.min + Math.round((v - p.min) / p.step) * p.step; return r10(clamp(v, p.min, p.max), p.step); }
// Kiểm tra thông số học sinh gửi lên; giá trị sai được đưa về phạm vi cho phép. Thông số khóa luôn lấy giá trị giáo viên.
export function cleanParams(d, input = {}) {
  const defs = paramDefs(d); const out = {};
  for (const p of defs) {
    let v = p.fixed ? p.value : input[p.name];
    if (v === undefined || v === null) v = p.value;
    if (p.kind === 'int' || p.kind === 'num') v = snap(p, v);
    else if (p.kind === 'bool') v = v === true || v === 'true' || v === 1;
    else if (p.kind === 'choice') v = p.options.includes(String(v)) ? String(v) : p.value;
    else if (p.kind === 'list') { const a = Array.isArray(v) ? v.slice(0, p.len).map(x => clamp(Math.round(+x || 0), p.min, p.max)) : p.value.slice(); v = a.length === p.len ? a : p.value.slice(); if (p.sorted) v.sort((a, b) => a - b); }
    out[p.name] = v;
  }
  for (const p of defs) if (p.kind === 'pick') { const arr = out[p.from]; const v = Math.round(+out[p.name]); out[p.name] = Array.isArray(arr) && arr.includes(v) ? v : (p.fixed && Number.isFinite(v) ? v : (Array.isArray(arr) ? arr[Math.min(arr.length - 1, 3)] : v)); }
  return out;
}
// Thông số ban đầu của từng học sinh: nếu “mỗi bạn một thông số”, chọn ngẫu nhiên (theo hạt giống) trong phạm vi
export function initialParams(d, seed = 1, vary = true) {
  const defs = paramDefs(d); const r = rng(seed); const raw = {};
  for (const p of defs) {
    if (p.fixed || !vary) { raw[p.name] = p.value; continue; }
    if (p.kind === 'int' || p.kind === 'num') { const n = Math.round((p.max - p.min) / p.step); raw[p.name] = r10(p.min + Math.floor(r() * (n + 1)) * p.step, p.step); }
    else if (p.kind === 'bool') raw[p.name] = r() < 0.5;
    else if (p.kind === 'choice') raw[p.name] = p.options[Math.floor(r() * p.options.length)];
    else if (p.kind === 'list') { const set = new Set(); let guard = 0; while (set.size < p.len && guard++ < 200) set.add(p.min + Math.floor(r() * (p.max - p.min + 1))); const a = [...set]; while (a.length < p.len) a.push(p.min + a.length); raw[p.name] = p.sorted ? a.sort((x, y) => x - y) : a; }
  }
  const out = cleanParams(d, raw);
  for (const p of defs) if (p.kind === 'pick' && !p.fixed && vary) { const arr = out[p.from]; if (Array.isArray(arr)) out[p.name] = arr[Math.floor(r() * arr.length)]; }
  return out;
}
export const adjustable = (d) => paramDefs(d).some(p => !p.fixed);
export const paramsKey = (params) => JSON.stringify(params);
export function paramText(d, params) {
  return paramDefs(d).map(p => { const v = params[p.name]; return `${p.name} = ${Array.isArray(v) ? '[' + v.join(', ') + ']' : typeof v === 'boolean' ? (v ? 'BẬT' : 'TẮT') : fmtNum(v)}`; }).join('; ');
}

// ---------------- Mô phỏng: tính kết quả thật từ thông số ----------------
export function pyLiteral(v) { if (typeof v === 'boolean') return v ? 'True' : 'False'; if (Array.isArray(v)) return '[' + v.map(pyLiteral).join(', ') + ']'; if (typeof v === 'number') return String(v); return JSON.stringify(String(v)); }
export const fillCode = (code, params) => String(code || '').replace(/\{([a-zA-Z_]\w*)\}/g, (m, n) => n in params ? pyLiteral(params[n]) : m);
export function fmtNum(v, dec) { if (typeof v !== 'number' || !Number.isFinite(v)) return String(v); const s = dec === undefined ? String(+v.toFixed(6)) : String(+v.toFixed(dec)); return s.replace('.', ','); }
const roundTo = (v, dec) => +(+v).toFixed(dec);

export function simulate(d, params) {
  const tp = TEMPLATES[d.tpl]; if (!tp) return { kind: 'text', value: '', display: '', error: 'Mẫu mô phỏng không tồn tại' };
  const P = cleanParams(d, params || {});
  const dec = Number.isFinite(+d.decimals) && d.decimals !== '' && d.decimals !== null ? clamp(Math.round(+d.decimals), 0, 4) : (tp.decimals ?? 2);
  const unit = d.unit !== undefined && d.unit !== null && d.unit !== '' ? String(d.unit) : (tp.unit || '');
  const num = (v, extra = {}) => ({ kind: 'number', value: roundTo(v, dec), display: fmtNum(roundTo(v, dec), dec) + (unit ? ' ' + unit : ''), unit, dec, params: P, ...extra });
  const choice = (opts, i, extra = {}) => ({ kind: 'choice', options: opts, value: i, display: opts[i], params: P, ...extra });
  try {
    switch (d.tpl) {
      case 'code': {
        const src = fillCode(d.code, P); const r = run(src, { trace: true });
        const out = r.output.replace(/\n$/, '');
        if (r.error) return { kind: 'text', value: (out ? out + '\n' : '') + 'LỖI', display: (out ? out + '\n' : '') + 'Lỗi: ' + r.error.plain, error: r.error.message, errLine: r.error.line, trace: r.trace, src, params: P };
        return { kind: 'text', value: out, display: out || '(không in ra gì)', trace: r.trace, src, params: P, vars: r.vars };
      }
      case 'formula': {
        const r = calc(d.expr || '0', P); const v = toJs(r.value);
        if (typeof v === 'boolean') return choice(['Đúng (True)', 'Sai (False)'], v ? 0 : 1);
        if (typeof v !== 'number' || !Number.isFinite(v)) throw new PyError('Công thức phải cho ra một số');
        return num(v);
      }
      case 'circuit': { const r = calc(normLogic(d.expr || 'A'), P); const on = !!toJs(r.value); return choice(LAMP, on ? 0 : 1, { lamp: on }); }
      case 'float': { const L = LIQUIDS[P.chat] ?? 1; const dv = +P.d; const i = Math.abs(dv - L) < 1e-9 ? 1 : dv < L ? 0 : 2; return choice(FLOAT, i, { liquid: L, ratio: dv / L }); }
      case 'water': { const t = +P.t; const i = t < 0 ? 0 : t === 0 ? 1 : t < 100 ? 2 : t === 100 ? 3 : 4; return choice(WATER, i); }
      case 'lever': { const a = P.m1 * P.d1, b = P.m2 * P.d2; return choice(LEVER, a > b ? 0 : a === b ? 1 : 2, { left: a, right: b }); }
      case 'mix': { const name = mixColor(P.mau1, P.mau2); return choice(MIXES, MIXES.indexOf(name), { hex: PAINT[name] }); }
      case 'fall': { const g = +d.g || 10; return num(Math.sqrt(2 * P.h / g), { g }); }
      case 'ohm': { if (!P.R) throw new PyError('Điện trở phải khác 0'); return num(P.U / P.R); }
      case 'bubble': case 'selection': { const steps = sortSteps(d.tpl, P.day, P.k); const v = steps[steps.length - 1].a; return { kind: 'list', value: v, display: '[' + v.join(', ') + ']', steps, items: P.day.slice().sort((x, y) => x - y), params: P }; }
      case 'bsearch': case 'linear': { const s = searchSteps(d.tpl, P.day, P.x); return { ...num(s.count), display: s.count + ' ' + (unit || 'lần so sánh') + (s.found ? '' : ' (không tìm thấy)'), steps: s.steps, found: s.found }; }
      case 'rules': {
        const rules = (d.rules || []).filter(x => x && x.when && x.then);
        const opts = [...new Set([...rules.map(x => String(x.then)), ...(d.otherwise ? [String(d.otherwise)] : [])])];
        for (let i = 0; i < rules.length; i++) { const r = calc(normLogic(rules[i].when), P); if (toJs(r.value)) return choice(opts, opts.indexOf(String(rules[i].then)), { rule: i }); }
        if (d.otherwise) return choice(opts, opts.indexOf(String(d.otherwise)), { rule: -1 });
        throw new PyError('Không có quy tắc nào phù hợp – hãy thêm “trường hợp còn lại”');
      }
    }
  } catch (e) {
    if (e instanceof PyError) return { kind: tp.answer, value: null, display: 'Lỗi quy tắc: ' + e.plain, error: e.message, params: P };
    throw e;
  }
  return { kind: 'text', value: '', display: '' };
}
export const normLogic = (s) => String(s).replace(/\bAND\b/g, 'and').replace(/\bOR\b/g, 'or').replace(/\bNOT\b/g, 'not').replace(/\bXOR\b/gi, '^').replace(/&&/g, ' and ').replace(/\|\|/g, ' or ').replace(/!(?!=)/g, ' not ').replace(/(?<![=!<>])=(?!=)/g, '==');
export function circuitAst(expr) { try { return parse(normLogic(expr), { expr: true }); } catch { return null; } }
export function mixColor(a, b) {
  if (a === b) return a;
  const s = [a, b].sort().join('+');
  const T = { 'Vàng+Đỏ': 'Cam', 'Lam+Đỏ': 'Tím', 'Lam+Vàng': 'Lục', 'Trắng+Đỏ': 'Hồng', 'Trắng+Vàng': 'Vàng nhạt', 'Lam+Trắng': 'Lam nhạt' };
  return T[s] || a;
}
export function sortSteps(kind, arr, k) {
  const a = arr.slice(); const steps = [{ a: a.slice(), hi: [] }]; const n = a.length; const K = clamp(k, 0, n - 1);
  if (kind === 'bubble') {
    for (let pass = 0; pass < K; pass++) { for (let j = 0; j < n - 1 - pass; j++) { const sw = a[j] > a[j + 1]; if (sw) [a[j], a[j + 1]] = [a[j + 1], a[j]]; steps.push({ a: a.slice(), hi: [j, j + 1], swap: sw, pass: pass + 1 }); } steps.push({ a: a.slice(), hi: [], done: n - 1 - pass, pass: pass + 1 }); }
  } else {
    for (let i = 0; i < K; i++) { let m = i; for (let j = i + 1; j < n; j++) if (a[j] < a[m]) m = j; steps.push({ a: a.slice(), hi: [i, m], pick: m, pass: i + 1 }); if (m !== i) [a[i], a[m]] = [a[m], a[i]]; steps.push({ a: a.slice(), hi: [i], swap: m !== i, done: i, pass: i + 1 }); }
  }
  return steps;
}
export function searchSteps(kind, arr, x) {
  const steps = []; let count = 0; let found = false;
  if (kind === 'linear') { for (let i = 0; i < arr.length; i++) { count++; steps.push({ i, v: arr[i], hit: arr[i] === x }); if (arr[i] === x) { found = true; break; } } }
  else { let lo = 0, hi = arr.length - 1; while (lo <= hi) { const mid = (lo + hi) >> 1; count++; const v = arr[mid]; steps.push({ lo, hi, i: mid, v, hit: v === x, dir: v < x ? 'phải' : v > x ? 'trái' : '' }); if (v === x) { found = true; break; } if (v < x) lo = mid + 1; else hi = mid - 1; } }
  return { count, found, steps };
}

// ---------------- So sánh dự đoán với kết quả ----------------
export function parseNum(s) {
  if (typeof s === 'number') return s;
  let t = String(s ?? '').trim().replace(/\s+/g, '').replace(/[a-zA-ZÀ-ỹ²³°Ωµ%]+$/u, '');
  if (/^-?\d{1,3}(\.\d{3})+,\d+$/.test(t) || /^-?\d{1,3}(\.\d{3}){2,}$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else t = t.replace(',', '.');
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t)) return NaN;
  return Number(t);
}
const fold = (s) => String(s ?? '').normalize('NFC').toLowerCase().trim();
const textTokens = (s) => fold(s).replace(/[\[\]\(\),;'"]/g, ' ').split(/\s+/).filter(Boolean);
export function checkPrediction(sim, pred, d = {}) {
  if (!sim || sim.value === null || sim.value === undefined) return false;
  if (sim.kind === 'number') {
    const n = parseNum(pred); if (!Number.isFinite(n)) return false;
    const tol = Number.isFinite(+d.tol) && +d.tol > 0 ? +d.tol : (sim.dec > 0 ? 0.5 * Math.pow(10, -sim.dec) : 0) + 1e-9;
    return Math.abs(n - sim.value) <= tol;
  }
  if (sim.kind === 'choice') { const i = typeof pred === 'number' ? pred : sim.options.findIndex(o => fold(o) === fold(pred)); return i === sim.value; }
  if (sim.kind === 'list') { const a = Array.isArray(pred) ? pred.map(Number) : textTokens(pred).map(Number); return a.length === sim.value.length && a.every((v, i) => v === sim.value[i]); }
  // nội dung in ra: so từng từ, số so theo giá trị (7 và 7.0 khác nhau trong Python nên giữ nguyên chữ)
  const A = textTokens(pred), B = textTokens(sim.value);
  if (B.length === 1 && B[0] === 'lỗi') return A.some(x => x === 'lỗi' || x === 'loi' || x === 'error');
  return A.length === B.length && A.every((x, i) => x === B[i] || (/^-?\d+$/.test(x) && /^-?\d+$/.test(B[i]) && +x === +B[i]));
}
export function predText(sim, pred) {
  if (!sim) return String(pred ?? '');
  if (sim.kind === 'choice') return typeof pred === 'number' ? (sim.options[pred] ?? '') : String(pred ?? '');
  if (sim.kind === 'list') return Array.isArray(pred) ? '[' + pred.join(', ') + ']' : String(pred ?? '');
  return String(pred ?? '');
}
// Lời giải thích có thể dùng {tên thông số} và {ketqua}
export const fillText = (s, params = {}, sim = null) => String(s || '').replace(/\{([a-zA-Z_]\w*)\}/g, (m, n) => n === 'ketqua' ? (sim ? sim.display : m) : n in params ? (Array.isArray(params[n]) ? '[' + params[n].join(', ') + ']' : typeof params[n] === 'boolean' ? (params[n] ? 'BẬT' : 'TẮT') : typeof params[n] === 'number' ? fmtNum(params[n]) : params[n]) : m);

// Kiểm tra một thí nghiệm của giáo viên: chạy thử với giá trị mặc định, ở hai đầu phạm vi và ngẫu nhiên
export function validateLab(d) {
  const errs = []; const tp = TEMPLATES[d.tpl];
  if (!tp) return ['Chưa chọn mẫu mô phỏng'];
  if (d.tpl === 'code' && !String(d.code || '').trim()) errs.push('Chưa có chương trình');
  if ((d.tpl === 'formula' || d.tpl === 'circuit') && !String(d.expr || '').trim()) errs.push('Chưa có biểu thức');
  if (d.tpl === 'rules' && !(d.rules || []).some(x => x && x.when && x.then)) errs.push('Chưa có quy tắc “nếu … thì …”');
  if (errs.length) return errs;
  const defs = paramDefs(d); const tries = [cleanParams(d, {})];
  const lo = {}, hi = {}; defs.forEach(p => { if (p.kind === 'int' || p.kind === 'num') { lo[p.name] = p.min; hi[p.name] = p.max; } });
  tries.push(cleanParams(d, lo), cleanParams(d, hi)); for (let i = 1; i <= 4; i++) tries.push(initialParams(d, i * 7919, true));
  const seen = new Set();
  for (const P of tries) {
    const s = simulate(d, P);
    if (s.error && !(d.tpl === 'code' && s.value === 'LỖI' && d.allowError)) { errs.push(`Với ${paramText(d, P)}: ${s.error}`); break; }
    seen.add(JSON.stringify(s.value));
  }
  if (!errs.length && seen.size === 1 && adjustable(d) && d.tpl !== 'code') errs.push('Lưu ý: mọi thông số đều cho cùng một kết quả – hãy kiểm tra lại quy tắc hoặc phạm vi thông số');
  return errs;
}

// ---------------- Tiện ích ----------------
export function hashSeed(...xs) { let h = 2166136261; for (const x of xs) { const s = String(x); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= 0x9e37; } return h >>> 0; }
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function shuffled(arr, r) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
export function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
export const speakable = (s) => String(s || '').replace(/\$[^$]*\$/g, ' công thức ').replace(/```[\s\S]*?```/g, ' đoạn mã ').replace(/[*_`#>\[\]{}]/g, '').replace(/\s+/g, ' ').trim();
export { pyStr };

// ---------------- Lọc ngôn từ (tên, dự đoán) ----------------
export function foldVN(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
const BAD_EXACT = ['lồn', 'cặc', 'buồi', 'địt', 'đụ', 'đéo', 'đếch', 'đĩ', 'óc chó', 'mặt lồn', 'con chó', 'thằng chó', 'đồ chó', 'ngu như', 'mẹ mày', 'bố mày', 'chết mẹ', 'vãi lồn', 'cứt'];
const BAD_FOLD = ['dm', 'dmm', 'dcm', 'dkm', 'dmcs', 'vl', 'vcl', 'vkl', 'clgt', 'cmm', 'cmn', 'dit', 'loz', 'lozz', 'fuck', 'fck', 'shit', 'bitch', 'dume', 'duma', 'dmay', 'ditme', 'occho', 'oc cho'];
export function hasBadWords(s) {
  const low = ' ' + String(s || '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ') + ' ';
  if (BAD_EXACT.some(w => low.includes(' ' + w + ' '))) return true;
  const f = ' ' + foldVN(s) + ' ';
  return BAD_FOLD.some(w => f.includes(' ' + w + ' '));
}
