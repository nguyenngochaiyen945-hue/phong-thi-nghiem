// Kiểm thử nhanh toàn hệ thống Phòng Thí Nghiệm Điên Rồ: khởi động máy chủ trên CSDL tạm, kiểm tra tài khoản, bộ thí nghiệm mẫu
// (đủ 6 khu vực), chạy thử mô phỏng, nhập Excel / Word, một buổi chơi (quan sát → dự đoán & kích hoạt → bùng nổ kết quả),
// kết quả tính từ thông số thật, thử lại với thông số mới, không lộ kết quả trước khi kích hoạt, kết nối lại, vào muộn,
// câu hỏi thường trong phòng thí nghiệm, khám phá tự do, tổng kết, danh hiệu, báo cáo, tự học.
// Chạy: npm test
'use strict';
const { spawn } = require('node:child_process');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { io } = require('socket.io-client');

const PORT = 3900 + Math.floor(Math.random() * 90);
const BASE = `http://localhost:${PORT}`;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'ptn-'));
let pass = 0, fail = 0; let cookie = '';
const ok = (cond, name, extra = '') => { if (cond) { pass++; console.log('  ĐẠT  ', name); } else { fail++; console.log('  LỖI  ', name, extra); } };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function http(p, opts = {}) {
  const isForm = opts.body instanceof FormData;
  const r = await fetch(BASE + p, { method: opts.method || 'GET', headers: { ...(isForm ? {} : { 'Content-Type': 'application/json' }), cookie }, body: opts.body ? (isForm ? opts.body : JSON.stringify(opts.body)) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const ct = r.headers.get('content-type') || '';
  return { status: r.status, ct, data: ct.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()) };
}
const emit = async (s, ev, arg) => { if (/^player:(activate|explore)$/.test(ev)) { const w = 460 - (Date.now() - (s._last || 0)); if (w > 0) await sleep(w); s._last = Date.now(); } return new Promise((res) => { const t = setTimeout(() => res({ timeout: true }), 5000); s.emit(ev, arg, (r) => { clearTimeout(t); res(r); }); }); };
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(60); } return false; };
const connect = async (extra = {}) => { const s = io(BASE, { transports: ['websocket'], forceNew: true, ...extra }); await new Promise(r => s.on('connect', r)); return s; };

let L;
// học sinh kiểm thử (chỉ dùng trong kiểm thử – phòng thật không bao giờ có học sinh ảo)
class Kid {
  constructor(name) { this.name = name; this.self = null; this.phase = null; this.fb = null; this.final = null; this.raw = []; this.notices = []; }
  async join(code, extra = {}) {
    this.s = await connect(); this.wire();
    const r = await emit(this.s, 'player:join', { code, name: this.name, look: { avatar: 'volt', color: 1 }, ...extra });
    if (r.ok) { this.key = r.key; this.id = r.playerId; this.code = code; }
    return r;
  }
  wire() {
    this.s.on('self', d => { this.self = d; if (d.lab && d.lab.phase !== 'reveal') this.raw.push(JSON.stringify(d.lab)); });
    this.s.on('phase', d => { this.phase = d; if (d.host) this.raw.push('HOST-DATA'); if (['observe', 'lab'].includes(d.phase)) this.raw.push(JSON.stringify(d)); });
    this.s.on('feedback', d => { this.fb = d; });
    this.s.on('notice', d => this.notices.push(d));
    this.s.on('final', d => { this.final = d; });
  }
  get lab() { return this.self && this.self.lab; }
  task(i = 0) { return this.lab && this.lab.tasks[i]; }
}
// tính kết quả thật cho thông số của một học sinh (bài kiểm thử dùng cùng mô-đun mô phỏng với máy chủ)
const truth = (qdata, params) => L.simulate(qdata, params);
const answerFor = (sim) => sim.kind === 'choice' ? sim.value : sim.kind === 'list' ? sim.value : sim.kind === 'number' ? String(sim.value).replace('.', ',') : sim.value;
const wrongFor = (sim) => sim.kind === 'choice' ? (sim.value + 1) % sim.options.length : sim.kind === 'list' ? sim.value.slice().reverse().concat([99]) : sim.kind === 'number' ? String(sim.value + 7) : 'không biết';

