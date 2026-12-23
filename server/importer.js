// Nhập thí nghiệm dự đoán và câu hỏi hàng loạt từ Excel / CSV / văn bản dán từ Word, và tạo tệp Excel mẫu.
'use strict';
const XLSX = require('xlsx');
const { normalizeQuestion } = require('./questions');
const L = require('../public/js/shared/lab.mjs');

const TYPE_ALIASES = {
  lab: ['thí nghiệm', 'thi nghiem', 'dự đoán', 'du doan', 'mô phỏng', 'lab'],
  single: ['một đáp án', 'mot dap an', 'single', 'trắc nghiệm', 'trac nghiem', 'tn1', '1 đáp án'],
  multiple: ['nhiều đáp án', 'nhieu dap an', 'multiple', 'tn nhiều', 'nhiều lựa chọn'],
  truefalse: ['đúng/sai', 'đúng sai', 'dung/sai', 'dung sai', 'truefalse', 'đ/s'],
  tfgroup: ['tình huống đ/s', 'tình huống', 'tinh huong', 'tfgroup', 'nhiều nhận định', 'đúng sai nhiều ý'],
  short: ['trả lời ngắn', 'tra loi ngan', 'short', 'ngắn'],
  fill: ['điền khuyết', 'dien khuyet', 'fill', 'điền từ'],
  match: ['nối cặp', 'noi cap', 'match', 'ghép nối', 'nối'],
  dragdrop: ['kéo thả', 'keo tha', 'dragdrop', 'phân loại'],
  order: ['sắp xếp thứ tự', 'sap xep thu tu', 'order', 'thứ tự', 'sắp xếp'],
  hotspot: ['vị trí trên hình', 'vi tri tren hinh', 'hotspot', 'chọn vị trí'],
  media: ['âm thanh/video', 'am thanh/video', 'media', 'âm thanh', 'video'],
};
function parseType(s) {
  const t = String(s || '').trim().toLowerCase();
  if (!t) return 'single';
  for (const [k, arr] of Object.entries(TYPE_ALIASES)) if (k === t || arr.includes(t)) return k;
  for (const [k, arr] of Object.entries(TYPE_ALIASES)) if (arr.some(a => t.includes(a))) return k;
  return null;
}
function parseLevel(s) {
  const t = String(s || '').trim().toLowerCase();
  if (/^3|vận dụng|van dung|vd/.test(t)) return 3;
  if (/^2|thông hiểu|thong hieu|th/.test(t)) return 2;
  return 1;
}
const letterIdx = (s) => {
  const t = String(s).trim().toUpperCase();
  if (/^[A-H]$/.test(t)) return t.charCodeAt(0) - 65;
  const n = parseInt(t, 10); return Number.isFinite(n) ? n - 1 : -1;
};
const isTrue = (s) => /^(đ|d|đúng|dung|true|t|1|x|yes|có)$/i.test(String(s).trim());
function guessMedia(url) {
  url = String(url || '').trim();
  if (!url) return null;
  const type = /\.(mp3|wav|ogg|m4a|aac)(\?|$)/i.test(url) ? 'audio' : /\.(mp4|webm|mov|m4v)(\?|$)/i.test(url) ? 'video' : 'image';
  return { type, url };
}

// Chuyển 1 bản ghi (dạng bảng) thành câu hỏi
function rowToQuestion(r) {
  let type = parseType(r.type);
  if (!type) throw new Error(`Không nhận ra dạng câu hỏi "${r.type}"`);
  if (type === 'lab') throw new Error('Thí nghiệm dự đoán cần điền ở trang “Thí nghiệm” (có cột Mẫu mô phỏng)');
  const options = (r.options || []).map(o => String(o ?? '').trim()).filter(Boolean);
  const correct = String(r.correct ?? '').trim();
  const data = { text: String(r.text || '').trim(), explanation: String(r.explanation || '').trim(), media: guessMedia(r.media), zone: r.zone || 'general', resultMedia: guessMedia(r.resultMedia), hint: String(r.hint || '').trim() };
  switch (type) {
    case 'single': case 'media': data.options = options; data.correct = letterIdx(correct); break;
    case 'multiple': data.options = options; data.correct = correct.split(/[,;\s]+/).filter(Boolean).map(letterIdx); break;
    case 'truefalse': data.correct = isTrue(correct); break;
    case 'tfgroup': {
      const vals = correct.split(/[,;\s]+/).filter(Boolean);
      data.statements = options.map((t, i) => ({ text: t.replace(/^[a-h][).]\s*/i, ''), correct: isTrue(vals[i] || 'S') }));
      break;
    }
    case 'short': data.accepted = correct.split('|').map(s => s.trim()).filter(Boolean); break;
    case 'fill': break;
    case 'match': data.pairs = options.map(o => { const [l, ...rest] = o.split(/\s*(?:=>|->|=|\|)\s*/); return { left: l, right: rest.join(' ') }; }); break;
    case 'dragdrop': {
      const cats = [];
      data.items = options.map(o => {
        const [t, c] = o.split(/\s*(?:=>|->|\|)\s*/);
        const cat = (c || '').trim(); let ci = cats.indexOf(cat); if (ci < 0) { cats.push(cat); ci = cats.length - 1; }
        return { text: t, cat: ci };
      });
      data.categories = cats;
      break;
    }
    case 'order': data.items = options; break;
    case 'hotspot': data.regions = correct.split(';').map(p => { const [x, y, rr] = p.split(',').map(Number); return { x, y, r: rr || 8 }; }).filter(p => Number.isFinite(p.x)); data.aspect = 0.75; break;
  }
  return normalizeQuestion({ type, level: parseLevel(r.level), points: r.points || 100, time_limit: r.time || 30, data });
}

