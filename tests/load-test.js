// Kiểm thử tải: 1 giáo viên + N học sinh mô phỏng chơi trọn Phòng Thí Nghiệm Điên Rồ qua HTTP và Socket.IO thật.
// Mỗi học sinh mô phỏng chỉnh thông số, dự đoán (đúng/sai tùy may mắn), kích hoạt cỗ máy, thử lại với thông số mới khi sai,
// một số bạn rớt mạng và kết nối lại. Kiểm tra: không lộ lời giải trước khi kiểm chứng, công bố sau mỗi vòng,
// kết quả cá nhân cuối buổi, danh hiệu và độ trễ.
// Chỉ dùng cho kiểm thử – các phòng chơi thực tế không bao giờ có học sinh ảo.
// Cách dùng: node tests/load-test.js [URL] [số học sinh]   (mặc định http://localhost:3000, 45)
// Biến môi trường: ROUNDS=4 OBSERVE_SEC=5 LAB_SEC=30 REVEAL_SEC=10 SMART=0.55
'use strict';
const { io } = require('socket.io-client');

const BASE = process.argv[2] || process.env.TEST_URL || 'http://localhost:3000';
const N = +(process.argv[3] || process.env.PLAYERS || 45);
const ROUNDS = +(process.env.ROUNDS || 4), OBSERVE_SEC = +(process.env.OBSERVE_SEC || 5), LAB_SEC = +(process.env.LAB_SEC || 30), REVEAL_SEC = +(process.env.REVEAL_SEC || 10);
const SMART = +(process.env.SMART || 0.55);
const AGENT = process.env.HTTPS_AGENT ? require(process.env.HTTPS_AGENT) : null;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const lat = { act: [], join: [] };
const stats = { acts: 0, correct: 0, wrong: 0, retries: 0, errors: [], reconnects: 0, phases: {}, finals: 0, feedbacks: 0, actErr: {}, leakChecks: 0, other: 0 };
let L = null; let QS = [];
let cookie = '';
async function http(path, opts = {}) {
  const r = await fetch(BASE + path, { method: opts.method || 'GET', headers: { 'Content-Type': 'application/json', cookie }, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const ct = r.headers.get('content-type') || '';
  const data = ct.includes('json') ? await r.json() : await r.arrayBuffer();
  if (!r.ok) throw new Error(`${path}: ${data.error || r.status}`);
  return { status: r.status, data };
}
const sock = (extra = {}) => io(BASE, { transports: ['websocket'], forceNew: true, ...(AGENT ? { agent: AGENT } : {}), ...extra });
const emit = (s, ev, d) => new Promise(res => { const t = setTimeout(() => res({ error: 'timeout' }), 15000); s.emit(ev, d, (r) => { clearTimeout(t); res(r || {}); }); });
const errOf = (k, r) => { if (r && r.error) { const key = `${k}: ${r.error}`; stats.actErr[key] = (stats.actErr[key] || 0) + 1; } };
// đáp án đúng / sai theo kết quả mô phỏng (học sinh ảo được “nhìn trộm” dữ liệu gốc – chỉ trong kiểm thử)
const rightPred = (sim) => sim.kind === 'number' ? String(sim.value).replace('.', ',') : sim.value;
const wrongPred = (sim) => sim.kind === 'choice' ? (sim.value + 1) % sim.options.length : sim.kind === 'number' ? String(sim.value + 7) : sim.kind === 'list' ? sim.value.slice().reverse() : 'không biết';

class Bot {
  constructor(i, code) { this.i = i; this.code = code; this.s = null; this.key = null; this.self = null; this.phase = null; this.final = null; this.busy = new Set(); }
  attach() {
    this.s = sock();
    this.s.on('self', d => { this.self = d; this.check(d); this.onSelf(); });
    this.s.on('phase', d => { this.phase = d; if (this.i === 0) stats.phases[d.phase] = (stats.phases[d.phase] || 0) + 1; if (d.host) stats.errors.push('học sinh nhận được dữ liệu của màn trình chiếu'); this.onSelf(); });
    this.s.on('feedback', d => { stats.feedbacks++; if (!d.tasks?.length || d.tasks.some(t => !('explanation' in t))) stats.errors.push('công bố thiếu giải thích'); });
    this.s.on('final', d => { this.final = d; stats.finals++; });
    this.s.on('kicked', d => stats.errors.push('bị mời ra: ' + d.reason));
  }
  // khi vòng chưa kiểm chứng, học sinh chưa xong không được nhận lời giải
  check(d) {
    const lab = d.lab; if (!lab || lab.closed) return;
    for (const t of lab.tasks || []) { if (t.done) continue; stats.leakChecks++; if (t.reveal) stats.errors.push('lộ lời giải trước khi kiểm chứng'); if (t.q && ('explanation' in t.q || 'rules' in t.q || 'correct' in t.q)) stats.errors.push('lộ quy tắc / đáp án trong đề'); }
  }
  async join(name) {
    this.attach(); const t0 = Date.now();
    const r = await emit(this.s, 'player:join', { code: this.code, name, look: { avatar: pick(L.AVATAR_KEYS), color: this.i % 8 } });
    lat.join.push(Date.now() - t0);
    if (r.error) throw new Error('join: ' + r.error);
    this.key = r.key;
  }
  onSelf() {
    const lab = this.self?.lab; if (!lab || lab.phase !== 'lab' || lab.closed || this.phase?.phase !== 'lab') return;
    for (const t of lab.tasks || []) {
      const k = `${lab.round}.${t.i}`; if (t.done || this.busy.has(k) || (t.tries?.length || 0) >= t.max) continue;
      this.busy.add(k); this.play(lab.round, t).finally(() => this.busy.delete(k));
    }
  }
  source(t) { return QS.find(q => (q.data.text || '') === (t.q?.text || '') && q.type === t.type); }
  async play(round, t) {
    await sleep(1500 + Math.random() * LAB_SEC * 450);
    const cur = this.self?.lab; if (!cur || cur.round !== round || cur.closed || this.phase?.phase !== 'lab') return;
    const tt = cur.tasks.find(x => x.i === t.i); if (!tt || tt.done || tt.tries.length >= tt.max) return;
    const q = this.source(tt); if (!q) { stats.errors.push('không tìm thấy đề gốc: ' + (tt.q?.text || '').slice(0, 40)); return; }
    let payload;
    if (q.type === 'lab') {
      let params = tt.params;
      // thử lại hoặc tò mò: đổi thông số (thông số đã xem kết quả thì phải đổi)
      if (tt.tries.length || (tt.adjustable && Math.random() < 0.5)) params = L.initialParams(q.data, Math.floor(Math.random() * 1e9), true);
      if (tt.tries.some(x => JSON.stringify(x.params) === JSON.stringify(params))) params = L.initialParams(q.data, Math.floor(Math.random() * 1e9) + 7, true);
      const sim = L.simulate(q.data, L.cleanParams(q.data, params));
      const right = Math.random() < SMART + tt.tries.length * 0.2;
      payload = { round, task: t.i, params, pred: right ? rightPred(sim) : wrongPred(sim) };
      payload._right = right;
    } else {
      stats.other++; const o = tt.q.options; payload = { round, task: t.i, answer: o ? (tt.q.selectCount > 1 ? [o[0].id] : o[0].id) : tt.type === 'truefalse' ? true : 'đáp án' };
    }
    const right = payload._right; delete payload._right;
    const t0 = Date.now(); const r = await emit(this.s, 'player:activate', payload); lat.act.push(Date.now() - t0);
    if (r.error) { errOf('activate', r); return; }
    stats.acts++; if (tt.tries.length) stats.retries++;
    if (r.correct) stats.correct++; else stats.wrong++;
    if (q.type === 'lab' && right === true && !r.correct) stats.errors.push('dự đoán đúng bị chấm sai: ' + q.data.tpl);
    if (q.type === 'lab' && right === false && r.correct) stats.errors.push('dự đoán sai lại được chấm đúng: ' + q.data.tpl);
    if (!r.sim && q.type === 'lab') stats.errors.push('kích hoạt không trả về kết quả mô phỏng');
    if (Math.random() < 0.04) await this.reconnect();
  }
  async reconnect() {
    this.s.disconnect(); await sleep(800 + Math.random() * 1500); this.attach();
    const rj = await emit(this.s, 'player:join', { code: this.code, key: this.key }); if (rj.error) stats.errors.push('kết nối lại thất bại: ' + rj.error); else stats.reconnects++;
  }
}
const BOTS = [];

const pct = (a, p) => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
async function main() {
  L = await import('../public/js/shared/lab.mjs');
  console.log(`Kiểm thử tải ${BASE} với ${N} học sinh, ${ROUNDS} vòng (quan sát ${OBSERVE_SEC}s + thí nghiệm ${LAB_SEC}s + kiểm chứng ${REVEAL_SEC}s)`);
  const email = `tai${Date.now()}@kiemthu.vn`;
  await http('/api/auth/register', { method: 'POST', body: { email, name: 'Giáo viên kiểm thử', password: 'kiemthu123' } });
  const sets = (await http('/api/sets')).data; const set = sets.find(s => /6 khu vực/.test(s.title)) || sets[0];
  QS = (await http(`/api/sets/${set.id}`)).data.questions;
  const room = (await http('/api/rooms', { method: 'POST', body: { setId: set.id, settings: { rounds: ROUNDS, observeSec: OBSERVE_SEC, labSec: LAB_SEC, revealSec: REVEAL_SEC, className: 'Tải' } } })).data;
  console.log('Phòng', room.code, '–', set.title);
  const host = sock({ extraHeaders: { cookie } }); let hst = null, hph = null;
  host.on('state', s => { hst = s; });
  host.on('phase', p => { hph = p; hph._t = Date.now(); });
  await new Promise(r => host.on('connect', r)); const hj = await emit(host, 'host:join', room.code); if (hj.error) throw new Error(hj.error);
  const t0 = Date.now();
  await Promise.all([...Array(N)].map(async (_, i) => { await sleep(Math.random() * 4000); const b = new Bot(i, room.code); BOTS.push(b); try { await b.join('HS ' + (i + 1)); } catch (e) { stats.errors.push(e.message); } }));
  console.log(`${BOTS.length} học sinh vào phòng sau ${((Date.now() - t0) / 1000).toFixed(1)}s; màn chiếu thấy ${hst?.players.length}`);
  await sleep(800);
  const st = await emit(host, 'host:start'); if (st.error) throw new Error(st.error);
  await sleep(1500); await emit(host, 'host:next');
  const tStart = Date.now(); let progressMax = 0;
  while (!['results', 'ended'].includes(hph?.phase) && Date.now() - tStart < (ROUNDS * (OBSERVE_SEC + LAB_SEC * 1.4 + REVEAL_SEC + 5) + 90) * 1000) {
    await sleep(1000);
    const pr = hst?.round_?.tasks?.[0]?.progress; if (pr) progressMax = Math.max(progressMax, pr.tried || 0);
    if (hph?.phase === 'summary' && Date.now() - hph._t > 4000) await emit(host, 'host:next');
  }
  await sleep(3000);
  const mem = (await http('/health')).data;
  console.log('\nKẾT QUẢ');
  console.log(' Các pha (học sinh 1 thấy):', JSON.stringify(stats.phases));
  console.log(` Lần kích hoạt: ${stats.acts} (khớp ${stats.correct}, khác ${stats.wrong}, thử lại ${stats.retries}, câu hỏi thường ${stats.other}); kết nối lại ${stats.reconnects}; kiểm tra lộ lời giải ${stats.leakChecks} lần`);
  console.log(` Màn chiếu thấy tối đa ${progressMax}/${N} bạn đã thử trong một vòng; công bố nhận được: ${stats.feedbacks}; kết quả cuối: ${stats.finals}/${N}`);
  console.log(` Độ trễ kích hoạt: trung vị ${pct(lat.act, 0.5)}ms p95 ${pct(lat.act, 0.95)}ms tối đa ${Math.max(0, ...lat.act)}ms; vào phòng p95 ${pct(lat.join, 0.95)}ms`);
  console.log(' Tỉ lệ cả lớp:', hph?.results?.rate, '% –', hph?.results?.classTitle);
  console.log(' Danh hiệu:', JSON.stringify((hph?.results?.titles || []).map(t => `${t.name}: ${t.player?.name}`)));
  console.log(' Máy chủ:', JSON.stringify(mem));
  if (Object.keys(stats.actErr).length) console.log(' Lỗi thao tác (đúng luật sẽ bị chặn):', JSON.stringify(stats.actErr));
  const errs = [...new Set(stats.errors)];
  const okAll = !errs.length && stats.finals === N && stats.feedbacks >= N * ROUNDS * 0.9 && (hph?.results?.titles?.length || 0) >= 3 && stats.correct > 0 && pct(lat.act, 0.95) < 1500;
  console.log(errs.length ? ' LỖI: ' + errs.slice(0, 10).join(' | ') : ' Không có lỗi.');
  console.log(okAll ? '\nĐẠT' : '\nCHƯA ĐẠT');
  for (const b of BOTS) b.s?.disconnect(); host.disconnect();
  process.exit(okAll ? 0 : 1);
}
main().catch(e => { console.error(e); process.exit(1); });
