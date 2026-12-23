// Báo cáo kết quả Phòng Thí Nghiệm Điên Rồ: kết quả từng học sinh (điểm, dự đoán đúng ngay lần đầu, đúng sau khi thử lại,
// số lần kích hoạt, số lần khám phá tự do), từng thí nghiệm (tỉ lệ đúng, thí nghiệm lớp chưa hiểu), từng lần kích hoạt
// (thông số – dự đoán – kết quả thật); xuất Excel / CSV / PDF
'use strict';
const path = require('path');
const XLSX = require('xlsx');
const PDFDocument = require('pdfkit');
const { db } = require('./db');
const L = require('../public/js/shared/lab.mjs');
const Q = require('./questions');

const plain = (s) => L.speakable(s).replace(/\n+/g, ' ').trim();
const js = (s, d) => { try { return JSON.parse(s); } catch { return d; } };
const zoneName = (z) => L.ZONES[z]?.name || 'Kiến thức tổng hợp';
const kindName = (q) => q.type === 'lab' ? (L.TEMPLATES[q.data.tpl]?.name || 'Thí nghiệm') : (Q.TYPES[q.type] || q.type);

function buildReport(sessionId, teacherId) {
  const s = db.prepare('SELECT * FROM game_sessions WHERE id=? AND teacher_id=?').get(sessionId, teacherId);
  if (!s) return null;
  const settings = js(s.settings, {});
  const questions = js(s.questions_snapshot, []);
  const players = db.prepare('SELECT * FROM session_players WHERE session_id=? ORDER BY knowledge DESC, correct DESC, name').all(sessionId);
  const answers = db.prepare('SELECT * FROM answers WHERE session_id=? ORDER BY created_at').all(sessionId);
  const info = js(s.case_info || '{}', {}) || {};
  const titlesOf = new Map(); (info.titles || []).forEach(t => { if (!t.player) return; const a = titlesOf.get(t.player) || []; a.push(t.name); titlesOf.set(t.player, a); });
  const history = info.history || [];
  const total = history.reduce((a, h) => a + (h.cards || []).length, 0);

  const students = players.map(p => {
    const d = js(p.race_detail || '{}', {}) || {};
    const look = js(p.hero || '{}', {}) || {};
    const correct = p.correct || 0; const first = p.coins || 0; const recover = p.gold || 0;
    return {
      id: p.id, name: p.name, studentCode: p.student_code, avatar: look.avatar || '', avatarName: L.AVATARS[look.avatar]?.name || '',
      score: Math.round((p.knowledge || 0) * 10) / 10, correct, first, recover, total, rate: total ? Math.round(correct / total * 100) : 0,
      tries: p.answered || 0, wrong: p.wrong || 0, explores: p.popped || 0, bestStreak: p.best_streak || 0,
      items: (d.items || []).map(k => L.ITEMS[k]?.name || k), titles: titlesOf.get(p.name) || [],
    };
  }).sort((a, b) => b.score - a.score || b.correct - a.correct).map((r, i) => ({ ...r, rank: i + 1 }));

  // thống kê từng thí nghiệm / câu hỏi đã dùng
  const expMap = new Map();
  for (const h of history) for (const c of h.cards || []) {
    const e = expMap.get(c.qi) || { qi: c.qi, rounds: [], first: 0, later: 0, miss: 0, none: 0, attempted: 0, tries: 0, explores: 0, demo: c.demo };
    e.rounds.push(h.round); for (const k of ['first', 'later', 'miss', 'none', 'attempted', 'tries', 'explores']) e[k] += c.stats[k] || 0; expMap.set(c.qi, e);
  }
  const experiments = [...expMap.values()].map(e => { const q = questions[e.qi] || { type: 'single', data: {} }; const d = q.data || {};
    const ok = e.first + e.later;
    return { number: e.qi + 1, rounds: e.rounds.join(', '), zone: zoneName(d.zone), kind: kindName(q), text: plain(d.text || ''),
      rule: q.type === 'lab' ? (d.tpl === 'code' ? d.code : d.tpl === 'rules' ? (d.rules || []).map(r => `${r.when} → ${r.then}`).join('; ') + (d.otherwise ? `; còn lại → ${d.otherwise}` : '') : d.expr || L.TEMPLATES[d.tpl]?.desc || '') : (() => { try { return Q.answerText(q); } catch { return ''; } })(),
      example: e.demo ? `${e.demo.paramText} → ${e.demo.display || e.demo.sim?.display || ''}` : '', explanation: plain((e.demo && e.demo.explanation) || d.explanation || ''),
      attempted: e.attempted, first: e.first, later: e.later, miss: e.miss, none: e.none, tries: e.tries, explores: e.explores,
      rate: e.attempted ? Math.round(ok / e.attempted * 100) : 0, firstRate: e.attempted ? Math.round(e.first / e.attempted * 100) : 0 }; }).sort((a, b) => a.rate - b.rate);
  const missed = experiments.filter(c => c.attempted && c.rate < 50);
  const pname = new Map(players.map(p => [p.id, p.name]));
  const detail = [];
  for (const a of answers) {
    const q = questions[a.q_index] || { data: {} }; const tries = js(a.answer, []) || [];
    tries.forEach((t, k) => detail.push({ player: pname.get(a.player_id) || '', round: String(a.round).replace(/^v/, ''), number: a.q_index + 1, zone: zoneName(q.data.zone), attempt: k + 1,
      params: t.p || '', pred: String(t.d ?? '').slice(0, 200), result: String(t.k ?? '').slice(0, 200), ok: t.ok ? 'Khớp' : 'Khác dự đoán', points: k === tries.length - 1 ? Math.round(a.points) : 0, sec: k === tries.length - 1 ? Math.round((a.time_ms || 0) / 1000) : '' }));
  }
  const okAll = experiments.reduce((x, e) => x + e.first + e.later, 0); const att = experiments.reduce((x, e) => x + e.attempted, 0);
  return {
    session: { id: s.id, code: s.code, title: s.set_title, created_at: s.created_at, started_at: s.started_at, ended_at: s.ended_at, status: s.status, minutes: settings.minutes },
    summary: { players: players.length, rounds: history.length, experiments: experiments.length, rate: att ? Math.round(okAll / att * 100) : 0, correct: okAll, attempts: att,
      firstRate: att ? Math.round(experiments.reduce((x, e) => x + e.first, 0) / att * 100) : 0,
      avgScore: students.length ? Math.round(students.reduce((a, b) => a + b.score, 0) / students.length) : 0,
      tries: students.reduce((a, b) => a + b.tries, 0), explores: students.reduce((a, b) => a + b.explores, 0), recover: students.reduce((a, b) => a + b.recover, 0) },
    students, experiments, missed,
    rounds: history.map(h => ({ round: h.round, zone: zoneName(h.zone), event: h.event ? (L.EVENTS[h.event]?.name || h.event) : '', items: (h.cards || []).map(c => `#${c.qi + 1} (${c.stats.rate}%)`).join(', ') })),
    game: { finished: s.status === 'ended' || !!info.summary, classTitle: info.summary ? info.summary.classTitle : '', titles: info.titles || [],
      settings: { minutes: settings.minutes, rounds: settings.rounds, perRound: settings.perRound, labSec: settings.labSec, maxTries: settings.maxTries, vary: settings.vary !== false, zones: (settings.zones || []).map(zoneName), className: settings.className || '' } },
    detail,
  };
}