// ---------------- Thí nghiệm dự đoán ----------------
const ZONE_ALIASES = { code: ['lập trình', 'lap trinh', 'code', 'python', 'tin học'], math: ['toán', 'toan', 'toán học', 'math'], logic: ['logic', 'lô-gic', 'cổng logic', 'công tắc'],
  science: ['khoa học', 'khoa hoc', 'science', 'vật lý', 'hóa học', 'sinh học', 'khtn'], sort: ['sắp xếp', 'sap xep', 'thuật toán', 'tìm kiếm', 'sort'], general: ['tổng hợp', 'tong hop', 'kiến thức tổng hợp', 'thực tế', 'general'] };
function parseZone(s) { const t = String(s || '').trim().toLowerCase(); if (!t) return ''; if (L.ZONES[t]) return t; for (const [k, a] of Object.entries(ZONE_ALIASES)) if (a.some(x => t === x || t.includes(x))) return k; return ''; }
const TPL_ALIASES = { code: ['chương trình', 'python', 'lập trình', 'code', 'mã'], formula: ['công thức', 'cong thuc', 'quy luật', 'formula', 'biểu thức'], circuit: ['mạch', 'cổng logic', 'logic', 'circuit'],
  float: ['nổi chìm', 'nổi hay chìm', 'float'], water: ['trạng thái', 'nước', 'water'], lever: ['đòn bẩy', 'lever', 'bập bênh'], mix: ['pha màu', 'màu', 'mix'], fall: ['rơi tự do', 'rơi', 'fall'],
  ohm: ['định luật ôm', 'ôm', 'ohm', 'dòng điện'], bubble: ['nổi bọt', 'bubble'], selection: ['sắp xếp chọn', 'selection', 'chọn'], bsearch: ['nhị phân', 'binary', 'bsearch'], linear: ['tuần tự', 'linear'],
  rules: ['quy tắc', 'nếu thì', 'rules', 'tự đặt'] };