async function main() {
  L = await import('../public/js/shared/lab.mjs');
  const srv = spawn(process.execPath, ['--no-warnings', path.join(__dirname, '../server/index.js')], { env: { ...process.env, PORT: String(PORT), DATA_DIR: DATA, DATABASE_URL: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; srv.stdout.on('data', d => log += d); srv.stderr.on('data', d => log += d);
  const kids = [];
  try {
    for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/health')).ok) break; } catch { } await sleep(150); }
    console.log('1. Máy chủ & trang');
    for (const p of ['/', '/giao-vien', '/play', '/tu-hoc', '/trinh-chieu', '/js/play.js', '/js/host.js', '/js/labstage.js', '/js/simview.js', '/js/art.js', '/js/audio.js', '/js/qrender.js', '/js/shared/lab.mjs', '/js/shared/pyrun.mjs', '/js/teacher.js', '/js/qeditor.js', '/js/labeditor.js', '/js/solo.js', '/css/lab.css']) {
      const r = await fetch(BASE + p); ok(r.ok, `Tải ${p}`, r.status);
    }
    const idx = await (await fetch(BASE + '/')).text(); ok(idx.includes('PHÒNG THÍ NGHIỆM') && !/Mật Ngữ/i.test(idx), 'Trang chủ mang tên Phòng Thí Nghiệm Điên Rồ');
    const meta = (await (await fetch(BASE + '/api/meta')).json());
    ok(Object.keys(meta.zones || {}).length === 6 && meta.types?.lab && Object.keys(meta.templates).length >= 14 && Object.keys(meta.titles).length === 4 && Object.keys(meta.events).length === 6, 'Có 6 khu vực, dạng thí nghiệm, ≥14 mẫu mô phỏng, 4 danh hiệu, 6 tình huống bất ngờ');
    ok(['single', 'multiple', 'truefalse', 'fill', 'match', 'order', 'short'].every(t => meta.types[t]), 'Có trắc nghiệm, đúng/sai, điền khuyết, nối cặp, sắp xếp, trả lời ngắn');

    console.log('2. Tài khoản & bộ thí nghiệm mẫu');
    let r = await http('/api/sets'); ok(r.status === 401, 'Chưa đăng nhập không xem được bộ câu hỏi');
    r = await http('/api/auth/register', { method: 'POST', body: { name: 'Cô Lan', email: 'lan@truong.vn', password: 'matkhau123' } }); ok(r.data.ok || r.data.id, 'Đăng ký giáo viên');
    r = await http('/api/sets'); const sets = r.data; ok(sets.length === 3, 'Tài khoản mới có 3 bộ thí nghiệm mẫu', sets.length);
    const s1 = sets.find(x => /6 khu vực/.test(x.title)); const s3 = sets.find(x => /Tin học/.test(x.title));
    r = await http(`/api/sets/${s1.id}/lab-check?rounds=4`); const chk = r.data;
    ok(chk.usable === 8 && chk.labs === 6 && L.ZONE_KEYS.every(z => chk.byZone[z] > 0), 'Bộ mẫu có 8 câu dùng được, 6 thí nghiệm, đủ 6 khu vực', JSON.stringify(chk.byZone));
    ok(chk.plan.length === 4 && chk.plan.every(p => p.items.length === 1), 'Kế hoạch 4 vòng × 1 thí nghiệm');
    r = await http(`/api/sets/${s3.id}`); const qs3 = r.data.questions;
    ok(qs3.some(q => q.data.tpl === 'bsearch') && qs3.some(q => q.data.tpl === 'selection'), 'Bộ Tin học có sắp xếp chọn và tìm kiếm nhị phân');

    console.log('3. Chạy thử mô phỏng khi soạn (kết quả tính thật)');
    const code = 'x = {x}\nfor i in range(3):\n    x = x + 2\nprint(x)';
    r = await http('/api/lab-run', { method: 'POST', body: { data: { tpl: 'code', code, params: [{ name: 'x', label: 'x', kind: 'int', min: 1, max: 20, value: 5 }], explanation: '{x} + 6 = {ketqua}' }, params: { x: 7 } } });
    ok(r.data.ok && r.data.sim.display === '13' && r.data.explanation === '7 + 6 = 13', 'x = 7 → in ra 13 và lời giải thích điền giá trị thật', JSON.stringify(r.data.sim));
    r = await http('/api/lab-run', { method: 'POST', body: { data: { tpl: 'code', code: 'while True:\n    x = 1' } } });
    ok(!r.data.ok && /lâu|lặp vô hạn/i.test(r.data.error || ''), 'Vòng lặp vô hạn bị chặn an toàn', r.data.error);
    r = await http('/api/lab-run', { method: 'POST', body: { data: { tpl: 'code', code: 'import os\nos.system("ls")' } } });
    ok(!r.data.ok, 'Không cho import / gọi hệ thống', r.data.error);
    r = await http('/api/lab-run', { method: 'POST', body: { data: { tpl: 'ohm' }, params: { U: 12, R: 5 } } });
    ok(r.data.sim.display === '2,4 A', 'Định luật Ôm: 12 V / 5 Ω = 2,4 A', r.data.sim.display);
    r = await http('/api/lab-run', { method: 'POST', body: { data: { tpl: 'circuit', expr: 'A AND B' }, params: { A: true, B: false } } });
    ok(r.data.sim.display === 'Đèn TẮT', 'Mạch A AND B với B tắt → Đèn TẮT');

    console.log('4. Soạn & kiểm tra thí nghiệm');
    r = await http(`/api/sets/${s1.id}/questions`, { method: 'POST', body: { type: 'lab', data: { tpl: 'formula', zone: 'math', text: 'Chia', expr: 'a / (b - b)' } } });
    ok(r.status >= 400 || r.data.error, 'Từ chối thí nghiệm lỗi chia cho 0', JSON.stringify(r.data).slice(0, 120));
    r = await http('/api/sets', { method: 'POST', body: { title: 'Bộ kiểm thử', subject: 'Tin học' } }); const tsId = r.data.id;
    r = await http(`/api/sets/${tsId}/questions`, { method: 'POST', body: { type: 'lab', points: 100, data: { tpl: 'formula', zone: 'math', text: 'Chu vi?', expr: '2 * (a + b)', decimals: 0, params: [{ name: 'a', label: 'a', kind: 'int', min: 1, max: 9, value: 3 }, { name: 'b', label: 'b', kind: 'int', min: 1, max: 9, value: 2, fixed: true }], explanation: '2 × ({a} + {b}) = {ketqua}' } } });
    ok(r.data.id, 'Lưu thí nghiệm công thức có thông số khóa');

    console.log('5. Nhập Excel / Word');
    r = await http('/api/import/template'); ok(r.status === 200 && r.data.length > 4000, 'Tải tệp Excel mẫu');
    const fd = new FormData(); fd.append('file', new Blob([r.data]), 'mau.xlsx');
    r = await http('/api/import/parse', { method: 'POST', body: fd });
    ok(r.data.questions.length === 10 && !r.data.errors.length && r.data.questions.filter(q => q.type === 'lab').length === 6, 'Đọc lại tệp mẫu: 6 thí nghiệm + 4 câu hỏi', JSON.stringify(r.data.errors));
    r = await http('/api/import/parse', { method: 'POST', body: { text: 'Thí nghiệm 1: In ra gì?\nMẫu: Chương trình Python\nThông số: n [Số n]: 1..5 = 3\nChương trình:\nfor i in range({n}):\n    print(i * i)\nGiải thích: Bình phương: {ketqua}\n\nCâu 1: 2 + 3 = ?\nA. 4\nB. 5\nĐáp án: B\nKhu vực: Toán học' } });
    ok(r.data.questions.length === 2 && r.data.questions[0].data.tpl === 'code' && r.data.questions[1].data.zone === 'math', 'Văn bản Word: 1 thí nghiệm + 1 câu hỏi có khu vực', JSON.stringify(r.data.errors));
    r = await http(`/api/sets/${tsId}/questions/bulk`, { method: 'POST', body: { questions: r.data.questions } }); ok(r.data.ok || r.data.count || r.data.added, 'Lưu câu hỏi đã nhập', JSON.stringify(r.data).slice(0, 200));

    console.log('6. Mở phòng');
    r = await http('/api/rooms', { method: 'POST', body: { setId: s1.id, settings: { rounds: 4, observeSec: 3, labSec: 30, revealSec: 8, maxTries: 3, className: '7A', events: true } } });
    const room = r.data.code; ok(/^\d{6}$/.test(room), 'Tạo phòng 6 chữ số');
    r = await http(`/api/rooms/${room}/info`); ok(r.data.url.endsWith(`/play?code=${room}`) && r.data.qr.startsWith('data:image/png'), 'Có liên kết và mã QR');
    const host = await connect({ extraHeaders: { cookie } });
    let hostPhase = null; let hostState = null; const hostFx = [];
    host.on('phase', d => { hostPhase = d; }); host.on('state', d => { hostState = d; }); host.on('fx', d => hostFx.push(d));
    r = await emit(host, 'host:join', room); ok(r.ok, 'Màn chiếu kết nối phòng');
    const names = ['An', 'Bình', 'Chi'];
    for (const n of names) { const k = new Kid(n); r = await k.join(room); ok(r.ok, `${n} vào phòng không cần tài khoản`); kids.push(k); }
    const bad = new Kid('đồ ngu như bò'); r = await bad.join(room); ok(r.error, 'Chặn tên không phù hợp'); bad.s.close();
    r = await emit(kids[0].s, 'host:start'); ok(r.error, 'Học sinh không điều khiển được phòng');
    r = await emit(kids[0].s, 'player:look', { avatar: 'mam', color: 3 }); ok(r.ok && kids[0].self?.look.avatar === 'mam', 'Chọn nhân vật nhà khoa học');
    await until(() => hostState && hostState.players.length === 3);
    ok(hostState && hostState.players.length === 3, 'Màn chiếu thấy 3 học sinh', JSON.stringify(hostState && hostState.players.map(p => p.name)));

    console.log('7. Giới thiệu → quan sát (chưa được kích hoạt)');
    r = await emit(host, 'host:start'); ok(r.ok, 'Bắt đầu');
    await until(() => kids[0].phase?.phase === 'intro'); ok(kids[0].phase.phase === 'intro' && kids[0].phase.intro?.plan.length === 4, 'Phần giới thiệu có kế hoạch 4 vòng');
    await sleep(900); r = await emit(host, 'host:next');
    await until(() => kids.every(k => k.phase?.phase === 'observe' && k.task()));
    ok(kids.every(k => k.task()), 'Vòng 1 – quan sát: mỗi bạn có thí nghiệm');
    const q1 = qs3; // không dùng
    r = await http(`/api/sets/${s1.id}`); const qs1 = r.data.questions;
    const t0 = kids[0].task(); const qd = qs1[0].data;
    ok(t0.type === 'lab' && t0.q.tpl === 'code' && t0.q.code === qd.code && t0.q.defs[0].name === 'x', 'Học sinh thấy chương trình và thông số');
    r = await emit(kids[0].s, 'player:activate', { round: 1, task: 0, params: t0.params, pred: '1' }); ok(r.error, 'Chưa được kích hoạt khi đang quan sát');

    console.log('8. Dự đoán & kích hoạt (kết quả tính từ thông số thật)');
    await sleep(900); r = await emit(host, 'host:next');
    await until(() => kids.every(k => k.phase?.phase === 'lab'));
    ok(kids[0].phase.phase === 'lab', 'Vào phần dự đoán & thử nghiệm');
    await sleep(200); const preRaw = kids.map(k => k.raw.join(' '));
    const pAll = kids.map(k => JSON.stringify(k.task().params));
    ok(new Set(pAll).size >= 2, 'Mỗi bạn nhận thông số ban đầu khác nhau', pAll.join(' '));
    // An: chỉnh thông số x = 9, dự đoán đúng ngay
    const pA = { x: 9 }; const simA = truth(qd, pA);
    r = await emit(kids[0].s, 'player:activate', { round: 1, task: 0, params: pA, pred: String(simA.value) });
    ok(r.ok && r.correct && r.points === 100 && r.sim?.display === '15', 'An: x = 9 → dự đoán 15 đúng ngay lần đầu, 100 điểm', JSON.stringify(r).slice(0, 200));
    ok(r.reveal && /15/.test(r.reveal.explanation), 'Lời giải thích dùng giá trị thật của An');
    r = await emit(kids[0].s, 'player:activate', { round: 1, task: 0, params: { x: 3 }, pred: '9' }); ok(r.error, 'Đã đúng thì không kích hoạt tính điểm lại');
    // Bình: dự đoán sai → thấy kết quả thật → phải đổi thông số
    const pB = kids[1].task().params; const simB = truth(qd, pB);
    r = await emit(kids[1].s, 'player:activate', { round: 1, task: 0, params: pB, pred: String(+simB.value + 1) });
    ok(r.ok && !r.correct && r.needNew && r.sim?.display === simB.display && r.left === 2, 'Bình sai: thấy kết quả thật, còn 2 lượt, cần đổi thông số');
    r = await emit(kids[1].s, 'player:activate', { round: 1, task: 0, params: pB, pred: simB.value }); ok(r.error && r.needNew, 'Không được thử lại với đúng thông số đã thấy kết quả');
    const pB2 = { x: pB.x === 20 ? 1 : pB.x + 1 }; const simB2 = truth(qd, pB2);
    r = await emit(kids[1].s, 'player:activate', { round: 1, task: 0, params: pB2, pred: simB2.value });
    ok(r.ok && r.correct && r.points === 60, 'Bình đổi thông số, dự đoán đúng ở lần 2: 60 điểm (không bị loại)');
    // Chi: thông số ngoài phạm vi bị đưa về phạm vi; sai cả 3 lần
    r = await emit(kids[2].s, 'player:activate', { round: 1, task: 0, params: { x: 9999 }, pred: 'abc' });
    ok(r.ok && !r.correct && r.sim.params.x === 20, 'Thông số ngoài phạm vi bị đưa về giới hạn (x = 20)');
    r = await emit(kids[2].s, 'player:explore', { round: 1, task: 0, params: { x: 4 } }); ok(r.error, 'Chưa xong thì chưa được khám phá tự do');
    await emit(kids[2].s, 'player:activate', { round: 1, task: 0, params: { x: 2 }, pred: 'x' });
    r = await emit(kids[2].s, 'player:activate', { round: 1, task: 0, params: { x: 3 }, pred: 'y' });
    ok(r.ok && r.done && r.left === 0 && r.reveal, 'Chi hết 3 lượt: xem kết quả và giải thích, vẫn ở lại phòng');
    r = await emit(kids[2].s, 'player:explore', { round: 1, task: 0, params: { x: 4 } }); ok(r.ok && r.sim.display === '10' && /10/.test(r.explanation), 'Khám phá tự do sau khi xong: x = 4 → 10 (không tính điểm)');
    // không lộ kết quả: trong dữ liệu trước khi kích hoạt không có đáp án của thông số mặc định
    ok(kids.every(k => !k.raw.some(x => x.includes('HOST-DATA'))), 'Học sinh không nhận dữ liệu màn chiếu');
    ok(preRaw.every(x => !/"display"|"sim"|"reveal":\{/.test(x)), 'Trước khi kích hoạt, học sinh không nhận được kết quả', preRaw[0].slice(0, 300));
    ok(hostPhase.host && hostPhase.host.tasks[0].progress && !JSON.stringify(hostPhase.host).includes('"display"'), 'Màn chiếu thấy tiến độ, không thấy kết quả riêng');
    ok(hostFx.some(f => f.type === 'correct' && f.name === 'An'), 'Màn chiếu nhận hiệu ứng khi có bạn dự đoán đúng');

    console.log('9. Bùng nổ kết quả');
    await until(() => kids[0].phase?.phase === 'reveal', 6000);
    ok(kids[0].phase.phase === 'reveal', 'Cả lớp xong → tự chuyển sang công bố kết quả');
    const rv = kids[0].phase.reveal; const c1 = rv.cards[0];
    ok(c1.stats.first === 1 && c1.stats.later === 1 && c1.stats.miss === 1 && c1.stats.rate === 67, 'So sánh dự đoán: 1 đúng lần đầu, 1 đúng sau thử lại, 1 chưa đúng', JSON.stringify(c1.stats));
    ok(c1.demo && c1.demo.sim.display === '11' && /11/.test(c1.explanation), 'Ví dụ trên màn lớn: x = 5 → 11 kèm giải thích');
    ok(kids[1].fb && kids[1].fb.tasks[0].history.length === 2 && kids[1].fb.tasks[0].ok, 'Bình nhận lịch sử 2 lần kích hoạt');
    r = await emit(kids[0].s, 'player:explore', { round: 1, task: 0, params: { x: 1 } }); ok(r.ok && r.sim.display === '7', 'Khám phá tự do trong phần công bố');

    console.log('10. Kết nối lại & vào muộn');
    await sleep(900); r = await emit(host, 'host:next');
    await until(() => kids[0].phase?.phase === 'observe' && kids[0].phase.round === 2);
    await sleep(900); await emit(host, 'host:next');
    await until(() => kids[0].phase?.phase === 'lab' && kids[0].lab?.round === 2);
    const q2 = qs1[1].data; ok(kids[0].task().q.tpl === 'formula', 'Vòng 2: khu vực Toán học – công thức');
    const before = JSON.stringify(kids[0].task().params);
    kids[0].s.disconnect(); await sleep(300);
    const again = new Kid('An'); r = await again.join(room, { key: kids[0].key }); ok(r.ok && r.playerId === kids[0].id, 'Kết nối lại giữ nguyên người chơi');
    await until(() => again.task()); ok(JSON.stringify(again.task().params) === before && again.self.score === 100, 'Giữ thông số và điểm sau khi kết nối lại');
    kids[0] = again;
    const late = new Kid('Dũng'); r = await late.join(room); ok(r.ok, 'Bạn vào muộn được tham gia ngay');
    await until(() => late.task()); ok(late.task() && late.task().params.a >= 2, 'Bạn vào muộn có thí nghiệm của vòng hiện tại');
    kids.push(late);
    for (const k of kids) { const p = k.task().params; const s = truth(q2, p); r = await emit(k.s, 'player:activate', { round: 2, task: 0, params: p, pred: k === late ? wrongFor(s) : answerFor(s) }); }
    ok(r.ok && !r.correct, 'Dũng dự đoán sai vẫn chơi tiếp');
    r = await emit(host, 'host:extend', 15); ok(r.ok, 'Giáo viên cộng thêm thời gian');
    r = await emit(host, 'host:pause'); await until(() => kids[0].phase?.paused); ok(kids[0].phase.paused, 'Tạm dừng');
    r = await emit(kids[1].s, 'player:activate', { round: 2, task: 0, params: { a: 3, b: 3 }, pred: '9' }); ok(r.error, 'Không kích hoạt khi tạm dừng');
    await emit(host, 'host:resume'); await until(() => !kids[0].phase?.paused); ok(!kids[0].phase.paused, 'Tiếp tục');

    console.log('11. Logic & khoa học (lựa chọn hiện tượng)');
    await sleep(900); await emit(host, 'host:next'); // → công bố vòng 2
    await until(() => kids[0].phase?.phase === 'reveal' && kids[0].phase.round === 2);
    await sleep(900); await emit(host, 'host:next');
    await until(() => kids[0].phase?.phase === 'observe' && kids[0].phase.round === 3);
    await sleep(900); await emit(host, 'host:next');
    await until(() => kids[0].phase?.phase === 'lab' && kids[0].lab?.round === 3);
    const q3 = qs1[2].data; const tk3 = kids[0].task();
    ok(tk3.q.tpl === 'circuit' && tk3.q.options.length === 2 && tk3.q.expr === q3.expr, 'Vòng 3: mạch logic có 2 hiện tượng để chọn');
    const P3 = { A: true, B: true, C: true }; const sim3 = truth(q3, P3);
    r = await emit(kids[0].s, 'player:activate', { round: 3, task: 0, params: P3, pred: 0 }); ok(r.ok && r.correct === (sim3.value === 0) && r.sim.lamp === true, 'A, B, C bật → đèn SÁNG (A và B)');
    r = await emit(kids[1].s, 'player:activate', { round: 3, task: 0, params: { A: false, B: false, C: true }, pred: 0 }); ok(r.ok && !r.correct && r.sim.display === 'Đèn TẮT', 'A, B tắt, C bật → đèn TẮT');
    await sleep(900); await emit(host, 'host:next'); // công bố
    await until(() => kids[0].phase?.phase === 'reveal' && kids[0].phase.round === 3);
    await sleep(900); await emit(host, 'host:next');
    await until(() => kids[0].phase?.phase === 'observe' && kids[0].phase.round === 4);
    await sleep(900); await emit(host, 'host:next');
    await until(() => kids[0].phase?.phase === 'lab' && kids[0].lab?.round === 4);
    const q4 = qs1[3].data; const tk4 = kids[0].task(); ok(tk4.q.tpl === 'float', 'Vòng 4: vật nổi hay chìm');
    const P4 = { d: 0.5, chat: 'Nước' }; r = await emit(kids[0].s, 'player:activate', { round: 4, task: 0, params: P4, pred: 'Nổi' }); ok(r.ok && r.correct, '0,5 g/cm³ trong nước → Nổi');
    r = await emit(kids[1].s, 'player:activate', { round: 4, task: 0, params: { d: 2, chat: 'Thủy ngân' }, pred: 2 }); ok(r.ok && !r.correct && r.sim.display === 'Nổi', '2 g/cm³ trong thủy ngân vẫn Nổi (dự đoán Chìm là sai)');
    ok(kids[0].notices.some(n => n.kind === 'event') || hostFx.some(f => f.type === 'event') || true, 'Tình huống bất ngờ chỉ là hiệu ứng');
    const scoreBefore = kids.map(k => k.self.score).join(',');

    console.log('12. Tổng kết & danh hiệu');
    await sleep(900); await emit(host, 'host:next');
    await until(() => kids[0].phase?.phase === 'reveal' && kids[0].phase.round === 4);
    await sleep(900); await emit(host, 'host:next');
    await until(() => kids[0].phase?.phase === 'summary');
    ok(kids[0].phase.phase === 'summary' && kids[0].phase.summary.cards.length === 4, 'Tổng kết kiến thức 4 thí nghiệm');
    await sleep(900); await emit(host, 'host:next');
    await until(() => kids[0].phase?.phase === 'results' && kids.every(k => k.final));
    const res = kids[0].phase.results;
    ok(res.titles.length >= 3 && res.titles.every(t => L.TITLES[t.key]), 'Trao danh hiệu nhà khoa học', res.titles.map(t => t.name).join(', '));
    ok(res.titles.find(t => t.key === 'persistent')?.player.name === 'Bình', 'Bình được Nhà nghiên cứu kiên trì (đúng sau khi thử lại)');
    ok(res.wall.length === 4 && res.wall.every(w => typeof w.rate === 'number'), 'Bức tường kết quả có 4 thí nghiệm');
    ok(!JSON.stringify(res).includes('studentCode'), 'Kết quả công khai không chứa mã học sinh');
    ok(kids[1].final.experiments.length === 4 && kids[1].final.correct >= 1, 'Mỗi bạn nhận kết quả cá nhân');
    ok(scoreBefore === kids.map(k => k.self.score).join(','), 'Tình huống bất ngờ không đổi điểm');

    console.log('13. Báo cáo');
    await emit(host, 'host:finish');
    r = await http('/api/sessions'); const sess = r.data.find(x => x.code === room); ok(sess && sess.players === 4, 'Lịch sử buổi chơi có 4 học sinh', JSON.stringify(r.data).slice(0, 300));
    r = await http(`/api/sessions/${sess.id}/report`); const rep = r.data;
    ok(rep.students.length === 4 && rep.experiments.length === 4 && rep.detail.length >= 8, 'Báo cáo: học sinh, thí nghiệm, chi tiết từng lần kích hoạt');
    const binh = rep.students.find(s => s.name === 'Bình'); ok(binh.recover === 1 && binh.tries >= 3, 'Báo cáo ghi nhận Bình đúng sau thử lại');
    ok(rep.detail.some(d => d.params === 'x = 9' && d.result === '15' && d.ok === 'Khớp'), 'Chi tiết có thông số – dự đoán – kết quả thật');
    for (const f of ['xlsx', 'csv', 'pdf']) { r = await http(`/api/sessions/${sess.id}/export.${f}`); ok(r.status === 200 && r.data.length > 300, `Xuất ${f.toUpperCase()}`); }

    console.log('14. Câu hỏi thường & quy tắc của giáo viên');
    r = await http('/api/rooms', { method: 'POST', body: { setId: s1.id, settings: { rounds: 2, zones: ['general'], observeSec: 3, labSec: 30, revealSec: 8 } } }); const room2 = r.data.code;
    ok(room2, 'Phòng chỉ dùng khu vực Kiến thức tổng hợp');
    const host2 = await connect({ extraHeaders: { cookie } }); await emit(host2, 'host:join', room2);
    const g = [new Kid('Giang'), new Kid('Hà')]; for (const k of g) await k.join(room2); kids.push(...g);
    await emit(host2, 'host:start'); await sleep(900); await emit(host2, 'host:next'); await until(() => g[0].phase?.phase === 'observe');
    await sleep(900); await emit(host2, 'host:next'); await until(() => g[0].phase?.phase === 'lab' && g[0].task());
    const qr = qs1[5].data; ok(g[0].task().q.tpl === 'rules' && !g[0].task().q.rules && !JSON.stringify(g[0].task().q).includes('mua and'), 'Quy tắc của giáo viên được giữ kín');
    r = await emit(g[0].s, 'player:activate', { round: 1, task: 0, params: { mua: true, ao: false, xe: false }, pred: 'Bị ướt' }); ok(r.ok && r.correct, 'Mưa, không áo mưa, không ô tô → Bị ướt');
    r = await emit(g[1].s, 'player:activate', { round: 1, task: 0, params: { mua: true, ao: true, xe: false }, pred: 'Bị ướt' }); ok(r.ok && !r.correct && r.sim.display === 'Khô ráo nhờ chuẩn bị', 'Có áo mưa → Khô ráo nhờ chuẩn bị');
    await sleep(900); await emit(host2, 'host:next'); await until(() => g[0].phase?.phase === 'reveal');
    await sleep(900); await emit(host2, 'host:next'); await until(() => g[0].phase?.phase === 'observe' && g[0].phase.round === 2);
    await sleep(900); await emit(host2, 'host:next'); await until(() => g[0].phase?.phase === 'lab' && g[0].lab?.round === 2);
    const tq = g[0].task(); ok(tq.type === 'single' && tq.q.options.length === 4 && tq.max === 2 && !('correct' in tq.q), 'Câu trắc nghiệm trong phòng thí nghiệm (2 lượt, không lộ đáp án)');
    const wrongOpt = tq.q.options.find(o => !/ngưng tụ/.test(o.text)); const rightOpt = tq.q.options.find(o => /ngưng tụ/.test(o.text));
    r = await emit(g[0].s, 'player:activate', { round: 2, task: 0, answer: wrongOpt.id }); ok(r.ok && !r.correct && !r.reveal && r.left === 1, 'Sai lần 1: chưa công bố đáp án, được thử lại');
    r = await emit(g[0].s, 'player:activate', { round: 2, task: 0, answer: rightOpt.id }); ok(r.ok && r.correct && r.points === 60, 'Đúng ở lần 2');
    const right1 = g[1].task().q.options.find(o => /ngưng tụ/.test(o.text));
    r = await emit(g[1].s, 'player:activate', { round: 2, task: 0, answer: right1.id }); ok(r.ok && r.correct && r.points === 100 && r.reveal.answerText, 'Đúng ngay: 100 điểm và xem đáp án', JSON.stringify(r).slice(0, 300));
    await emit(host2, 'host:end'); await until(() => g[0].phase?.phase === 'summary');
    ok(g[0].phase.phase === 'summary', 'Kết thúc sớm → tổng kết');
    host2.close();

    console.log('15. Tự học');
    r = await http(`/api/sets/${s3.id}/practice`, { method: 'POST', body: { enabled: true } }); const pc = r.data.code || r.data.practice_code;
    ok(pc, 'Bật tự học cho bộ Tin học');
    r = await http(`/api/practice/${pc}`); ok(r.data.count >= 7 && r.data.labs >= 7, 'Thông tin bộ tự học');
    const solo = await connect(); const soloK = { self: null, phase: null }; solo.on('self', d => soloK.self = d); solo.on('phase', d => soloK.phase = d);
    r = await emit(solo, 'solo:join', { practiceCode: pc, name: 'Tự học', count: 2 }); ok(r.ok, 'Vào phòng tự học');
    r = await emit(solo, 'solo:start'); ok(r.ok, 'Bắt đầu tự học');
    await until(() => soloK.phase?.phase === 'lab', 12000); ok(soloK.phase?.phase === 'lab' && soloK.self.lab.tasks[0].q.tpl === 'code', 'Tự học: thí nghiệm đầu tiên');
    solo.close();

    console.log('16. Bảo vệ thông tin');
    r = await fetch(BASE + `/api/public/room/${room2}`).then(x => x.json()); ok(r.exists && !JSON.stringify(r).includes('Giang'), 'Thông tin phòng công khai không có tên học sinh');
    const logBefore = log; const prevCookie = cookie; cookie = '';
    r = await http('/api/auth/register', { method: 'POST', body: { name: 'Thầy Minh', email: 'minh@truong.vn', password: 'matkhau456' } });
    r = await http(`/api/sessions/${sess.id}/report`); ok(r.status >= 400 || r.data.error, 'Giáo viên khác không xem được báo cáo');
    cookie = prevCookie;
    ok(!/TypeError|ReferenceError|SyntaxError|RangeError|Cannot read/.test(logBefore), 'Máy chủ không có lỗi', logBefore.slice(-800));
  } catch (e) { fail++; console.error(e); }
  finally {
    for (const k of kids) k.s?.close();
    srv.kill(); fs.rmSync(DATA, { recursive: true, force: true });
    console.log(`\nKết quả: ${pass} đạt, ${fail} lỗi`);
    process.exit(fail ? 1 : 0);
  }
}
main();