const fmtDate = (t) => t ? new Date(t).toLocaleString('vi-VN', { timeZone: process.env.TZ_DISPLAY || 'Asia/Ho_Chi_Minh' }) : '';

function studentsTable(r) {
  return [['Hạng', 'Họ tên', 'Mã HS', 'Nhân vật', 'Điểm', 'Thí nghiệm đúng', 'Số thí nghiệm', 'Tỉ lệ đúng (%)', 'Đúng ngay lần đầu', 'Đúng sau khi thử lại', 'Số lần kích hoạt', 'Lần khác dự đoán', 'Lần khám phá tự do', 'Chuỗi đúng dài nhất', 'Danh hiệu', 'Dụng cụ thu thập'],
    ...r.students.map(p => [p.rank, p.name, p.studentCode, p.avatarName, p.score, p.correct, p.total, p.rate, p.first, p.recover, p.tries, p.wrong, p.explores, p.bestStreak, p.titles.join(', '), p.items.join(', ')])];
}

function toXlsx(r) {
  const wb = XLSX.utils.book_new(); const g = r.game;
  const info = [['BÁO CÁO KẾT QUẢ – PHÒNG THÍ NGHIỆM ĐIÊN RỒ – CHUYỆN GÌ SẼ XẢY RA?'], [], ['Bộ thí nghiệm', r.session.title], ['Mã phòng', r.session.code], ['Lớp', g.settings.className], ['Thời gian', fmtDate(r.session.started_at || r.session.created_at)],
    ['Số học sinh', r.summary.players], ['Số vòng', r.summary.rounds], ['Số thí nghiệm đã làm', r.summary.experiments], ['Khu vực', g.settings.zones.length ? g.settings.zones.join(', ') : 'Tất cả'],
    ['Mỗi bạn một thông số riêng', g.settings.vary ? 'Có' : 'Không'], ['Tỉ lệ dự đoán đúng của lớp (%)', r.summary.rate], ['Đúng ngay lần đầu (%)', r.summary.firstRate],
    ['Lượt đúng sau khi thử lại', r.summary.recover], ['Tổng số lần kích hoạt', r.summary.tries], ['Tổng số lần khám phá tự do', r.summary.explores], ['Điểm trung bình', r.summary.avgScore], ['Danh hiệu tập thể', g.classTitle],
    [], ['Danh hiệu', 'Học sinh'], ...g.titles.map(t => [t.name, t.player]),
    [], ['Thí nghiệm lớp chưa hiểu – cần củng cố', 'Tỉ lệ đúng (%)', 'Giải thích'], ...r.missed.map(c => [`#${c.number} ${c.text}`, c.rate, c.explanation])];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(info), 'Tổng quan');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(studentsTable(r)), 'Học sinh');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Số', 'Vòng', 'Khu vực', 'Dạng / mẫu', 'Câu hỏi', 'Quy tắc / đáp án', 'Ví dụ (thông số mặc định)', 'Số bạn làm', 'Đúng lần đầu', 'Đúng sau thử lại', 'Chưa đúng', 'Không làm', 'Tỉ lệ đúng (%)', 'Đúng lần đầu (%)', 'Lần kích hoạt', 'Lần khám phá', 'Giải thích'],
    ...r.experiments.map(c => [c.number, c.rounds, c.zone, c.kind, c.text, c.rule, c.example, c.attempted, c.first, c.later, c.miss, c.none, c.rate, c.firstRate, c.tries, c.explores, c.explanation])]), 'Thí nghiệm');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Vòng', 'Khu vực', 'Tình huống bất ngờ (giải trí)', 'Thí nghiệm (tỉ lệ đúng)'], ...r.rounds.map(x => [x.round, x.zone, x.event, x.items])]), 'Các vòng');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Học sinh', 'Vòng', 'Thí nghiệm', 'Khu vực', 'Lần', 'Thông số', 'Dự đoán', 'Kết quả thật', 'So sánh', 'Điểm', 'Giây'],
    ...r.detail.map(d => [d.player, d.round, d.number, d.zone, d.attempt, d.params, d.pred, d.result, d.ok, d.points, d.sec])]), 'Chi tiết kích hoạt');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