function parseTpl(s) {
  const t = String(s || '').trim().toLowerCase(); if (!t) return '';
  if (L.TEMPLATES[t]) return t;
  for (const [k, v] of Object.entries(L.TEMPLATES)) if (v.name.toLowerCase() === t) return k;
  // khớp dài nhất trước (ví dụ “sắp xếp chọn” trước “chọn”)
  const all = Object.entries(TPL_ALIASES).flatMap(([k, a]) => a.map(x => [k, x])).sort((a, b) => b[1].length - a[1].length);
  const hit = all.find(([, x]) => t.includes(x)); return hit ? hit[0] : '';
}
// Thông số, mỗi thông số cách nhau dấu ; hoặc xuống dòng:
//   x [Giá trị ban đầu]: 1..20 = 5        (số nguyên; thêm “bước 0.1” cho số thập phân)
//   A [Công tắc A]: bật                    (công tắc bật/tắt)
//   chat [Chất lỏng]: Nước | Dầu ăn = Nước (lựa chọn)
//   day [Dãy số]: [9, 4, 7, 1, 5]          (dãy số)
//   x: chọn từ day = 21                    (chọn một số trong dãy)
//   thêm “(khóa)” ở cuối nếu học sinh không được đổi thông số đó
function parseParams(s) {
  const out = []; const errs = [];
  String(s || '').split(/\s*[;\n]\s*(?![^[]*\])/).map(x => x.trim()).filter(Boolean).forEach(part => {
    const m = part.match(/^([a-zA-Z_]\w*)\s*(?:\[([^\]]*)\])?\s*[:=]\s*(.*)$/);
    if (!m) { errs.push(`Thông số “${part}” chưa đúng cú pháp (ví dụ: x [Nhãn]: 1..10 = 5)`); return; }
    let [, name, label, rest] = m; rest = rest.trim();
    const fixed = /\((khóa|khoá|khoa|cố định|co dinh|fixed)\)\s*$/i.test(rest); rest = rest.replace(/\((khóa|khoá|khoa|cố định|co dinh|fixed)\)\s*$/i, '').trim();
    const p = { name, label: (label || name).trim(), fixed };
    let mm;
    if ((mm = rest.match(/^(bật|tắt|bat|tat|true|false|đúng|sai|có|không|on|off)$/i))) { p.kind = 'bool'; p.value = /^(bật|bat|true|đúng|có|on)$/i.test(mm[1]); }
    else if ((mm = rest.match(/^\[([^\]]*)\](?:\s*(tăng dần|sắp xếp|sorted))?\s*(?:,?\s*(\d+)\s*\.\.\s*(\d+))?$/i))) { p.kind = 'list'; p.value = mm[1].split(/[,\s]+/).filter(Boolean).map(Number); if (mm[2]) p.sorted = true; if (mm[3]) { p.min = +mm[3]; p.max = +mm[4]; } else { p.min = Math.min(1, ...p.value); p.max = Math.max(20, ...p.value); } }
    else if ((mm = rest.match(/^chọn từ\s+([a-zA-Z_]\w*)\s*(?:=\s*(-?\d+))?$/i))) { p.kind = 'pick'; p.from = mm[1]; p.value = mm[2] !== undefined ? +mm[2] : 0; }
    else if ((mm = rest.match(/^(-?[\d.,]+)\s*\.\.\s*(-?[\d.,]+)(?:\s*bước\s*([\d.,]+))?(?:\s*=\s*(-?[\d.,]+))?$/i))) {
      const n = (x) => x === undefined ? undefined : +String(x).replace(',', '.');
      p.min = n(mm[1]); p.max = n(mm[2]); p.step = n(mm[3]); p.value = n(mm[4]) ?? p.min;
      p.kind = [p.min, p.max, p.step, p.value].some(v => v !== undefined && !Number.isInteger(v)) ? 'num' : 'int';
      if (!p.step) p.step = p.kind === 'int' ? 1 : 0.1;
    } else if (rest.includes('|')) { const [opts, val] = rest.split('='); p.kind = 'choice'; p.options = opts.split('|').map(x => x.trim()).filter(Boolean); p.value = (val || '').trim() || p.options[0]; }
    else if (/^-?[\d.,]+$/.test(rest)) { const v = +rest.replace(',', '.'); p.kind = Number.isInteger(v) ? 'int' : 'num'; p.value = v; p.min = Math.min(0, v); p.max = Math.max(10, v * 2); p.fixed = true; }
    else { errs.push(`Không hiểu thông số “${part}”`); return; }
    out.push(p);
  });
  return { params: out, errs };
}
// Quy tắc: mỗi dòng (hoặc cách nhau dấu ;) “điều kiện => kết quả”, ví dụ “t >= 30 => Tan chảy”
const parseRules = (s) => String(s || '').split(/\s*[;\n]\s*/).map(x => x.split(/\s*(?:=>|->|→)\s*/)).filter(x => x.length >= 2 && x[0] && x[1]).map(([when, ...t]) => ({ when: when.trim(), then: t.join(' ').trim() }));
function rowToLab(r) {
  const tpl = parseTpl(r.tpl);
  if (!tpl) throw new Error(`Không nhận ra mẫu mô phỏng “${r.tpl || ''}” (ví dụ: Chương trình Python, Công thức, Mạch logic, Nổi chìm, Trạng thái nước, Đòn bẩy, Pha màu, Rơi tự do, Định luật Ôm, Nổi bọt, Sắp xếp chọn, Nhị phân, Tuần tự, Quy tắc)`);
  const { params, errs } = parseParams(r.params);
  if (errs.length) throw new Error(errs[0]);
  const prog = String(r.program || '').replace(/^```[a-z]*\n?|\n?```$/g, '');
  const data = { tpl, zone: parseZone(r.zone) || L.TEMPLATES[tpl].zone, text: String(r.text || '').trim(), explanation: String(r.explanation || '').trim(), hint: String(r.hint || '').trim(),
    media: guessMedia(r.media), resultMedia: guessMedia(r.resultMedia), unit: String(r.unit || '').trim(), decimals: r.decimals === '' ? null : r.decimals, tol: r.tol || 0,
    params: params.length ? params : undefined, rules: parseRules(r.rules), otherwise: String(r.otherwise || '').trim() };
  if (tpl === 'code') data.code = prog; else if (tpl === 'formula' || tpl === 'circuit') data.expr = prog.trim();
  else if (tpl === 'rules' && !data.rules.length && prog) data.rules = parseRules(prog);
  return normalizeQuestion({ type: 'lab', level: parseLevel(r.level), points: r.points || 100, time_limit: 40, data });
}

