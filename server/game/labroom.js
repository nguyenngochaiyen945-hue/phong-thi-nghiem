// Phòng chơi PHÒNG THÍ NGHIỆM ĐIÊN RỒ – CHUYỆN GÌ SẼ XẢY RA?
// Nhịp chơi: giới thiệu → (quan sát → dự đoán & thử nghiệm → bùng nổ kết quả) × N vòng → tổng kết kiến thức → trao danh hiệu.
// Mỗi học sinh làm thí nghiệm của riêng mình: chỉnh thông số, dự đoán, kéo cần gạt kích hoạt. Máy chủ TÍNH kết quả thật
// từ thông số + quy tắc của giáo viên (lab.mjs) rồi so với dự đoán. Sai không bị loại: được thử lại với thông số mới.
// Tình huống bất ngờ chỉ là hiệu ứng giải trí, không bao giờ đổi kết quả hay điểm.
'use strict';
const crypto = require('crypto');
const { db } = require('../db');
const L = require('../../public/js/shared/lab.mjs');
const Q = require('../questions');
const { sanitizeLook, DEFAULT_SETTINGS } = require('./catalog');

const now = () => Date.now();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r2 = (v) => Math.round(v * 100) / 100;
const GRACE_MS = 1500;
const hasBad = (s) => L.hasBadWords(s);

const stmt = {
  insPlayer: db.prepare(`INSERT INTO session_players (session_id, player_key, name, student_code, hero, team, joined_at) VALUES (?,?,?,?,?,?,?)`),
  updPlayer: db.prepare(`UPDATE session_players SET name=?, hero=?, team=?, knowledge=?, correct=?, wrong=?, answered=?, total_time_ms=?, best_streak=?, coins=?, popped=?, gold=?, energy=?, race_detail=? WHERE id=?`),
  delPlayer: db.prepare(`DELETE FROM session_players WHERE id=?`),
  insAnswer: db.prepare(`INSERT OR REPLACE INTO answers (session_id, player_id, q_index, question_id, round, answer, ratio, is_correct, points, speed_bonus, time_ms, needs_grading, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`),
  sessStatus: db.prepare(`UPDATE game_sessions SET status=?, started_at=COALESCE(started_at, ?), ended_at=?, boss_defeated=? WHERE id=?`),
  sessCase: db.prepare('UPDATE game_sessions SET case_info=? WHERE id=?'),
};

// câu hỏi dùng được trong trò chơi (thí nghiệm hợp lệ + các dạng tự chấm)
function usableQuestions(questions, zones) {
  const list = []; const skipped = [];
  questions.forEach((q, i) => {
    if (!Q.TYPES[q.type]) { skipped.push({ index: i + 1, type: q.type, reason: 'Dạng câu hỏi chưa dùng được trong phòng thí nghiệm' }); return; }
    if (q.type === 'lab') { const errs = L.validateLab(q.data).filter(e => !e.startsWith('Lưu ý')); if (errs.length) { skipped.push({ index: i + 1, type: q.type, reason: errs[0] }); return; } }
    if (zones && zones.length && !zones.includes(q.data.zone || 'general')) { skipped.push({ index: i + 1, type: q.type, reason: 'Khu vực không được chọn cho phòng này' }); return; }
    list.push(i);
  });
  return { list, skipped };
}
// kế hoạch các vòng: lần lượt theo thứ tự giáo viên sắp xếp; tình huống bất ngờ rải ngẫu nhiên
function planRounds(questions, idx, settings, seed) {
  const r = L.rng(seed);
  const rounds = clamp(settings.rounds || L.DEFAULTS.rounds, 1, L.MAX_ROUNDS);
  const per = clamp(settings.perRound || 1, 1, 3);
  const plan = []; let k = 0;
  const evs = L.shuffled(L.EVENT_KEYS, r);
  for (let i = 0; i < rounds; i++) {
    const qis = []; for (let j = 0; j < per && idx.length; j++) { qis.push(idx[k % idx.length]); k++; }
    const zone = qis.length ? (questions[qis[0]].data.zone || 'general') : 'general';
    plan.push({ qis, zone, event: settings.events ? evs[i % evs.length] : null, eventAt: 0.3 + r() * 0.4 });
  }
  return plan;
}

class LabRoom {
  constructor({ io, code, sessionId, teacherId, setTitle, questions, settings, solo = false }) {
    this.io = io; this.code = code; this.sessionId = sessionId; this.teacherId = teacherId; this.setTitle = setTitle; this.solo = solo;
    this.settings = { ...DEFAULT_SETTINGS, ...settings };
    this.questions = questions;
    this.usable = usableQuestions(questions, this.settings.zones).list;
    this.seed = crypto.randomInt(1, 2 ** 31);
    this.rounds = clamp(this.settings.rounds || L.DEFAULTS.rounds, 1, L.MAX_ROUNDS);
    this.plan = planRounds(questions, this.usable, this.settings, this.seed);
    this.players = new Map(); this.byKey = new Map();
    this.phase = 'lobby'; this.phaseAt = now(); this.phaseUntil = 0; this.locked = false; this.paused = false; this.pausedAt = 0; this.pausedRemain = -1;
    this.createdAt = now(); this.lastActivity = now(); this.timer = null; this.timerFn = null; this.timerAt = 0;
    this.round = 0; this.cur = null; this.history = []; this.results = null; this.summary = null;
    this.leaderboardVisible = this.settings.showLeaderboard;
    this.slowTimer = setInterval(() => this.slowTick(), 500); this.slowTimer.unref?.();
  }
  get rid() { return `room:${this.code}`; }
  get hostRoom() { return `host:${this.code}`; }
  dbOn() { return !!this.sessionId; }
  sec(k) { const lim = { observeSec: [3, 30], labSec: [15, 240], revealSec: [8, 60] }[k]; return clamp(+this.settings[k] || L.DEFAULTS[k], lim[0], lim[1]); }
  connectedPlayers() { return [...this.players.values()].filter(p => p.connected); }
  qkey(p, qi) { return `${this.seed}:${p.key}:${qi}`; }