function toCsv(r) {
  const rows = studentsTable(r);
  const esc = (v) => { const s = String(v ?? ''); return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '\ufeff' + rows.map(row => row.map(esc).join(',')).join('\r\n');
}

function toPdf(r, res) {
  const fonts = path.join(__dirname, '..', 'fonts');
  const doc = new PDFDocument({ size: 'A4', margin: 40, info: { Title: 'Báo cáo Phòng Thí Nghiệm Điên Rồ' } });
  doc.registerFont('R', path.join(fonts, 'DejaVuSans.ttf'));
  doc.registerFont('B', path.join(fonts, 'DejaVuSans-Bold.ttf'));
  doc.pipe(res);
  const W = doc.page.width - 80; const g = r.game;
  doc.font('B').fontSize(16).fillColor('#0f766e').text('BÁO CÁO KẾT QUẢ – PHÒNG THÍ NGHIỆM ĐIÊN RỒ', { align: 'center' });
  doc.moveDown(0.3).font('R').fontSize(10).fillColor('#333')
    .text(`Bộ thí nghiệm: ${r.session.title}   •   Mã phòng: ${r.session.code}${g.settings.className ? '   •   Lớp: ' + g.settings.className : ''}`, { align: 'center' })
    .text(`Thời gian: ${fmtDate(r.session.started_at || r.session.created_at)}`, { align: 'center' });
  doc.moveDown(0.8);
  const box = (label, val, x, y) => { doc.roundedRect(x, y, 120, 46, 6).fillAndStroke('#f0fdfa', '#5eead4'); doc.fillColor('#0f766e').font('B').fontSize(16).text(val, x, y + 6, { width: 120, align: 'center' }); doc.font('R').fontSize(8).fillColor('#555').text(label, x, y + 29, { width: 120, align: 'center' }); };
  const y0 = doc.y;
  box('Học sinh / Thí nghiệm', `${r.summary.players} / ${r.summary.experiments}`, 40, y0); box('Tỉ lệ dự đoán đúng', r.summary.rate + '%', 170, y0); box('Đúng ngay lần đầu', r.summary.firstRate + '%', 300, y0); box('Lần kích hoạt', String(r.summary.tries), 430, y0);
  doc.y = y0 + 60;
  const table = (headers, widths, rows) => {
    const draw = (cells, bold, fill) => {
      const y = doc.y; const h = Math.max(16, ...cells.map((c2, i) => doc.font(bold ? 'B' : 'R').fontSize(8).heightOfString(String(c2), { width: widths[i] - 6 }) + 6));
      if (y + h > doc.page.height - 50) { doc.addPage(); return draw(cells, bold, fill); }
      if (fill) doc.rect(40, y, W, h).fill(fill);
      let x = 40; cells.forEach((c2, i) => { doc.fillColor('#222').font(bold ? 'B' : 'R').fontSize(8).text(String(c2), x + 3, y + 3, { width: widths[i] - 6 }); x += widths[i]; });
      doc.y = y + h; return null;
    };
    draw(headers, true, '#ccfbf1'); rows.forEach((r2, i) => draw(r2, false, i % 2 ? '#f0fdfa' : null));
  };
  const head = (t) => { doc.font('B').fontSize(12).fillColor('#222').text(t, 40); doc.moveDown(0.3); };
  if (g.titles.length) { head('Danh hiệu'); table(['Danh hiệu', 'Học sinh'], [200, 315], g.titles.map(t => [t.name, t.player])); doc.moveDown(0.8); }
  if (r.missed.length) { head('Thí nghiệm lớp chưa hiểu – cần củng cố'); table(['#', 'Thí nghiệm', 'Đúng', 'Giải thích'], [26, 170, 40, 279], r.missed.map(c => [c.number, c.text.slice(0, 160), c.rate + '%', c.explanation.slice(0, 300)])); doc.moveDown(0.8); }
  head('Kết quả từng học sinh');
  table(['#', 'Họ tên', 'Điểm', 'Đúng', 'Lần đầu', 'Thử lại', 'Kích hoạt', 'Khám phá', 'Danh hiệu'], [24, 130, 42, 45, 45, 45, 50, 50, 84],
    r.students.map(p => [p.rank, p.name, p.score, `${p.correct}/${p.total}`, p.first, p.recover, p.tries, p.explores, p.titles.join(', ')]));
  doc.moveDown(0.8); head('Thống kê từng thí nghiệm');
  table(['#', 'Khu vực', 'Thí nghiệm', 'Đúng', 'Lần đầu', 'Giải thích'], [24, 70, 150, 40, 45, 186], r.experiments.map(c => [c.number, c.zone, c.text.slice(0, 160), c.rate + '%', c.firstRate + '%', c.explanation.slice(0, 220)]));
  doc.end();
}

module.exports = { buildReport, toXlsx, toCsv, toPdf };