function cell(row, ...names) {
  for (const n of names) {
    const key = Object.keys(row).find(k => k.trim().toLowerCase() === n.toLowerCase());
    if (key && row[key] !== '' && row[key] != null) return row[key];
  }
  return '';
}
function parseSheetRows(rows) {
  const out = []; const errors = [];
  rows.forEach((row, i) => {
    const tpl = cell(row, 'Mẫu mô phỏng', 'Mau mo phong', 'Mẫu', 'Template');
    const text = cell(row, 'Câu hỏi', 'Nội dung câu hỏi', 'Question', 'Noi dung');
    const common = { zone: cell(row, 'Khu vực', 'Khu vuc', 'Zone'), explanation: cell(row, 'Giải thích', 'Lời giải', 'Explanation'), level: cell(row, 'Mức độ', 'Level'), points: parseInt(cell(row, 'Điểm', 'Points'), 10) || 100,
      media: cell(row, 'Hình ảnh / video câu hỏi (URL)', 'Hình ảnh (URL)', 'Media URL', 'Media'), resultMedia: cell(row, 'Hình ảnh / video kết quả (URL)', 'Minh họa kết quả (URL)', 'Kết quả (URL)', 'Result media') };
    try {
      if (String(tpl).trim()) {
        out.push(rowToLab({ ...common, tpl, text, program: cell(row, 'Chương trình / Biểu thức', 'Chương trình', 'Biểu thức', 'Code', 'Expr'), params: cell(row, 'Thông số', 'Thong so', 'Params'),
          rules: cell(row, 'Quy tắc', 'Quy tac', 'Rules'), otherwise: cell(row, 'Trường hợp còn lại', 'Còn lại', 'Otherwise'), unit: cell(row, 'Đơn vị', 'Don vi', 'Unit'),
          decimals: cell(row, 'Số chữ số thập phân', 'Thập phân', 'Decimals'), tol: +String(cell(row, 'Sai số cho phép', 'Sai số', 'Tolerance')).replace(',', '.') || 0, hint: cell(row, 'Gợi ý', 'Goi y', 'Hint') }));
        return;
      }
      if (!String(text).trim()) return;
      const options = [];
      for (const C of 'ABCDEFGH') { const v = cell(row, `Phương án ${C}`, `Đáp án ${C}`, C, `Option ${C}`); if (v !== '') options.push(v); }
      out.push(rowToQuestion({ type: cell(row, 'Dạng câu hỏi', 'Dạng', 'Loại', 'Type'), level: common.level, text, options, correct: cell(row, 'Đáp án đúng', 'Đáp án', 'Correct'),
        explanation: common.explanation, points: common.points, media: common.media, zone: parseZone(common.zone), resultMedia: common.resultMedia, hint: cell(row, 'Gợi ý', 'Hint') }));
    } catch (e) { errors.push(`Dòng ${i + 2}: ${e.message}`); }
  });
  return { questions: out, errors };
}

function parseWorkbook(buffer, filename = '') {
  // CSV (không phải tệp nén ZIP/OLE của Excel) được đọc như văn bản UTF-8 để giữ đúng dấu tiếng Việt
  const isBinary = buffer[0] === 0x50 && buffer[1] === 0x4b || buffer[0] === 0xd0 && buffer[1] === 0xcf;
  const wb = !isBinary || /\.csv$/i.test(filename)
    ? XLSX.read(buffer.toString('utf8').replace(/^\ufeff/, ''), { type: 'string' })
    : XLSX.read(buffer, { type: 'buffer' });
  const out = { questions: [], errors: [] };
  for (const name of wb.SheetNames) {
    if (/hướng dẫn|huong dan|guide/i.test(name)) continue;
    const r = parseSheetRows(XLSX.utils.sheet_to_json(wb.Sheets[name], { defval: '' }));
    out.questions.push(...r.questions); out.errors.push(...r.errors.map(e => wb.SheetNames.length > 1 ? `[${name}] ${e}` : e));
  }
  return out;
}