  // ---------------- Người chơi ----------------
  newPlayer({ name, studentCode, look }) {
    const key = crypto.randomBytes(18).toString('base64url');
    let id;
    if (this.dbOn()) id = Number(stmt.insPlayer.run(this.sessionId, key, name, studentCode || '', JSON.stringify(look), -1, now()).lastInsertRowid);
    else id = this.players.size + 1;
    const p = {
      id, key, name, studentCode: studentCode || '', look, socketId: null, connected: false, leftAt: 0, joinedAt: now(),
      score: 0, correct: 0, wrong: 0, first: 0, tries: 0, explores: 0, recover: 0, done: 0, totalTime: 0, streak: 0, bestStreak: 0, items: [], log: [], lastFeedback: null,
    };
    this.players.set(p.id, p); this.byKey.set(key, p);
    return p;
  }
  persist(p) {
    if (!this.dbOn()) return;
    stmt.updPlayer.run(p.name, JSON.stringify(p.look), -1, r2(p.score), p.correct, p.wrong, p.tries, p.totalTime, p.bestStreak, p.first, p.explores, p.recover, p.items.length,
      JSON.stringify({ items: p.items, log: p.log }).slice(0, 12000), p.id);
  }
  persistAll() { if (!this.dbOn()) return; db.exec('BEGIN'); try { for (const p of this.players.values()) this.persist(p); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); console.error(e); } }

  join(socket, { name, studentCode, look, key }) {
    this.lastActivity = now();
    let p = key ? this.byKey.get(key) : null;
    if (!p) {
      if (this.phase === 'ended') return { error: 'Trò chơi đã kết thúc.' };
      if (this.locked) return { error: 'Phòng đã khóa. Hãy nhờ giáo viên mở khóa.' };
      name = String(name || '').replace(/[<>]/g, '').trim().slice(0, 40);
      if (!name) return { error: 'Vui lòng nhập tên hoặc biệt danh.' };
      if (hasBad(name)) return { error: 'Tên có từ ngữ không phù hợp, em đặt tên khác nhé.' };
      if (this.settings.requireStudentCode && !String(studentCode || '').trim()) return { error: 'Vui lòng nhập mã học sinh.' };
      if (this.players.size >= (this.solo ? 1 : 200)) return { error: 'Phòng đã đủ người chơi.' };
      p = this.newPlayer({ name, studentCode: String(studentCode || '').trim().slice(0, 30), look: sanitizeLook(look) });
    }
    if (p.socketId && p.socketId !== socket.id) {
      const old = this.io.sockets.sockets.get(p.socketId);
      if (old) { old.emit('kicked', { reason: 'Em vừa vào từ thiết bị khác.' }); old.leave(this.rid); old.data.playerId = null; }
    }
    p.socketId = socket.id; p.connected = true; p.leftAt = 0;
    socket.join(this.rid); socket.data.room = this.code; socket.data.playerId = p.id;
    this.fx({ type: 'join', id: p.id, name: p.name, avatar: p.look.avatar, color: p.look.color });
    this.pushState(); this.pushRoster(); this.sendSelf(p);
    return { ok: true, key: p.key, playerId: p.id };
  }
  leave(socket) {
    const p = this.players.get(socket.data.playerId);
    if (p && p.socketId === socket.id) { p.connected = false; p.leftAt = now(); this.pushState(); this.maybeAdvance(); }
  }
  kick(id) {
    const p = this.players.get(id); if (!p) return;
    const s = p.socketId && this.io.sockets.sockets.get(p.socketId);
    if (s) { s.emit('kicked', { reason: 'Giáo viên đã mời em rời phòng (có thể do tên chưa phù hợp). Hãy tham gia lại.' }); s.leave(this.rid); s.data.playerId = null; }
    this.players.delete(id); this.byKey.delete(p.key);
    if (this.phase === 'lobby' && this.dbOn()) stmt.delPlayer.run(id);
    this.pushState(); this.pushRoster(); this.maybeAdvance();
  }
  setLook(p, look) {
    if (!['lobby', 'intro'].includes(this.phase)) return { error: 'Chỉ đổi nhân vật khi đang ở phòng chờ.' };
    p.look = sanitizeLook(look); this.persist(p); this.pushState(); this.pushRoster(); this.sendSelf(p);
    return { ok: true };
  }

  // ---------------- Hẹn giờ ----------------
  schedule(ms, fn) { clearTimeout(this.timer); this.timerFn = fn; this.timerAt = now() + ms; this.timer = setTimeout(() => { this.timer = null; if (!this.paused) fn(); }, ms); }
  unschedule() { clearTimeout(this.timer); this.timer = null; this.timerFn = null; this.timerAt = 0; }
  go(phase, ms, fn, extra) {
    this.phase = phase; this.phaseAt = now(); this.phaseUntil = ms ? now() + ms : 0; this.lastActivity = now();
    if (ms) this.schedule(ms, fn); else this.unschedule();
    this.broadcastPhase(extra); this.broadcastSelves(); this.pushState(true);
  }

  // ---------------- Điều khiển của giáo viên ----------------
  start() {
    if (this.phase !== 'lobby') return;
    if (!this.players.size) return { error: 'Chưa có học sinh nào tham gia.' };
    if (!this.usable.length) return { error: 'Bộ câu hỏi chưa có thí nghiệm hoặc câu hỏi dùng được.' };
    if (this.dbOn()) stmt.sessStatus.run('running', now(), null, 0, this.sessionId);
    this.persistAll(); this.saveCase();
    this.go('intro', (this.solo ? 5 : L.DEFAULTS.introSec) * 1000, () => this.startRound(), { intro: { startAt: now() + 300, rounds: this.rounds, plan: this.planPublic() } });
  }
  planPublic() { return this.plan.map(x => ({ zone: x.zone, event: x.event, n: x.qis.length, tpl: x.qis.map(i => this.questions[i].type === 'lab' ? this.questions[i].data.tpl : this.questions[i].type) })); }
  pause() {
    if (this.paused || !['observe', 'lab', 'reveal'].includes(this.phase)) return;
    this.paused = true; this.pausedAt = now(); this.pausedRemain = this.timerAt ? Math.max(0, this.timerAt - now()) : -1; clearTimeout(this.timer);
    this.broadcastPhase(); this.broadcastSelves(); this.pushState(true);
  }
  resume() {
    if (!this.paused) return;
    const dur = now() - this.pausedAt; this.paused = false;
    if (this.phaseUntil) this.phaseUntil += dur;
    if (this.cur) { this.cur.until += dur; if (this.cur.eventTime) this.cur.eventTime += dur; }
    if (this.timerFn && this.pausedRemain >= 0) this.schedule(this.pausedRemain, this.timerFn);
    this.broadcastPhase(); this.broadcastSelves(); this.pushState(true);
  }
  setLock(v) { this.locked = !!v; this.pushState(true); }
  next() {
    if (this.paused) return { error: 'Trò chơi đang tạm dừng.' };
    if (now() - this.phaseAt < 800) return { error: 'Vừa chuyển bước, vui lòng bấm lại sau giây lát.' };
    if (['lobby', 'ended'].includes(this.phase)) return;
    if (this.phase === 'results') return this.finish();
    const fn = this.timerFn; this.unschedule(); if (fn) fn();
  }
  extend(sec) {
    if (!this.phaseUntil || !this.timerFn || this.paused || this.phase !== 'lab') return;
    const ms = (+sec || 15) * 1000; this.phaseUntil += ms; if (this.cur) this.cur.until += ms;
    this.schedule(this.phaseUntil - now(), this.timerFn); this.broadcastPhase(); this.broadcastSelves();
  }
  end() {
    if (['lobby', 'results', 'ended'].includes(this.phase)) return;
    this.paused = false;
    if (this.phase === 'summary') return this.toResults();
    if (this.cur && !this.cur.closed) this.closeRound(true);
    return this.startSummary();
  }
  finish() {
    this.unschedule(); this.phase = 'ended'; this.phaseUntil = 0; this.persistAll();
    if (this.dbOn()) stmt.sessStatus.run('ended', now(), now(), this.results && this.results.rate >= 70 ? 1 : 0, this.sessionId);
    this.broadcastPhase(); this.pushState(true);
  }
  destroy() { clearInterval(this.slowTimer); clearTimeout(this.timer); }

  // ---------------- Vòng thí nghiệm ----------------
  startRound() {
    if (this.round >= this.rounds) return this.startSummary();
    this.round++;
    const plan = this.plan[this.round - 1];
    const t = now();
    this.cur = { round: this.round, zone: plan.zone, event: plan.event, tasks: plan.qis.map(qi => ({ qi })), st: new Map(), start: t, labStart: 0, until: 0, closed: false, eventDone: false, eventTime: 0 };
    const q0 = this.questions[plan.qis[0]];
    const lines = L.MC_LINES.observe;
    this.go('observe', (this.solo ? 4 : this.sec('observeSec')) * 1000, () => this.startLab(),
      { observe: { round: this.round, zone: plan.zone, tpl: q0.type === 'lab' ? q0.data.tpl : q0.type, lead: lines[this.round % lines.length], text: q0.data.text } });
  }
  startLab() {
    const c = this.cur; if (!c || c.closed) return;
    const ms = this.sec('labSec') * 1000 * (c.tasks.length > 1 ? 0.75 + 0.25 * c.tasks.length : 1); const t = now();
    c.labStart = t; c.until = t + ms;
    if (c.event && !this.solo) c.eventTime = t + ms * (this.plan[c.round - 1].eventAt || 0.5);
    const lines = L.MC_LINES.lab;
    this.go('lab', ms + GRACE_MS, () => this.closeRound(), { lab: { round: c.round, zone: c.zone, until: c.until, lead: lines[c.round % lines.length] } });
  }
  // trạng thái thí nghiệm của một học sinh (tạo khi cần; thông số ban đầu riêng cho từng bạn nếu bật “mỗi bạn một thông số”)
  stOf(p) {
    const c = this.cur; if (!c) return null;
    let s = c.st.get(p.id);
    if (!s) {
      s = c.tasks.map((tk, i) => { const q = this.questions[tk.qi];
        const params = q.type === 'lab' ? L.initialParams(q.data, L.hashSeed(this.seed, p.id, tk.qi, c.round, i), this.settings.vary !== false) : null;
        return { params, tries: [], ok: false, points: 0, at: 0, explores: 0, last: null, closed: false, item: null }; });
      c.st.set(p.id, s);
    }
    return s;
  }
  maxTries(q) { return Q.maxTriesOf(q, this.settings.maxTries); }
  taskDone(q, ts) { return ts.ok || ts.tries.length >= this.maxTries(q); }
  // học sinh kích hoạt cỗ máy: gửi dự đoán (+ thông số). Máy chủ tính kết quả thật và so sánh.
  activate(p, { round, task = 0, params, pred, answer } = {}) {
    const c = this.cur;
    if (!c || c.closed || this.phase !== 'lab' || this.paused) return { error: this.phase === 'observe' ? 'Hãy quan sát thêm chút nữa – cần gạt sắp mở!' : 'Chưa đến lúc kích hoạt cỗ máy.' };
    if (round !== c.round) return { error: 'Vòng thí nghiệm đã thay đổi.' };
    const tk = c.tasks[task | 0]; if (!tk) return { error: 'Không có thí nghiệm này.' };
    const t = now(); if (t > c.until + GRACE_MS) return { error: 'Đã hết thời gian.' };
    if (p._lastAct && t - p._lastAct < 400) return { error: 'Thao tác quá nhanh.' };
    p._lastAct = t;
    const q = this.questions[tk.qi]; const d = q.data; const ts = this.stOf(p)[task | 0];
    if (ts.ok) return { error: 'Em đã làm đúng thí nghiệm này rồi!' };
    const max = this.maxTries(q);
    if (ts.tries.length >= max) return { error: 'Em đã dùng hết lượt kích hoạt cho thí nghiệm này.' };
    let ok = false; let sim = null; let rec;
    if (q.type === 'lab') {
      const P = L.cleanParams(d, params || ts.params || {});
      const adj = L.adjustable(d);
      // đã thấy kết quả thật với thông số cũ → lần thử lại phải dùng thông số mới
      if (adj && ts.tries.some(x => x.key === L.paramsKey(P))) return { error: 'Em đã thấy kết quả với thông số này rồi. Hãy đổi thông số rồi thử lại nhé!', needNew: true };
      if (pred === undefined || pred === null || (typeof pred === 'string' && !pred.trim()) || (Array.isArray(pred) && !pred.length)) return { error: 'Em hãy nhập dự đoán trước khi kích hoạt.' };
      if (typeof pred === 'string') { pred = pred.replace(/[<>]/g, '').slice(0, 300); if (hasBad(pred)) return { error: 'Dự đoán có từ ngữ chưa phù hợp.' }; }
      sim = L.simulate(d, P); ok = L.checkPrediction(sim, pred, d);
      rec = { key: L.paramsKey(P), params: P, pred: L.predText(sim, pred), ok, value: sim.display, at: t };
      ts.params = P;
    } else {
      if (answer === undefined || answer === null) return { error: 'Em hãy chọn hoặc nhập câu trả lời.' };
      const gr = Q.grade(q, this.qkey(p, tk.qi), answer); ok = !!gr.correct;
      rec = { pred: Q.describeAnswer ? Q.describeAnswer(q, this.qkey(p, tk.qi), answer) : '', ok, ratio: gr.ratio || 0, at: t };
    }
    ts.tries.push(rec); p.tries++;
    const k = ts.tries.length - 1;
    if (ok) {
      let pts = q.points * (L.TRY_FACTOR[k] ?? 0.3); let speed = 0;
      if (k === 0 && this.settings.speedBonus) speed = L.speedBonus(q.points, (c.until - t) / (c.until - c.labStart));
      ts.ok = true; ts.points = Math.round(pts + speed); ts.at = t;
      p.score += ts.points; p.correct++; if (k === 0) p.first++; else p.recover++;
      p.streak++; p.bestStreak = Math.max(p.bestStreak, p.streak); p.totalTime += t - c.labStart;
      const it = L.ITEM_ORDER.find(x => !p.items.includes(x)); if (it) { p.items.push(it); ts.item = it; }
      this.fx({ type: 'correct', id: p.id, name: p.name, avatar: p.look.avatar, color: p.look.color, tries: ts.tries.length, zone: c.zone });
    } else {
      p.wrong++;
      if (ts.tries.length >= max) p.streak = 0;
      this.fx({ type: 'activate', zone: c.zone });
    }
    const done = this.taskDone(q, ts);
    // kết quả mô phỏng: luôn cho xem khi thí nghiệm có thông số điều chỉnh được (đổi thông số để thử lại);
    // nếu không đổi được thông số / câu hỏi thường thì chỉ công bố khi đúng hoặc đã hết lượt
    const showSim = q.type === 'lab' && (ok || done || L.adjustable(d));
    ts.last = { ok, sim: showSim ? this.simPublic(sim) : null, pred: rec.pred, k };
    this.lastActivity = t;
    this.sendSelf(p); this.pushState(); this.maybeAdvance();
    return {
      ok: true, correct: ok, points: ok ? ts.points : 0, item: ts.item, tries: ts.tries.length, left: max - ts.tries.length, done,
      sim: ts.last.sim, pred: rec.pred,
      reveal: done ? this.revealFor(p, tk.qi, q, ts) : null,
      needNew: !ok && !done && q.type === 'lab' && L.adjustable(d),
      message: ok ? L.MC_LINES.good[(p.correct + k) % L.MC_LINES.good.length] : done ? 'Kết quả khác dự đoán. Xem lời giải thích nhé!' : (q.type === 'lab' && L.adjustable(d) ? 'Kết quả khác dự đoán! Quan sát kỹ, đổi thông số rồi thử lại.' : 'Chưa khớp! Suy nghĩ lại rồi thử lần nữa.'),
    };
  }
  // khám phá tự do (không tính điểm): sau khi xong thí nghiệm hoặc ở phần bùng nổ kết quả
  explore(p, { round, task = 0, params } = {}) {
    const c = this.cur; if (!c || round !== c.round) return { error: 'Vòng thí nghiệm đã thay đổi.' };
    if (!['lab', 'reveal'].includes(this.phase) || this.paused) return { error: 'Chưa thể chạy thử lúc này.' };
    const tk = c.tasks[task | 0]; if (!tk) return { error: 'Không có thí nghiệm này.' };
    const q = this.questions[tk.qi]; if (q.type !== 'lab') return { error: 'Câu hỏi này không có mô phỏng.' };
    const ts = this.stOf(p)[task | 0];
    if (this.phase === 'lab' && !this.taskDone(q, ts)) return { error: 'Hãy dự đoán và kích hoạt trước, sau đó mới chạy thử tự do.' };
    const t = now(); if (p._lastExp && t - p._lastExp < 350) return { error: 'Thao tác quá nhanh.' };
    p._lastExp = t;
    const P = L.cleanParams(q.data, params || {});
    const sim = L.simulate(q.data, P);
    ts.explores++; if (ts.explores <= 15) p.explores++;
    return { ok: true, sim: this.simPublic(sim), explanation: L.fillText(q.data.explanation, P, sim) };
  }
  simPublic(sim) {
    if (!sim) return null;
    const o = { kind: sim.kind, value: sim.value, display: sim.display, params: sim.params, unit: sim.unit || '', options: sim.options || null };
    for (const k of ['trace', 'steps', 'lamp', 'liquid', 'ratio', 'left', 'right', 'hex', 'g', 'found', 'error', 'errLine', 'rule', 'src', 'items']) if (sim[k] !== undefined) o[k] = sim[k];
    if (o.trace && o.trace.length > 160) o.trace = o.trace.slice(0, 160);
    return o;
  }
  revealFor(p, qi, q, ts) {
    if (q.type === 'lab') { const P = ts.params || L.cleanParams(q.data, {}); const sim = L.simulate(q.data, P); return { explanation: L.fillText(q.data.explanation, P, sim), result: sim.display, resultMedia: q.data.resultMedia || null }; }
    const r = Q.reveal(q, this.qkey(p, qi));
    return { ...r, answerText: Q.answerText(q, true), resultMedia: q.data.resultMedia || null };
  }
  maybeAdvance() {
    const c = this.cur; if (!c || c.closed || this.paused || this.phase !== 'lab') return;
    const live = this.connectedPlayers(); if (!live.length) return;
    const open = live.some(p => { const s = c.st.get(p.id); return !s || s.some((ts, i) => !this.taskDone(this.questions[c.tasks[i].qi], ts)); });
    if (!open && this.timerAt - now() > 3500) this.schedule(2500, () => this.closeRound());
  }
  closeRound(silent) {
    const c = this.cur; if (!c || c.closed) return;
    c.closed = true; this.unschedule();
    const cards = c.tasks.map((tk, i) => {
      const q = this.questions[tk.qi]; const d = q.data;
      const st = { first: 0, later: 0, miss: 0, none: 0, total: 0, tries: 0, explores: 0 };
      const samples = [];
      for (const p of this.players.values()) {
        const s = c.st.get(p.id); const ts = s && s[i];
        st.total++;
        if (!ts || !ts.tries.length) { st.none++; p.log.push({ r: c.round, q: tk.qi, ok: 0, t: 0 }); if (!ts || !ts.tries.length) p.streak = 0; continue; }
        st.tries += ts.tries.length; st.explores += ts.explores;
        if (ts.ok) { if (ts.tries.length === 1) st.first++; else st.later++; } else { st.miss++; p.totalTime += c.until - c.labStart; }
        p.log.push({ r: c.round, q: tk.qi, ok: ts.ok ? 1 : 0, t: ts.tries.length, pts: ts.points });
        p.done++;
        if (q.type === 'lab' && samples.length < 40) { const last = ts.tries[ts.tries.length - 1]; samples.push({ params: L.paramText(d, last.params), pred: last.pred, value: last.value, ok: last.ok }); }
        if (this.dbOn()) { try { stmt.insAnswer.run(this.sessionId, p.id, tk.qi, q.id || null, `v${c.round}.${i + 1}`, JSON.stringify(ts.tries.map(x => q.type === 'lab' ? { p: L.paramText(d, x.params), d: x.pred, k: x.value, ok: x.ok ? 1 : 0 } : { d: x.pred, ok: x.ok ? 1 : 0 })).slice(0, 4000), ts.ok ? 1 : 0, ts.ok ? 1 : 0, ts.points, 0, ts.ok ? ts.at - c.labStart : c.until - c.labStart, 0, now()); } catch (e) { console.error(e); } }
      }
      const attempted = st.total - st.none;
      // ví dụ trên màn hình lớn: thông số mặc định của giáo viên
      let demo = null;
      if (q.type === 'lab') { const P = L.cleanParams(d, {}); const sim = L.simulate(d, P); demo = { params: P, paramText: L.paramText(d, P), sim: this.simPublic(sim), explanation: L.fillText(d.explanation, P, sim) }; }
      // so sánh dự đoán: một vài dự đoán ẩn danh, ưu tiên các trường hợp thú vị (sai rồi đúng, kết quả bất ngờ)
      const pick = L.shuffled(samples, L.rng(L.hashSeed(this.seed, c.round, i))).sort((a, b) => (a.ok === b.ok ? 0 : a.ok ? 1 : -1)).slice(0, 4);
      return { qi: tk.qi, type: q.type, tpl: d.tpl || '', zone: d.zone || 'general', text: d.text, view: q.type === 'lab' ? Q.labView(d) : null,
        answerText: q.type === 'lab' ? '' : Q.answerText(q, true), explanation: q.type === 'lab' ? demo.explanation : d.explanation, resultMedia: d.resultMedia || null, media: d.media || null,
        demo, samples: pick, stats: { ...st, attempted, rate: attempted ? Math.round((st.first + st.later) / attempted * 100) : 0, firstRate: attempted ? Math.round(st.first / attempted * 100) : 0 } };
    });
    const summary = { round: c.round, zone: c.zone, event: c.event, cards };
    this.history.push(summary);
    for (const p of this.players.values()) {
      const s = c.st.get(p.id);
      p.lastFeedback = { round: c.round, zone: c.zone, score: Math.round(p.score), tasks: c.tasks.map((tk, i) => { const q = this.questions[tk.qi]; const ts = s && s[i];
        return { qi: tk.qi, type: q.type, text: q.data.text, ok: !!(ts && ts.ok), tries: ts ? ts.tries.length : 0, points: ts ? ts.points : 0, item: ts ? ts.item : null,
          history: ts ? ts.tries.map(x => ({ params: x.params ? L.paramText(q.data, x.params) : '', pred: x.pred, value: x.value || '', ok: x.ok })) : [],
          ...(ts ? this.revealFor(p, tk.qi, q, ts) : this.revealFor(p, tk.qi, q, { params: null })), stats: cards[i].stats }; }) };
      this.toPlayer(p, 'feedback', p.lastFeedback);
    }
    this.persistAll(); this.saveCase();
    if (silent) return;
    this.go('reveal', (this.solo ? 10 : this.sec('revealSec')) * 1000, () => this.startRound(), { reveal: summary });
    setTimeout(() => this.fx({ type: 'boom', zone: c.zone, rate: cards[0]?.stats.rate ?? 0 }), 200);
  }

  // ---------------- Tổng kết & kết quả ----------------
  classRate() { let ok = 0, n = 0; for (const h of this.history) for (const cd of h.cards) { ok += cd.stats.first + cd.stats.later; n += cd.stats.attempted; } return n ? ok / n : 0; }
  cardStats() {
    const map = new Map();
    for (const h of this.history) for (const cd of h.cards) {
      const s = map.get(cd.qi) || { qi: cd.qi, type: cd.type, tpl: cd.tpl, zone: cd.zone, text: cd.text, explanation: cd.explanation, answerText: cd.answerText, demo: cd.demo ? { paramText: cd.demo.paramText, display: cd.demo.sim.display } : null, first: 0, later: 0, miss: 0, attempted: 0, tries: 0, explores: 0, rounds: [] };
      s.first += cd.stats.first; s.later += cd.stats.later; s.miss += cd.stats.miss; s.attempted += cd.stats.attempted; s.tries += cd.stats.tries; s.explores += cd.stats.explores; s.rounds.push(h.round);
      map.set(cd.qi, s);
    }
    return [...map.values()].map(s => ({ ...s, rate: s.attempted ? Math.round((s.first + s.later) / s.attempted * 100) : 0, firstRate: s.attempted ? Math.round(s.first / s.attempted * 100) : 0 }));
  }
  startSummary() {
    this.unschedule();
    const cards = this.cardStats();
    this.summary = { cards: cards.slice().sort((a, b) => a.rate - b.rate), missed: cards.filter(c => c.rate < 50).map(c => c.qi), rate: Math.round(this.classRate() * 100), classTitle: L.classTitle(this.classRate()), startAt: now() + 300, className: this.settings.className || '', title: this.setTitle };
    this.saveCase();
    this.go('summary', (this.solo ? 12 : L.DEFAULTS.summarySec) * 1000, () => this.toResults(), { summary: this.summary });
  }
  toResults() {
    this.unschedule();
    if (!this.summary) { const c = this.cardStats(); this.summary = { cards: c, missed: c.filter(x => x.rate < 50).map(x => x.qi), rate: Math.round(this.classRate() * 100), classTitle: L.classTitle(this.classRate()), startAt: now(), className: this.settings.className || '', title: this.setTitle }; }
    this.results = this.buildResults();
    this.persistAll(); this.saveCase();
    for (const p of this.players.values()) { this.toPlayer(p, 'final', this.personalFinal(p)); if (this.solo && this.onSoloDone) this.onSoloDone(p); }
    this.go('results', (this.solo ? 90 : L.DEFAULTS.resultsSec) * 1000, () => this.finish(), { results: this.results });
  }
  card(p) { return { id: p.id, name: p.name, avatar: p.look.avatar, color: p.look.color, items: p.items, score: Math.round(p.score), correct: p.correct, first: p.first, tries: p.tries, explores: p.explores, recover: p.recover, done: p.done }; }
  awardTitles() {
    const ps = [...this.players.values()];
    const rules = [
      ['genius', p => p.score * 1000 + p.correct - p.totalTime / 1e7, p => p.score > 0],
      ['predictor', p => p.first * 1000 - p.totalTime / 1e5, p => p.first > 0],
      ['experimenter', p => (p.tries + p.explores) * 100 + p.correct, p => p.tries + p.explores >= 2 && p.correct > 0],
      ['persistent', p => p.recover * 1000 + p.tries, p => p.recover > 0],
    ];
    const used = new Set(); const out = [];
    for (const [key, score, ok] of rules) {
      const cands = ps.filter(ok).sort((a, b) => score(b) - score(a));
      const pick = cands.find(p => !used.has(p.id)) || cands[0];
      if (!pick) continue; used.add(pick.id);
      out.push({ key, name: L.TITLES[key].name, desc: L.TITLES[key].desc, player: this.card(pick) });
    }
    return out;
  }
  buildResults() {
    const ps = [...this.players.values()];
    const ranked = ps.slice().sort((a, b) => b.score - a.score || b.correct - a.correct).filter(p => p.score > 0);
    const cards = this.summary?.cards || this.cardStats();
    return { titles: this.awardTitles(), top: ranked.slice(0, 3).map(p => this.card(p)), board: ranked.slice(0, 10).map(p => this.card(p)),
      rate: this.summary ? this.summary.rate : Math.round(this.classRate() * 100), classTitle: this.summary ? this.summary.classTitle : L.classTitle(this.classRate()),
      wall: cards.map(c => ({ qi: c.qi, type: c.type, tpl: c.tpl, zone: c.zone, text: c.text, rate: c.rate, firstRate: c.firstRate, first: c.first, later: c.later, miss: c.miss, attempted: c.attempted, explanation: c.explanation, demo: c.demo, answerText: c.answerText })),
      missed: cards.filter(c => c.rate < 50).map(c => ({ text: c.text, explanation: c.explanation, rate: c.rate, answerText: c.answerText, demo: c.demo })).slice(0, 6),
      players: ps.length, rounds: this.history.length, className: this.settings.className || '',
      totals: { tries: ps.reduce((s, p) => s + p.tries, 0), explores: ps.reduce((s, p) => s + p.explores, 0), correct: ps.reduce((s, p) => s + p.correct, 0), first: ps.reduce((s, p) => s + p.first, 0), recover: ps.reduce((s, p) => s + p.recover, 0) } };
  }
  personalFinal(p) {
    const r = this.results || this.buildResults();
    const rank = [...this.players.values()].sort((a, b) => b.score - a.score).findIndex(x => x.id === p.id) + 1;
    const total = this.history.reduce((s, h) => s + h.cards.length, 0);
    return { ...this.card(p), rank, players: this.players.size, total, wrong: p.wrong, titles: r.titles.filter(x => x.player && x.player.id === p.id).map(x => x.name), classTitle: r.classTitle, classRate: r.rate,
      experiments: this.history.flatMap(h => h.cards.map(cd => { const lg = p.log.find(x => x.r === h.round && x.q === cd.qi); return { round: h.round, zone: cd.zone, text: cd.text, ok: lg ? !!lg.ok : false, tries: lg ? lg.t : 0, points: lg ? lg.pts || 0 : 0, explanation: cd.explanation, rate: cd.stats.rate }; })) };
  }
  saveCase() {
    if (!this.dbOn()) return;
    stmt.sessCase.run(JSON.stringify({ history: this.history.map(h => ({ round: h.round, zone: h.zone, event: h.event, cards: h.cards.map(cd => ({ qi: cd.qi, type: cd.type, tpl: cd.tpl, zone: cd.zone, text: cd.text, demo: cd.demo ? { paramText: cd.demo.paramText, display: cd.demo.sim.display, explanation: cd.demo.explanation } : null, stats: cd.stats })) })),
      plan: this.planPublic(), summary: this.summary ? { rate: this.summary.rate, classTitle: this.summary.classTitle } : null,
      titles: this.results ? this.results.titles.map(t => ({ key: t.key, name: t.name, player: t.player ? t.player.name : '' })) : null,
      cards: this.cardStats().map(c => ({ qi: c.qi, text: c.text, zone: c.zone, tpl: c.tpl, type: c.type, rate: c.rate, firstRate: c.firstRate, first: c.first, later: c.later, miss: c.miss, attempted: c.attempted, tries: c.tries, explores: c.explores })),
      seed: this.seed, className: this.settings.className || '' }), this.sessionId);
  }

  slowTick() {
    const c = this.cur;
    if (c && !c.closed && !this.paused && this.phase === 'lab' && c.eventTime && !c.eventDone && now() >= c.eventTime) {
      c.eventDone = true; const ev = L.EVENTS[c.event];
      if (ev) { this.fx({ type: 'event', key: c.event, line: ev.line }); this.io.to(this.rid).emit('notice', { kind: 'event', key: c.event, text: ev.line }); }
    }
    if (this._stateDirty) this.pushState(true);
  }

  // ---------------- Gửi dữ liệu ----------------
  toPlayer(p, ev, data) { if (p && p.socketId) this.io.to(p.socketId).emit(ev, data); }
  fx(ev) { this.io.to(this.hostRoom).emit('fx', ev); }
  leaderboard(limit = 10) { return [...this.players.values()].sort((a, b) => b.score - a.score).slice(0, limit).filter(p => p.score > 0).map((p, i) => ({ rank: i + 1, id: p.id, name: p.name, avatar: p.look.avatar, color: p.look.color, score: Math.round(p.score) })); }
  // góc nhìn thí nghiệm của một học sinh: mô hình + thông số của riêng em; không bao giờ có kết quả trước khi kích hoạt
  labView(p) {
    const c = this.cur;
    if (!c || !['observe', 'lab', 'reveal'].includes(this.phase)) return null;
    const s = this.stOf(p);
    return { round: c.round, total: this.rounds, zone: c.zone, phase: this.phase, until: this.phase === 'lab' ? c.until : this.phaseUntil, closed: c.closed, solo: this.solo,
      tasks: c.tasks.map((tk, i) => { const q = this.questions[tk.qi]; const ts = s[i]; const max = this.maxTries(q); const done = this.taskDone(q, ts);
        return { i, type: q.type, q: Q.sanitize(q, this.qkey(p, tk.qi)), params: ts.params, adjustable: q.type === 'lab' ? L.adjustable(q.data) : false,
          tries: ts.tries.map(x => ({ params: x.params || null, pred: x.pred, ok: x.ok, value: q.type === 'lab' && (L.adjustable(q.data) || x.ok || done) ? x.value : null })),
          ok: ts.ok, points: ts.points, item: ts.item, max, done, last: ts.last,
          reveal: done || c.closed ? this.revealFor(p, tk.qi, q, ts) : null }; }) };
  }
  phasePayload(extra = {}) {
    const base = {
      phase: this.phase, name: L.PHASES[this.phase] || '', round: this.round, total: this.rounds,
      until: this.phaseUntil, serverNow: now(), paused: this.paused, solo: this.solo, title: this.setTitle, className: this.settings.className || '',
      zone: this.cur ? this.cur.zone : (this.plan[0]?.zone || 'general'), event: this.cur ? this.cur.event : null,
      leaderboard: this.leaderboardVisible ? this.leaderboard(5) : null,
    };
    if (this.phase === 'reveal' && this.history.length) base.reveal = this.history[this.history.length - 1];
    if (this.phase === 'summary' && this.summary) base.summary = this.summary;
    if (this.phase === 'results' || this.phase === 'ended') { base.results = this.results; base.summary = this.summary; }
    return { ...base, ...extra };
  }
  broadcastPhase(extra = {}) {
    const pl = this.phasePayload(extra);
    this.io.to(this.rid).emit('phase', pl);
    this.io.to(this.hostRoom).emit('phase', { ...pl, host: this.hostRound() });
  }
  selfPayload(p) {
    return { id: p.id, name: p.name, look: p.look, score: Math.round(p.score), correct: p.correct, first: p.first, tries: p.tries, explores: p.explores, streak: p.streak, items: p.items, serverNow: now(), lab: this.labView(p) };
  }
  sendSelf(p) { if (p.socketId) this.io.to(p.socketId).emit('self', this.selfPayload(p)); }
  broadcastSelves() { for (const p of this.players.values()) this.sendSelf(p); }
  rosterPayload() { return [...this.players.values()].map(p => ({ id: p.id, name: p.name, avatar: p.look.avatar, color: p.look.color, items: p.items, connected: p.connected })); }
  pushRoster() { if (this._rosterTimer) return; this._rosterTimer = setTimeout(() => { this._rosterTimer = null; this.io.to(this.hostRoom).emit('roster', this.rosterPayload()); }, 400); }
  // màn trình chiếu: mô hình thí nghiệm + tiến độ cả lớp (không lộ kết quả riêng của từng bạn khi đang làm)
  hostRound() {
    const c = this.cur; if (!c) return null;
    const live = [...this.players.values()];
    return { round: c.round, zone: c.zone, event: c.event, until: c.until, closed: c.closed, labStart: c.labStart,
      tasks: c.tasks.map((tk, i) => { const q = this.questions[tk.qi]; let tried = 0, ok = 0, first = 0, done = 0, tries = 0;
        for (const p of live) { const ts = c.st.get(p.id)?.[i]; if (!ts) continue; if (ts.tries.length) tried++; if (ts.ok) { ok++; if (ts.tries.length === 1) first++; } if (this.taskDone(q, ts)) done++; tries += ts.tries.length; }
        return { qi: tk.qi, type: q.type, text: q.data.text, zone: q.data.zone || 'general', media: q.data.media || null, view: q.type === 'lab' ? Q.labView(q.data) : null,
          q: q.type === 'lab' ? null : Q.sanitize(q, `${this.seed}:host:${tk.qi}`), demoParams: q.type === 'lab' ? L.cleanParams(q.data, {}) : null,
          progress: { tried, ok, first, done, tries, total: live.length, connected: live.filter(p => p.connected).length } }; }) };
  }
  hostState() {
    const players = [...this.players.values()].map(p => ({ id: p.id, name: p.name, avatar: p.look.avatar, color: p.look.color, items: p.items, connected: p.connected, score: Math.round(p.score), correct: p.correct, first: p.first, tries: p.tries }));
    return {
      code: this.code, sessionId: this.sessionId, setTitle: this.setTitle, settings: this.settings, phase: this.phase, paused: this.paused, locked: this.locked,
      round: this.round, total: this.rounds, players, connectedCount: this.connectedPlayers().length, usableCount: this.usable.length, plan: this.planPublic(),
      leaderboard: this.leaderboard(10), leaderboardVisible: this.leaderboardVisible,
      history: this.history.map(h => ({ round: h.round, zone: h.zone, cards: h.cards.map(cd => ({ text: cd.text, zone: cd.zone, rate: cd.stats.rate, first: cd.stats.first, attempted: cd.stats.attempted })) })),
      estimateSec: L.estimateSec(this.rounds, this.sec('observeSec'), this.sec('labSec'), this.sec('revealSec')), round_: this.hostRound(),
    };
  }
  pushState(immediate) {
    if (!immediate) { this._stateDirty = true; return; }
    this._stateDirty = false; this.io.to(this.hostRoom).emit('state', this.hostState());
  }
}

module.exports = { LabRoom, usableQuestions, planRounds };