// Tệp Word .docx: giải nén (thư viện xlsx có sẵn bộ đọc ZIP) rồi lấy văn bản theo từng đoạn
function docxToText(buffer) {
  const zip = XLSX.CFB.read(buffer, { type: 'buffer' });
  const i = zip.FullPaths.findIndex(p => /(^|\/)word\/document\.xml$/i.test(p)); const entry = i >= 0 ? zip.FileIndex[i] : null;
  if (!entry) throw new Error('Không đọc được tệp Word (.docx).');
  const xml = Buffer.from(entry.content).toString('utf8');
  const dec = (t) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  return xml.split(/<\/w:p>/).map(p => {
    let out = ''; const runs = p.match(/<w:r[ >][\s\S]*?<\/w:r>/g) || [];
    for (const r of runs) { if (/<w:tab\/>/.test(r)) out += ' '; if (/<w:br\/>/.test(r)) out += '\n'; const ts = r.match(/<w:t[^>]*>[\s\S]*?<\/w:t>/g) || []; out += ts.map(t => dec(t.replace(/<[^>]+>/g, ''))).join(''); }
    return out;
  }).join('\n');
}

// Văn bản dán từ Word: câu hỏi thường bắt đầu bằng “Câu 1:”
function parseQuestionText(text) {
  const lines = String(text).replace(/\r/g, '').split('\n').map(l => l.replace(/\u00a0/g, ' ').trimEnd());
  const blocks = []; let cur = null;
  for (const line of lines) {
    const m = line.match(/^\s*(?:Câu|Cau|Question)\s*(\d+)\s*[:.)\-]?\s*(.*)$/i);
    if (m) { cur = { head: m[2], lines: [] }; blocks.push(cur); continue; }
    if (/^\s*(?:Thí nghiệm|Thi nghiem|TN)\s*\d+\s*[:.)\-]/i.test(line)) { cur = null; continue; }
    if (cur) cur.lines.push(line);
  }
  const questions = []; const errors = [];
  blocks.forEach((b, bi) => {
    const text = [b.head]; const options = []; let correct = ''; let explanation = ''; let level = ''; let type = ''; let zone = ''; const starMarks = [];
    let mode = 'text';
    for (const raw of b.lines) {
      const line = raw.trim();
      if (!line) continue;
      let m;
      if ((m = line.match(/^(?:Đáp án|Dap an|ĐA|Answer)\s*(?:đúng)?\s*[:：]\s*(.*)$/i))) { correct = m[1].trim(); mode = 'x'; continue; }
      if ((m = line.match(/^(?:Giải thích|Lời giải|Hướng dẫn)\s*[:：]\s*(.*)$/i))) { explanation = m[1].trim(); mode = 'exp'; continue; }
      if ((m = line.match(/^(?:Mức độ|Muc do)\s*[:：]\s*(.*)$/i))) { level = m[1]; continue; }
      if ((m = line.match(/^(?:Dạng|Loại)\s*[:：]\s*(.*)$/i))) { type = m[1]; continue; }
      if ((m = line.match(/^(?:Khu vực|Khu vuc)\s*[:：]\s*(.*)$/i))) { zone = parseZone(m[1]); continue; }
      if ((m = line.match(/^(\*)?\s*([A-Ha-h])\s*[.)]\s*(.*)$/))) {
        if (m[1] || /\*$/.test(m[3])) starMarks.push(options.length);
        options.push(m[3].replace(/\s*\*$/, '')); mode = 'opt'; continue;
      }
      if (mode === 'exp') explanation += '\n' + line;
      else if (mode === 'opt' && options.length) options[options.length - 1] += ' ' + line;
      else text.push(line);
    }
    const qtext = text.join('\n').trim();
    if (!correct && starMarks.length) correct = starMarks.map(i => String.fromCharCode(65 + i)).join(',');
    let t = type ? parseType(type) : null;
    if (!t) {
      if (/\[[^\]]+\]/.test(qtext) && !options.length) t = 'fill';
      else if (options.length && /^[ĐSđsDd](\s*[,;]\s*[ĐSđsDd])+$/.test(correct)) t = 'tfgroup';
      else if (options.length && correct.split(/[,;\s]+/).filter(Boolean).length > 1) t = 'multiple';
      else if (options.length) t = 'single';
      else if (/^(đúng|sai|đ|s|true|false)$/i.test(correct)) t = 'truefalse';
      else t = 'short';
    }
    try { questions.push(rowToQuestion({ type: t, level, text: qtext, options, correct, explanation, zone })); }
    catch (e) { errors.push(`Câu ${bi + 1}: ${e.message}`); }
  });
  return { questions, errors, found: blocks.length };
}
// Thí nghiệm dán từ Word:
//   Thí nghiệm 1: Chương trình sẽ in ra số nào?
//   Mẫu: Chương trình Python      Khu vực: Lập trình
//   Thông số: x [Giá trị ban đầu]: 1..20 = 5
//   Chương trình:   (các dòng mã ở dưới)
//   Giải thích: ...
function parseLabText(text) {
  const lines = String(text).replace(/\r/g, '').split('\n').map(l => l.replace(/\u00a0/g, ' ').trimEnd());
  const blocks = []; let cur = null;
  for (const line of lines) {
    const m = line.match(/^\s*(?:Thí nghiệm|Thi nghiem|TN)\s*(\d+)\s*[:.)\-]\s*(.*)$/i);
    if (m) { cur = { text: m[2].trim(), lines: [] }; blocks.push(cur); continue; }
    if (/^\s*(?:Câu|Cau|Question)\s*\d+\s*[:.)\-]/i.test(line)) { cur = null; continue; }
    if (cur) cur.lines.push(line);
  }
  const questions = []; const errors = [];
  const HEAD = /^(Mẫu|Mau|Mẫu mô phỏng|Khu vực|Khu vuc|Thông số|Thong so|Quy tắc|Quy tac|Còn lại|Trường hợp còn lại|Đơn vị|Don vi|Thập phân|Số chữ số thập phân|Giải thích|Giai thich|Gợi ý|Goi y|Hình kết quả|Minh họa kết quả|Hình ảnh|Mức độ|Điểm|Chương trình|Biểu thức|Mã|Code)\s*[:：]/i;
  blocks.forEach((b, bi) => {
    const r = { text: b.text }; let key = null; const prog = [];
    for (const raw of b.lines) {
      const line = raw.trim(); let m;
      if (key === 'program' && !HEAD.test(line)) { if (!/^```/.test(line)) prog.push(raw); continue; }
      if (!line) continue;
      if ((m = line.match(/^(?:Mẫu mô phỏng|Mẫu|Mau)\s*[:：]\s*(.*)$/i))) { r.tpl = m[1]; key = null; continue; }
      if ((m = line.match(/^(?:Khu vực|Khu vuc)\s*[:：]\s*(.*)$/i))) { r.zone = m[1]; key = null; continue; }
      if ((m = line.match(/^(?:Thông số|Thong so)\s*[:：]\s*(.*)$/i))) { r.params = m[1]; key = 'params'; continue; }
      if ((m = line.match(/^(?:Quy tắc|Quy tac)\s*[:：]\s*(.*)$/i))) { r.rules = m[1]; key = 'rules'; continue; }
      if ((m = line.match(/^(?:Trường hợp còn lại|Còn lại)\s*[:：]\s*(.*)$/i))) { r.otherwise = m[1]; key = null; continue; }
      if ((m = line.match(/^(?:Đơn vị|Don vi)\s*[:：]\s*(.*)$/i))) { r.unit = m[1]; key = null; continue; }
      if ((m = line.match(/^(?:Số chữ số thập phân|Thập phân)\s*[:：]\s*(.*)$/i))) { r.decimals = m[1]; key = null; continue; }
      if ((m = line.match(/^(?:Giải thích|Giai thich)\s*[:：]\s*(.*)$/i))) { r.explanation = m[1]; key = 'explanation'; continue; }
      if ((m = line.match(/^(?:Gợi ý|Goi y)\s*[:：]\s*(.*)$/i))) { r.hint = m[1]; key = 'hint'; continue; }
      if ((m = line.match(/^(?:Hình kết quả|Minh họa kết quả)\s*[:：]\s*(.*)$/i))) { r.resultMedia = m[1]; key = null; continue; }
      if ((m = line.match(/^(?:Hình ảnh)\s*[:：]\s*(.*)$/i))) { r.media = m[1]; key = null; continue; }
      if ((m = line.match(/^(?:Mức độ)\s*[:：]\s*(.*)$/i))) { r.level = m[1]; continue; }
      if ((m = line.match(/^(?:Điểm)\s*[:：]\s*(\d+)/i))) { r.points = +m[1]; continue; }
      if ((m = line.match(/^(?:Chương trình|Biểu thức|Mã|Code)\s*[:：]\s*(.*)$/i))) { if (m[1] && !/^```/.test(m[1])) prog.push(m[1]); key = 'program'; continue; }
      if (key) r[key] = (r[key] ? r[key] + (key === 'params' || key === 'rules' ? '\n' : ' ') : '') + line;
    }
    r.program = prog.join('\n');
    try { questions.push(rowToLab(r)); } catch (e) { errors.push(`Thí nghiệm ${bi + 1}: ${e.message}`); }
  });
  return { questions, errors, found: blocks.length };
}
function parseWordText(text) {
  const a = parseLabText(text); const q = parseQuestionText(text);
  const errors = [...a.errors, ...q.errors];
  if (!a.found && !q.found) errors.push('Không tìm thấy thí nghiệm hoặc câu hỏi nào. Thí nghiệm bắt đầu bằng "Thí nghiệm 1:", câu hỏi bắt đầu bằng "Câu 1:".');
  return { questions: [...a.questions, ...q.questions], errors };
}

const LAB_HEADERS = ['STT', 'Khu vực', 'Mẫu mô phỏng', 'Câu hỏi', 'Chương trình / Biểu thức', 'Thông số', 'Quy tắc', 'Trường hợp còn lại', 'Đơn vị', 'Số chữ số thập phân', 'Giải thích', 'Gợi ý', 'Hình ảnh / video kết quả (URL)', 'Mức độ', 'Điểm'];
const Q_HEADERS = ['STT', 'Khu vực', 'Dạng câu hỏi', 'Mức độ', 'Câu hỏi', 'Phương án A', 'Phương án B', 'Phương án C', 'Phương án D', 'Đáp án đúng', 'Giải thích', 'Hình ảnh / video kết quả (URL)'];

function templateWorkbook() {
  const rows = [
    [1, 'Lập trình', 'Chương trình Python', 'Chương trình sẽ in ra số nào?', 'x = {x}\nfor i in range(3):\n    x = x + 2\nprint(x)', 'x [Giá trị ban đầu]: 1..20 = 5', '', '', '', '', 'Vòng lặp chạy 3 lần, mỗi lần cộng 2: {x} + 6 = {ketqua}.', 'Vòng lặp chạy mấy lần?', '', 'Thông hiểu', 100],
    [2, 'Toán học', 'Công thức', 'Diện tích hình chữ nhật là bao nhiêu?', 'a * b', 'a [Chiều dài (m)]: 2..15 = 6; b [Chiều rộng (m)]: 2..12 = 4', '', '', 'm²', 0, 'Diện tích = {a} × {b} = {ketqua}.', '', '', 'Nhận biết', 100],
    [3, 'Logic', 'Mạch logic', 'Đèn sẽ SÁNG hay TẮT?', '(A AND B) OR NOT C', 'A [Công tắc A]: bật; B [Công tắc B]: tắt; C [Công tắc C]: tắt', '', '', '', '', 'Đèn sáng khi (A và B) hoặc C tắt. → {ketqua}', '', '', 'Thông hiểu', 100],
    [4, 'Khoa học', 'Nổi chìm', 'Vật sẽ nổi, lơ lửng hay chìm?', '', '', '', '', '', '', 'Vật {d} g/cm³ trong {chat} → {ketqua}.', '', '', 'Thông hiểu', 100],
    [5, 'Sắp xếp', 'Nổi bọt', 'Dãy số sau k lượt nổi bọt?', '', 'day [Dãy số]: [9, 4, 7, 1, 5]; k [Số lượt]: 1..4 = 1', '', '', '', '', 'Sau {k} lượt: {ketqua}.', '', '', 'Vận dụng', 100],
    [6, 'Tổng hợp', 'Quy tắc', 'Kem sẽ thế nào sau 10 phút?', '', 't [Nhiệt độ phòng (°C)]: -20..45 bước 5 = 30', 't >= 25 => Tan chảy; t > 0 => Mềm dần', 'Vẫn cứng', '', '', 'Ở {t} °C kem: {ketqua}.', '', '', 'Vận dụng', 100],
  ];
  const ws = XLSX.utils.aoa_to_sheet([LAB_HEADERS, ...rows]);
  ws['!cols'] = [5, 12, 20, 34, 34, 44, 30, 16, 8, 10, 44, 24, 26, 12, 8].map(w => ({ wch: w }));
  const qrows = [
    [1, 'Tổng hợp', 'Một đáp án', 'Nhận biết', 'Vì sao mặt ngoài cốc nước đá xuất hiện giọt nước?', 'Hơi nước ngưng tụ', 'Nước thấm qua cốc', 'Đá tràn ra', 'Ánh nắng tạo nước', 'A', 'Hơi nước gặp lạnh ngưng tụ.', ''],
    [2, 'Lập trình', 'Đúng/Sai', 'Nhận biết', 'Câu lệnh print(7 // 2) in ra 3.5', '', '', '', '', 'Sai', 'Phép // chia lấy phần nguyên: 7 // 2 = 3.', ''],
    [3, 'Toán học', 'Trả lời ngắn', 'Thông hiểu', 'Số tiếp theo của dãy 2, 4, 8, 16 là?', '', '', '', '', '32', 'Mỗi số gấp đôi số trước.', ''],
    [4, 'Sắp xếp', 'Sắp xếp thứ tự', 'Thông hiểu', 'Sắp xếp các bước giải bài toán bằng máy tính', 'Xác định bài toán', 'Thiết kế thuật toán', 'Viết chương trình', 'Chạy thử và sửa lỗi', '', 'Thứ tự đúng như các phương án A → D.', ''],
  ];
  const wsq = XLSX.utils.aoa_to_sheet([Q_HEADERS, ...qrows]);
  wsq['!cols'] = [5, 12, 16, 12, 50, 18, 18, 18, 18, 14, 40, 26].map(w => ({ wch: w }));
  const guide = [
    ['HƯỚNG DẪN NHẬP THÍ NGHIỆM – PHÒNG THÍ NGHIỆM ĐIÊN RỒ'],
    [''],
    ['Cột', 'Cách điền'],
    ['Khu vực', 'Lập trình, Toán học, Logic, Khoa học, Sắp xếp, Tổng hợp (để trống = theo mẫu mô phỏng).'],
    ['Mẫu mô phỏng', 'Chương trình Python, Công thức, Mạch logic, Nổi chìm, Trạng thái nước, Đòn bẩy, Pha màu, Rơi tự do, Định luật Ôm, Nổi bọt, Sắp xếp chọn, Nhị phân, Tuần tự, Quy tắc.'],
    ['Chương trình / Biểu thức', 'Python (chạy trong trình thông dịch an toàn, không có input/def/import) hoặc biểu thức như a * b, 2 * n + 1, (A AND B) OR NOT C. Dùng {x} để chèn thông số vào chương trình.'],
    ['Thông số', 'Cách nhau dấu ; – số: x [Nhãn]: 1..20 = 5 (thêm “bước 0.5” cho số thập phân); công tắc: A [Nhãn]: bật; lựa chọn: chat [Nhãn]: Nước | Dầu ăn = Nước; dãy: day [Nhãn]: [9, 4, 7]; chọn trong dãy: x: chọn từ day = 4. Thêm “(khóa)” để học sinh không đổi được. Để trống = thông số mặc định của mẫu.'],
    ['Quy tắc', 'Chỉ cho mẫu Quy tắc: “điều kiện => kết quả”, cách nhau dấu ; – kiểm tra từ trên xuống, quy tắc đúng đầu tiên là kết quả. Điều kiện dùng and, or, not, >, <, >=, <=, ==.'],
    ['Giải thích', 'Hiện ra sau khi kích hoạt. Dùng {tên thông số} và {ketqua} để chèn giá trị thật của từng học sinh.'],
    ['Hình ảnh / video kết quả', 'Không bắt buộc: minh họa kết quả cho thí nghiệm không có mô phỏng sẵn (có thể tải lên trong trang soạn).'],
    [''],
    ['Trang "Câu hỏi": Một đáp án, Nhiều đáp án, Đúng/Sai, Trả lời ngắn, Điền khuyết ([từ cần điền] trong câu hỏi), Nối cặp (Trái = Phải), Kéo thả (Mục | Nhóm), Sắp xếp thứ tự (đúng thứ tự A → D).'],
    ['Công thức toán đặt trong $...$ (LaTeX). Đoạn mã đặt giữa ``` và ```.'],
  ];
  const ws2 = XLSX.utils.aoa_to_sheet(guide);
  ws2['!cols'] = [{ wch: 26 }, { wch: 120 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Thí nghiệm');
  XLSX.utils.book_append_sheet(wb, wsq, 'Câu hỏi');
  XLSX.utils.book_append_sheet(wb, ws2, 'Hướng dẫn');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

module.exports = { docxToText, parseWorkbook, parseWordText, parseLabText, parseParams, templateWorkbook, LAB_HEADERS };
