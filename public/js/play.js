// Thiết bị học sinh – Phòng Thí Nghiệm Điên Rồ: vào phòng không cần tài khoản, chọn nhà khoa học nhí.
// Mỗi vòng: quan sát mô hình → điều chỉnh thông số → nhập dự đoán → kéo cần “Kích hoạt cỗ máy”.
// Máy chủ tính kết quả THẬT từ thông số và quy tắc của giáo viên rồi so với dự đoán; mô phỏng chỉ diễn lại kết quả đó.
// Sai không bị loại: đổi thông số và thử lại (tối đa theo cài đặt). Xong thì được chạy thử tự do (không tính điểm).
import { io } from '/socket.io/socket.io.esm.min.js';
import * as L from './shared/lab.mjs';
import { $, $$, esc, api, toast, renderMath, icon, rich, mediaHtml } from './common.js';
import { sfx, cue, playMusic, ensureAudio, audioSettings, setMuted, setVolume, setCalm } from './audio.js';
import { avatarSvg, COLORS } from './art.js';
import { LabStage } from './labstage.js';
import { drawSim, simDuration } from './simview.js';
import { renderAnswerUI, questionHeader } from './qrender.js';

const qs = new URLSearchParams(location.search);
let code = qs.get('code') || ''; const practice = qs.get('tuhoc') || qs.get('practice') || '';
let sock = null, myKey = null, me = null, ph = null, offset = 0, finalData = null, fb = null, stage = null;
let lab = null, cur = 0, benchSig = '', sending = false, lastTick = -1, exploreOpen = false;
const edits = new Map();   // thông số đang chỉnh: khóa `${round}.${task}`
const preds = new Map();   // dự đoán đang nhập
const shown = new Map();   // mô phỏng đang/đã chiếu trên máy: { sim, params, start, dur, kind }
let ansUI = null;
const keyFor = (c) => `ptn_key_${c}`;
const serverNow = () => Date.now() + offset;
const tkey = (i) => `${lab?.round}.${i}`;

const soundIcon = () => { $('#btnSound').innerHTML = icon(audioSettings.muted ? 'mute' : 'sound'); }; soundIcon();
$('#btnSettings').innerHTML = icon('settings');
$('#btnSound').onclick = () => { ensureAudio(); setMuted(!audioSettings.muted); soundIcon(); };
$('#btnSettings').onclick = openSettings;
$('#sheetX').onclick = () => $('#sheet').classList.add('hidden');

// ================= Tham gia =================
$('#inCode').value = code;
$('#btnCode').onclick = checkCode;
$('#inCode').addEventListener('keydown', e => { if (e.key === 'Enter') checkCode(); });
let roomInfo = null; let look = JSON.parse(localStorage.getItem('ptn_look') || 'null') || { avatar: L.AVATAR_KEYS[Math.floor(Math.random() * L.AVATAR_KEYS.length)], color: Math.floor(Math.random() * COLORS.length) };
if (!L.AVATARS[look.avatar]) look.avatar = L.AVATAR_KEYS[0];
async function checkCode() {
  ensureAudio();
  code = $('#inCode').value.replace(/\D/g, '');
  if (code.length !== 6) return toast('Mã phòng gồm 6 chữ số', 'err');
  const r = await api(`/api/public/room/${code}`).catch(() => ({}));
  if (!r.exists) return toast('Không tìm thấy phòng. Kiểm tra lại mã nhé.', 'err');
  history.replaceState(null, '', `/play?code=${code}`);
  if (localStorage.getItem(keyFor(code))) return connect({ key: localStorage.getItem(keyFor(code)) });
  if (r.locked) return toast('Phòng đã khóa. Nhờ thầy cô mở khóa nhé.', 'err');
  roomInfo = r; showProfile();
}
function showProfile() {
  $('#stepCode').classList.add('hidden'); $('#stepHero').classList.remove('hidden');
  $('#roomTitle').textContent = roomInfo?.title || '';
  if (roomInfo?.requireStudentCode) { $('#codeLbl').textContent = 'Mã học sinh (bắt buộc)'; $('#inSid').placeholder = 'Nhập mã học sinh'; }
  $('#inName').value = $('#inName').value || localStorage.getItem('ptn_name') || '';
  renderLook();
}
function renderLook() {
  $('#avGrid').innerHTML = L.AVATAR_KEYS.map(k => `<button type="button" class="av ${look.avatar === k ? 'on' : ''}" data-a="${k}">${avatarSvg(k, 58, COLORS[look.color])}<span>${esc(L.AVATARS[k].name)}</span><small>${esc(L.AVATARS[k].role || '')}</small></button>`).join('');
  $('#colGrid').innerHTML = COLORS.map((c, i) => `<button type="button" class="${look.color === i ? 'on' : ''}" data-c="${i}" style="background:${c}" aria-label="Màu ${i + 1}"></button>`).join('');
  $$('#avGrid .av').forEach(b => b.onclick = () => { look.avatar = b.dataset.a; sfx.select(); renderLook(); });
  $$('#colGrid button').forEach(b => b.onclick = () => { look.color = +b.dataset.c; sfx.select(); renderLook(); });
}
if (practice) api(`/api/practice/${encodeURIComponent(practice)}`).then(p => { roomInfo = { title: `Tự luyện: ${p.title}` }; showProfile(); }).catch(e => toast(e.message, 'err'));
else if (code.length === 6) checkCode();
$('#btnJoin').onclick = () => {
  ensureAudio();
  const name = $('#inName').value.trim(); if (!name) return toast('Em hãy nhập tên hoặc biệt danh nhé', 'err');
  if (roomInfo?.requireStudentCode && !$('#inSid').value.trim()) return toast('Em hãy nhập mã học sinh', 'err');
  localStorage.setItem('ptn_name', name); localStorage.setItem('ptn_look', JSON.stringify(look));
  if (practice) return connect({ solo: true, name, look, studentCode: $('#inSid').value.trim() });
  connect({ name, studentCode: $('#inSid').value.trim(), look });
};

function connect(data) {
  if (sock) sock.disconnect();
  sock = io({ transports: ['websocket', 'polling'], reconnectionDelay: 500, reconnectionDelayMax: 3000 });
  let first = true;
  sock.on('connect', () => {
    if (data.solo) {
      if (!first) { showOverlay(`<div class="panel holo center"><h2>Mất kết nối</h2><p>Buổi tự luyện đã dừng. Em hãy bắt đầu lại nhé.</p><button class="btn neon" onclick="location.reload()">Chơi lại</button></div>`); return; }
      sock.emit('solo:join', { practiceCode: practice, name: data.name, look: data.look, studentCode: data.studentCode }, (r) => { if (r.error) { toast(r.error, 'err'); return; } myKey = r.key; enterGame(); setTimeout(() => sock.emit('solo:start', null, () => {}), 600); });
      first = false; return;
    }
    const payload = first ? { code, ...data } : { code, key: myKey };
    sock.emit('player:join', payload, (r) => {
      if (r.error) { if (data.key && first) { localStorage.removeItem(keyFor(code)); location.reload(); return; } toast(r.error, 'err'); return; }
      myKey = r.key; localStorage.setItem(keyFor(code), r.key); if (first) enterGame(); else toast('Đã kết nối lại – điểm và thí nghiệm của em vẫn còn nguyên', 'ok');
      first = false;
    });
  });
  sock.on('disconnect', () => { if (ph?.phase !== 'ended') toast('Mất kết nối… đang thử kết nối lại', 'err'); });
  sock.on('kicked', (d) => { localStorage.removeItem(keyFor(code)); showOverlay(`<div class="panel holo center"><h2>Đã rời phòng</h2><p>${esc(d.reason)}</p><button class="btn neon" onclick="location.href='/play'">Tham gia lại</button></div>`); sock.disconnect(); });
  sock.on('phase', onPhase);
  sock.on('self', onSelf);
  sock.on('feedback', (d) => { fb = d; if (ph?.phase === 'reveal' && !exploreOpen) showFeedback(); });
  sock.on('notice', (n) => { if (n.kind === 'event') { toast(n.text, 'ok'); stage?.fx({ type: 'event', key: n.key, line: n.text }); } else toast(n.text, 'err'); });
  sock.on('final', (d) => { finalData = d; if (ph && ['results', 'ended'].includes(ph.phase)) showFinal(); });
}
function enterGame() {
  $('#joinView').classList.add('hidden'); $('#gameView').classList.remove('hidden'); playMusic('lab');
  if (!stage) { stage = new LabStage($('#mcCanvas'), { mode: 'phone' }); }
  requestAnimationFrame(simLoop);
}

// ================= Dữ liệu cá nhân =================
function onSelf(s) {
  if (s.serverNow) offset = s.serverNow - Date.now();
  const first = !me; me = s; lab = s.lab; renderStats();
  if (first && ph?.phase === 'lobby') showOverlay(lobbyHtml(), 'lobby');
  if (lab && cur >= lab.tasks.length) cur = 0;
  if (ph && ['observe', 'lab', 'reveal'].includes(ph.phase)) renderBench();
}
function renderStats() {
  if (!me) return;
  $('#hStats').innerHTML = `<span class="chip-s" title="Điểm khoa học">${icon('star')}<b>${me.score}</b></span><span class="chip-s" title="Dự đoán đúng ngay lần đầu">${icon('target')}<b>${me.first}</b></span>${me.streak >= 2 ? `<span class="chip-s streak" title="Chuỗi thí nghiệm thành công">${icon('bolt')}<b>${me.streak}</b></span>` : ''}<span class="me-mini">${avatarSvg(me.look.avatar, 34, COLORS[me.look.color ?? 0], me.items)}</span>`;
}

// ================= Giai đoạn =================
let timerTick = null;
function onPhase(p) {
  if (p.serverNow) offset = p.serverNow - Date.now();
  const prev = ph; ph = p; const changed = !prev || prev.phase !== p.phase || prev.round !== p.round;
  document.body.dataset.phase = p.phase;
  const Z = L.ZONES[p.zone] || L.ZONES.general;
  document.body.style.setProperty('--zc', Z.color);
  $('#hRound').textContent = p.total && p.round && ['observe', 'lab', 'reveal'].includes(p.phase) ? `Vòng ${Math.min(p.round, p.total)}/${p.total}` : '';
  $('#hPhase').textContent = p.paused ? 'Tạm dừng' : (L.PHASES[p.phase] || p.name || '');
  clearInterval(timerTick); lastTick = -1; const t0 = changed || !onPhase.t0 ? serverNow() : onPhase.t0; onPhase.t0 = t0;
  const tt = () => {
    const until = p.phase === 'lab' && lab?.until ? lab.until : p.until;
    const l = until && !p.paused ? Math.max(0, Math.ceil((until - serverNow()) / 1000)) : null;
    const show = l != null && ['lobby', 'intro', 'observe', 'lab', 'reveal'].includes(p.phase);
    $('#hTimer').textContent = show ? `${l}s` : ''; $('#hTimer').classList.toggle('low', show && l <= 5 && p.phase === 'lab');
    if (show && l <= 5 && l > 0 && l !== lastTick && p.phase === 'lab') { lastTick = l; sfx.countdown?.(l); }
    const bar = $('#tBar'); if (bar && until) bar.style.width = `${Math.max(0, Math.min(100, (until - serverNow()) / Math.max(1000, until - t0) * 100))}%`;
  };
  tt(); timerTick = setInterval(tt, 250);
  if (stage) stage.setPhase(p.phase, { zone: p.zone, round: p.round, total: p.total });
  if (p.paused) { showOverlay(`<div class="panel holo center"><h2>${icon('pause')} Tạm dừng</h2><p>Thầy cô đang tạm dừng. Thông số và điểm của em vẫn được giữ nguyên.</p></div>`, 'pause'); return; }
  $('#bench').classList.toggle('hidden', !['observe', 'lab', 'reveal'].includes(p.phase));
  if (changed) { exploreOpen = false; benchSig = ''; }
  switch (p.phase) {
    case 'lobby': showOverlay(lobbyHtml(), 'lobby'); playMusic('lab'); if (changed) stage?.say('Chào nhà khoa học nhí! Chờ thầy cô bật cỗ máy nhé.', 4000); break;
    case 'intro': if (changed) { sfx.fanfare?.(); stage?.say(L.MC_LINES.intro, 6000); } showOverlay(introHtml(), 'intro'); playMusic('lab'); break;
    case 'observe':
      hideOverlay(); playMusic('labthink');
      if (changed) { cur = 0; sfx.whoosh?.(); vibrate(25); stage?.say(p.observe?.lead || 'Quan sát thật kỹ cỗ máy nhé!', 4000); }
      renderBench(); break;
    case 'lab':
      hideOverlay(); playMusic('labthink');
      if (changed) { sfx.start?.(); vibrate([30, 40, 30]); stage?.say(p.lab?.lead || 'Dự đoán rồi kéo cần gạt nào!', 3500); }
      renderBench(); break;
    case 'reveal':
      playMusic('lab'); if (changed) { cue('boomReveal'); vibrate([60, 40, 90]); }
      renderBench(); if (!exploreOpen) showFeedback(); break;
    case 'summary': if (changed) sfx.reveal?.(); showSummary(p); playMusic('lab'); break;
    case 'results': case 'ended': if (changed) cue('victory'); if (finalData) showFinal(); else showOverlay(`<div class="panel holo center"><h2>Đang tổng kết…</h2></div>`); playMusic('results'); break;
  }
}
function lobbyHtml() {
  const m = me;
  return `<div class="panel holo center lobby-card"><div class="me-av">${m ? avatarSvg(m.look.avatar, 92, COLORS[m.look.color ?? 0], m.items) : ''}</div>
    <h2>${m ? esc(m.name) : 'Đã vào phòng'}</h2><p>Em đã vào phòng thí nghiệm! Mỗi vòng em sẽ <b>quan sát</b>, <b>dự đoán</b>, <b>chỉnh thông số</b> rồi <b>kích hoạt cỗ máy</b>.</p>
    <div class="rule-mini"><span>${icon('target')} Đoán đúng ngay lần đầu được nhiều điểm nhất</span><span>${icon('refresh')} Sai thì đổi thông số và thử lại</span><span>${icon('heart')} Không ai bị loại</span></div></div>`;
}
function introHtml() {
  return `<div class="panel holo center intro-card"><h2>Chuyện gì sẽ xảy ra?</h2>
    <ol class="how steps4"><li><b>Quan sát</b> mô hình trên màn hình.</li><li><b>Chỉnh thông số</b> bằng thanh trượt, công tắc.</li><li><b>Dự đoán</b> kết quả rồi kéo <b>cần gạt</b>.</li><li><b>Kiểm chứng</b>: cỗ máy chạy thật và giải thích vì sao.</li></ol>
    <div class="zones-row">${L.ZONE_KEYS.map(z => `<span style="--c:${L.ZONES[z].color}">${esc(L.ZONES[z].short)}</span>`).join('')}</div></div>`;
}

// ================= Bàn thí nghiệm =================
function renderBench() {
  const box = $('#bench');
  if (!lab) { box.innerHTML = `<div class="panel holo center"><h3>Đang chuẩn bị cỗ máy…</h3></div>`; benchSig = ''; return; }
  const t = lab.tasks[cur]; if (!t) return;
  const sig = [lab.round, lab.phase, ph?.phase, cur, lab.tasks.length, t.tries.length, t.done, t.ok, exploreOpen].join('|');
  if (sig === benchSig) { updateTabs(); return; }
  benchSig = sig;
  const Z = L.ZONES[lab.zone] || L.ZONES.general;
  const q = t.q || {};
  const tabs = lab.tasks.length > 1 ? `<div class="task-tabs" id="taskTabs">${tabsHtml()}</div>` : '';
  const head = `<div class="zone-bar" style="--zc:${Z.color}"><b>${esc(Z.machine)}</b><span>${esc(Z.name)}</span><i class="tbar"><i id="tBar"></i></i></div>${tabs}`;
  if (t.type === 'lab') box.innerHTML = head + labTaskHtml(t, q);
  else box.innerHTML = head + questionTaskHtml(t, q);
  renderMath(box);
  if (t.type === 'lab') bindLab(t, q); else bindQuestion(t, q);
  $$('#taskTabs button').forEach(b => b.onclick = () => { cur = +b.dataset.i; benchSig = ''; sfx.select(); renderBench(); });
}
function tabsHtml() { return lab.tasks.map((x, i) => `<button class="${i === cur ? 'on' : ''} ${x.ok ? 'ok' : x.done ? 'done' : ''}" data-i="${i}">Thí nghiệm ${i + 1}${x.ok ? ' ✓' : ''}</button>`).join(''); }
function updateTabs() { const el = $('#taskTabs'); if (el) { el.innerHTML = tabsHtml(); $$('#taskTabs button').forEach(b => b.onclick = () => { cur = +b.dataset.i; benchSig = ''; renderBench(); }); } }
const canAct = (t) => ph?.phase === 'lab' && !lab.closed && !t.done && !ph.paused;
const canExplore = (t) => t.type === 'lab' && ((ph?.phase === 'lab' && t.done) || ph?.phase === 'reveal');
function editOf(t) {
  const k = tkey(t.i); if (!edits.has(k)) edits.set(k, structuredClone(t.params || {}));
  return edits.get(k);
}
function triesHtml(t) {
  if (!t.tries.length) return '';
  return `<div class="tries-log">${t.tries.map((x, i) => `<div class="${x.ok ? 'ok' : 'no'}"><b>Lần ${i + 1}</b>${x.params ? `<code>${esc(paramStr(t.q, x.params))}</code>` : ''}<span>Dự đoán: <i>${esc(x.pred)}</i></span>${x.value != null ? `<span>Kết quả: <i>${esc(x.value)}</i></span>` : ''}<em>${x.ok ? 'Khớp' : 'Khác'}</em></div>`).join('')}</div>`;
}
function paramStr(view, P) { return (view.defs || []).map(p => `${p.name}=${Array.isArray(P[p.name]) ? '[' + P[p.name].join(',') + ']' : typeof P[p.name] === 'boolean' ? (P[p.name] ? 'BẬT' : 'TẮT') : L.fmtNum(P[p.name])}`).join(' '); }

// ---- thí nghiệm có mô phỏng
function labTaskHtml(t, q) {
  const act = canAct(t), exp = canExplore(t) && exploreOpen;
  const observe = ph?.phase === 'observe';
  const P = editOf(t);
  const status = t.ok ? `<div class="t-status ok">${icon('check')} Thí nghiệm thành công! +${t.points} điểm${t.item ? ` · ${esc(L.ITEMS[t.item]?.name || '')}` : ''}</div>`
    : t.done ? `<div class="t-status">Em đã dùng hết lượt kích hoạt – cùng xem giải thích nhé!</div>` : '';
  const left = t.max - t.tries.length;
  return `<div class="task panel holo">
    <div class="q-text rich">${rich(q.text || '')}</div>${mediaHtml(q.media)}
    <div class="sim-box"><canvas id="simCv"></canvas><div class="sim-tag" id="simTag"></div></div>
    ${q.hint && (t.tries.length || observe) ? `<div class="hint">${icon('bulb')} ${rich(q.hint, { inline: true })}</div>` : ''}
    ${(q.defs || []).length ? `<div class="params ${act || exp ? '' : 'off'}" id="params">${paramsHtml(q, P, act || exp)}</div>` : ''}
    ${status}
    ${observe ? `<div class="observe-note">${icon('eye')} Quan sát mô hình và thông số. Cần gạt sẽ mở sau ít giây…</div>` : ''}
    ${act ? `<div class="pred-box"><label class="f">Em dự đoán kết quả là…</label><div id="predIn">${predHtml(t, q)}</div></div>
      <button class="lever-btn" id="btnAct"><span class="lv"><i></i></span><b>KÍCH HOẠT CỖ MÁY</b><small>Còn ${left} lượt${t.tries.length && t.adjustable ? ' · nhớ đổi thông số' : ''}</small></button>` : ''}
    <div class="act-msg" id="actMsg">${t.last && !t.done && !t.ok ? (t.last.ok ? '' : `<span class="no">Kết quả khác dự đoán${t.adjustable ? ' – đổi thông số rồi thử lại!' : ' – suy nghĩ lại nhé!'}</span>`) : ''}</div>
    ${triesHtml(t)}
    ${t.reveal && (t.done || lab.closed) ? `<div class="explain">${icon('book')} <div>${t.reveal.result ? `<b>Kết quả với thông số của em: ${esc(t.reveal.result)}</b>` : ''}${rich(t.reveal.explanation || '')}</div></div>${t.reveal.resultMedia ? mediaHtml(t.reveal.resultMedia) : ''}` : ''}
    ${canExplore(t) ? (exploreOpen ? `<div class="explore-box"><button class="btn gold lg" id="btnExplore">${icon('play')} Chạy thử (không tính điểm)</button><div id="expMsg" class="muted small"></div></div>` : `<button class="btn ghost" id="btnExpOpen">${icon('flask')} Khám phá tự do: thử thông số khác</button>`) : ''}
  </div>`;
}
function paramsHtml(view, P, on) {
  return view.defs.map(d => {
    const v = P[d.name]; const lock = d.fixed || !on; const lbl = `<label>${esc(d.label)}${new RegExp(`(^|\\s)${d.name}(\\s|$|\\))`).test(d.label) ? '' : ` <code>${esc(d.name)}</code>`}${d.fixed ? ` ${icon('lock')}` : ''}</label>`;
    if (d.kind === 'int' || d.kind === 'num') return `<div class="pm num" data-n="${d.name}">${lbl}<div class="pm-row"><button class="pm-b" data-d="-1" ${lock ? 'disabled' : ''}>−</button><input type="range" min="${d.min}" max="${d.max}" step="${d.step}" value="${v}" ${lock ? 'disabled' : ''}><button class="pm-b" data-d="1" ${lock ? 'disabled' : ''}>+</button><output>${L.fmtNum(v)}</output></div></div>`;
    if (d.kind === 'bool') return `<div class="pm bool" data-n="${d.name}">${lbl}<button class="switch ${v ? 'on' : ''}" ${lock ? 'disabled' : ''}><i></i><span>${v ? 'BẬT' : 'TẮT'}</span></button></div>`;
    if (d.kind === 'choice') return `<div class="pm choice" data-n="${d.name}">${lbl}<div class="seg">${d.options.map(o => `<button class="${o === v ? 'on' : ''}" data-v="${esc(o)}" ${lock ? 'disabled' : ''}>${esc(o)}</button>`).join('')}</div></div>`;
    if (d.kind === 'list') return `<div class="pm list" data-n="${d.name}">${lbl}<div class="cells">${v.map((x, i) => `<span class="cell"><button data-i="${i}" data-d="1" ${lock ? 'disabled' : ''}>▲</button><b>${x}</b><button data-i="${i}" data-d="-1" ${lock ? 'disabled' : ''}>▼</button></span>`).join('')}</div></div>`;
    if (d.kind === 'pick') { const arr = P[d.from] || []; return `<div class="pm pick" data-n="${d.name}">${lbl}<div class="seg">${arr.map(o => `<button class="${o === v ? 'on' : ''}" data-v="${o}" ${lock ? 'disabled' : ''}>${o}</button>`).join('')}</div></div>`; }
    return '';
  }).join('');
}
function predHtml(t, q) {
  const k = tkey(t.i); const pv = preds.get(k);
  if (q.answer === 'choice') return `<div class="pred-choices">${(q.options || []).map((o, i) => `<button class="${pv === i ? 'on' : ''}" data-i="${i}">${esc(o)}</button>`).join('')}</div>`;
  if (q.answer === 'list') {
    const listDef = (q.defs || []).find(d => d.kind === 'list'); const pool = listDef ? (editOf(t)[listDef.name] || []) : [];
    const cur_ = Array.isArray(pv) ? pv : [];
    if (!listDef) return `<input class="input" id="predText" placeholder="Ví dụ: 1, 3, 5, 7" value="${esc(typeof pv === 'string' ? pv : '')}">`;
    const used = cur_.slice(); const avail = pool.map((x) => { const j = used.indexOf(x); if (j >= 0) { used.splice(j, 1); return { x, used: true }; } return { x, used: false }; });
    return `<div class="seq-out">${cur_.length ? cur_.map((x, i) => `<button data-r="${i}">${x}</button>`).join('') : '<span class="muted small">Chạm các số theo thứ tự em dự đoán</span>'}</div>
      <div class="seq-pool">${avail.map((a, i) => `<button data-p="${i}" ${a.used ? 'disabled' : ''}>${a.x}</button>`).join('')}<button class="clr" data-clear="1">Xóa</button></div>`;
  }
  if (q.answer === 'number') return `<div class="pred-num"><input class="input" id="predText" inputmode="decimal" autocomplete="off" placeholder="Nhập một số" value="${esc(pv ?? '')}">${q.unit ? `<span>${esc(q.unit)}</span>` : ''}</div>`;
  return `<textarea class="input mono" id="predText" rows="2" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Gõ đúng những gì cỗ máy sẽ in ra (mỗi kết quả một dòng)">${esc(pv ?? '')}</textarea>`;
}
function bindLab(t, q) {
  const P = editOf(t); const k = tkey(t.i);
  const changed = (name) => {
    // đổi thông số → ẩn kết quả cũ (trở về dấu “?”), vẽ lại mô hình
    const s = shown.get(k); if (s && s.kind !== 'idle' && L.paramsKey(s.params) !== L.paramsKey(P)) shown.delete(k);
    if ((q.defs || []).some(d => d.kind === 'pick' && d.from === name) || q.answer === 'list') { benchSig = ''; renderBench(); }
  };
  $$('#params .pm').forEach(el => {
    const d = q.defs.find(x => x.name === el.dataset.n); if (!d) return;
    if (d.kind === 'int' || d.kind === 'num') {
      const r = $('input', el), out = $('output', el);
      const set = (v) => { v = Math.min(d.max, Math.max(d.min, +v)); v = +(Math.round(v / d.step) * d.step).toFixed(6); P[d.name] = v; r.value = v; out.textContent = L.fmtNum(v); sfx.slide?.(); changed(d.name); };
      r.oninput = () => set(r.value);
      $$('.pm-b', el).forEach(b => b.onclick = () => set(P[d.name] + d.step * +b.dataset.d));
    } else if (d.kind === 'bool') { const b = $('.switch', el); b.onclick = () => { P[d.name] = !P[d.name]; b.classList.toggle('on', P[d.name]); $('span', b).textContent = P[d.name] ? 'BẬT' : 'TẮT'; sfx.toggle?.(); changed(d.name); }; }
    else if (d.kind === 'choice' || d.kind === 'pick') $$('.seg button', el).forEach(b => b.onclick = () => { P[d.name] = d.kind === 'pick' ? +b.dataset.v : b.dataset.v; $$('.seg button', el).forEach(x => x.classList.toggle('on', x === b)); sfx.toggle?.(); changed(d.name); });
    else if (d.kind === 'list') $$('.cells button', el).forEach(b => b.onclick = () => { const i = +b.dataset.i; const v = Math.min(d.max, Math.max(d.min, P[d.name][i] + +b.dataset.d)); P[d.name][i] = v; b.parentElement.querySelector('b').textContent = v; sfx.slide?.(); preds.delete(k); changed(d.name); });
  });
  // dự đoán
  const pi = $('#predText'); if (pi) pi.oninput = () => preds.set(k, pi.value);
  if (pi) pi.onkeydown = (e) => { if (e.key === 'Enter' && pi.tagName === 'INPUT') { e.preventDefault(); doActivate(t, q); } };
  $$('.pred-choices button').forEach(b => b.onclick = () => { preds.set(k, +b.dataset.i); $$('.pred-choices button').forEach(x => x.classList.toggle('on', x === b)); sfx.select(); });
  const pool = (q.defs || []).find(d => d.kind === 'list');
  $$('.seq-pool button[data-p]').forEach(b => b.onclick = () => { const arr = Array.isArray(preds.get(k)) ? preds.get(k) : []; arr.push(+b.textContent); preds.set(k, arr); sfx.select(); rerenderPred(t, q); });
  $$('.seq-out button').forEach(b => b.onclick = () => { const arr = preds.get(k) || []; arr.splice(+b.dataset.r, 1); preds.set(k, arr); rerenderPred(t, q); });
  const clr = $('.seq-pool [data-clear]'); if (clr) clr.onclick = () => { preds.set(k, []); rerenderPred(t, q); };
  void pool;
  const act = $('#btnAct'); if (act) act.onclick = () => doActivate(t, q);
  const eo = $('#btnExpOpen'); if (eo) eo.onclick = () => { exploreOpen = true; benchSig = ''; renderBench(); };
  const ex = $('#btnExplore'); if (ex) ex.onclick = () => doExplore(t, q);
}
function rerenderPred(t, q) { const el = $('#predIn'); if (!el) return; el.innerHTML = predHtml(t, q); bindLab(t, q); }
function predValue(t, q) {
  const v = preds.get(tkey(t.i));
  if (q.answer === 'choice') return typeof v === 'number' ? v : null;
  if (q.answer === 'list') return Array.isArray(v) ? (v.length ? v : null) : (typeof v === 'string' && v.trim() ? v : null);
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}
function doActivate(t, q) {
  if (sending || !canAct(t)) return;
  const pred = predValue(t, q);
  if (pred === null) { toast('Em hãy nhập dự đoán trước khi kích hoạt nhé!', 'err'); $('#predIn')?.classList.remove('shake'); void $('#predIn')?.offsetWidth; $('#predIn')?.classList.add('shake'); return; }
  if (q.answer === 'list') { const ld = q.defs.find(d => d.kind === 'list'); if (ld && Array.isArray(pred) && pred.length !== editOf(t)[ld.name].length) return toast('Em hãy xếp đủ tất cả các số nhé!', 'err'); }
  const P = editOf(t);
  sending = true; const b = $('#btnAct'); b?.classList.add('pull');
  cue('activate'); vibrate([20, 30, 60]); stage?.fx({ type: 'activate' });
  sock.emit('player:activate', { round: lab.round, task: t.i, params: P, pred }, (r) => {
    sending = false; b?.classList.remove('pull');
    if (r.error) { if (r.needNew) highlightParams(); toast(r.error, 'err'); sfx.nope?.(); return; }
    playResult(t, r.sim, P, () => {
      if (r.correct) { cue('correct'); sfx.correct?.(); vibrate([30, 40, 30]); burst('ok', `<b>${r.tries === 1 ? 'DỰ ĐOÁN CHUẨN!' : 'THÀNH CÔNG!'}</b><span>+${r.points} điểm</span>`); stage?.fx({ type: 'correct' }); stage?.face('laugh', 2000);
        if (r.item) setTimeout(() => { sfx.item?.(); toast(`Nhận trang bị: ${L.ITEMS[r.item]?.name || ''}`, 'ok'); }, 1000); }
      else { sfx.nope?.(); vibrate(70); burst('no', `<b>KHÁC DỰ ĐOÁN!</b><span>${esc(r.message || '')}</span>`); stage?.face('oops', 1800); if (r.needNew) highlightParams(); }
      const m = $('#actMsg'); if (m && !r.correct) m.innerHTML = `<span class="no">${esc(r.message || '')}</span>`;
    });
  });
}
function highlightParams() { const el = $('#params'); if (!el) return; el.classList.remove('glow'); void el.offsetWidth; el.classList.add('glow'); }
function doExplore(t, q) {
  if (sending) return; const P = editOf(t); sending = true;
  sfx.lever?.(); sock.emit('player:explore', { round: lab.round, task: t.i, params: P }, (r) => {
    sending = false; if (r.error) return toast(r.error, 'err');
    playResult(t, r.sim, P, () => { const m = $('#expMsg'); if (m) { m.innerHTML = `<b>Kết quả: ${esc(r.sim?.display || '')}</b>${r.explanation ? `<div>${rich(r.explanation)}</div>` : ''}`; renderMath(m); } sfx.bubbles?.(); });
  });
}
// chiếu mô phỏng: hoạt cảnh chạy từ 0 → 1 theo đúng kết quả máy chủ gửi về
function playResult(t, sim, P, done) {
  const k = tkey(t.i);
  if (!sim) { done && done(); return; }
  const dur = Math.max(900, simDuration(t.q, sim) * 1000);
  shown.set(k, { sim, params: structuredClone(P), start: performance.now(), dur, kind: 'run', done });
  sfx.machine?.(Math.min(3, dur / 1000));
}
function simLoop() {
  requestAnimationFrame(simLoop);
  const cv = $('#simCv'); if (!cv || !lab) return;
  const t = lab.tasks[cur]; if (!t || t.type !== 'lab') return;
  const r = cv.getBoundingClientRect(); if (!r.width) return;
  const dpr = Math.min(2, devicePixelRatio || 1); const W = Math.round(r.width * dpr), H = Math.round(r.height * dpr);
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const c = cv.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, H);
  const k = tkey(t.i); const P = editOf(t); let s = shown.get(k);
  // khôi phục kết quả lần kích hoạt gần nhất (ví dụ sau khi tải lại trang) nếu thông số chưa đổi
  if (!s && t.last?.sim && L.paramsKey(t.last.sim.params || {}) === L.paramsKey(P)) { s = { sim: t.last.sim, params: P, start: 0, dur: 1, kind: 'idle' }; shown.set(k, s); }
  const now = performance.now(); let kk = 1;
  if (s && s.kind === 'run') { kk = Math.min(1, (now - s.start) / s.dur); if (kk >= 1 && s.done) { const f = s.done; s.done = null; f(); } }
  const scale = Math.min(W / 640, H / 380); c.save(); c.scale(scale, scale);
  try { drawSim(c, { x: 0, y: 0, w: W / scale, h: H / scale }, t.q, s ? s.params : P, s ? s.sim : null, kk, now / 1000); } catch (e) { console.error(e); }
  c.restore();
  const tag = $('#simTag'); if (tag) { const txt = s ? (kk < 1 ? 'Cỗ máy đang chạy…' : `Kết quả: ${s.sim.display}`) : 'Chưa kích hoạt – kết quả là bí mật!'; if (tag.textContent !== txt) tag.textContent = txt; tag.classList.toggle('res', !!s && kk >= 1); }
}

// ---- câu hỏi thường (trắc nghiệm, đúng/sai, điền khuyết, nối, sắp xếp…) trong khu vực tổng hợp
function questionTaskHtml(t, q) {
  const act = canAct(t);
  const status = t.ok ? `<div class="t-status ok">${icon('check')} Chính xác! +${t.points} điểm</div>` : t.done ? `<div class="t-status">Em đã dùng hết lượt – cùng xem đáp án nhé!</div>` : '';
  return `<div class="task panel holo">${questionHeader(q)}
    ${status}
    ${act ? `<div id="ansBox"></div><button class="lever-btn" id="btnAct"><span class="lv"><i></i></span><b>KÍCH HOẠT CỖ MÁY</b><small>Còn ${t.max - t.tries.length} lượt</small></button>` : ph?.phase === 'observe' ? `<div class="observe-note">${icon('eye')} Đọc kỹ câu hỏi. Cần gạt sắp mở…</div>` : ''}
    <div class="act-msg" id="actMsg"></div>
    ${triesHtml(t)}
    ${t.reveal && (t.done || lab.closed) ? `<div class="explain">${icon('book')} <div>${t.reveal.answerText ? `<b>Đáp án: ${rich(t.reveal.answerText, { inline: true })}</b>` : ''}${rich(t.reveal.explanation || '')}</div></div>${t.reveal.resultMedia ? mediaHtml(t.reveal.resultMedia) : ''}` : ''}
  </div>`;
}
function bindQuestion(t, q) {
  const box = $('#ansBox'); ansUI = null;
  if (box) { ansUI = renderAnswerUI(box, q, {}); renderMath(box); }
  const b = $('#btnAct'); if (b) b.onclick = () => {
    if (sending || !ansUI) return; if (!ansUI.isComplete()) return toast('Em hãy hoàn thành câu trả lời trước nhé!', 'err');
    sending = true; b.classList.add('pull'); cue('activate'); vibrate(30);
    sock.emit('player:activate', { round: lab.round, task: t.i, answer: ansUI.getAnswer() }, (r) => {
      sending = false; b.classList.remove('pull');
      if (r.error) return toast(r.error, 'err');
      if (r.correct) { cue('correct'); burst('ok', `<b>CHÍNH XÁC!</b><span>+${r.points} điểm</span>`); stage?.fx({ type: 'correct' }); }
      else { sfx.nope?.(); burst('no', `<b>CHƯA KHỚP!</b><span>${esc(r.message || '')}</span>`); }
    });
  };
}

// ================= Công bố, tổng kết, kết quả =================
function showFeedback() {
  const d = fb && lab && fb.round === lab.round ? fb : fb && ph && fb.round === ph.round ? fb : null;
  if (!d) { showOverlay(`<div class="panel holo center"><h2>Cỗ máy công bố kết quả!</h2><p class="muted">Xem màn hình lớn nhé!</p></div>`, 'reveal'); return; }
  const Z = L.ZONES[d.zone] || L.ZONES.general;
  const cards = d.tasks.map((x, i) => {
    const st = x.stats || {}; const tot = Math.max(1, st.attempted || 0);
    const last = x.history[x.history.length - 1];
    return `<div class="rv-card ${x.ok ? 'ok' : ''}">
      <div class="q-text rich small">${rich(x.text || '')}</div>
      ${last ? `<div class="cmp"><div><small>Dự đoán của em</small><b>${esc(last.pred || '—')}</b></div><i>${x.ok ? '=' : '≠'}</i><div><small>Kết quả thật</small><b>${esc(x.result || last.value || x.answerText || '')}</b></div></div>` : `<div class="cmp none">Em chưa kích hoạt thí nghiệm này${x.result ? ` · Kết quả: <b>${esc(x.result)}</b>` : ''}</div>`}
      ${x.history.length > 1 ? `<div class="hist">${x.history.map((h, j) => `<span class="${h.ok ? 'ok' : 'no'}">${j + 1}. ${h.params ? esc(h.params) + ' → ' : ''}${esc(h.value || h.pred)}</span>`).join('')}</div>` : ''}
      ${x.answerText ? `<div class="ans">Đáp án: ${rich(x.answerText, { inline: true })}</div>` : ''}
      ${x.explanation ? `<div class="explain">${icon('book')} <div>${rich(x.explanation)}</div></div>` : ''}
      ${x.resultMedia ? mediaHtml(x.resultMedia) : ''}
      <div class="class-bar" title="Cả lớp"><i class="f" style="width:${(st.first || 0) / tot * 100}%"></i><i class="l" style="width:${(st.later || 0) / tot * 100}%"></i><i class="m" style="width:${(st.miss || 0) / tot * 100}%"></i></div>
      <div class="class-leg"><span class="f">Đúng ngay ${st.first || 0}</span><span class="l">Thử lại rồi đúng ${st.later || 0}</span><span class="m">Khác ${st.miss || 0}</span></div>
      ${x.ok ? `<div class="pts">+${x.points} điểm</div>` : ''}
    </div>`; }).join('');
  showOverlay(`<div class="reveal-wrap" style="--zc:${Z.color}"><div class="rv-head"><small>${esc(Z.machine)} · Vòng ${d.round}</small><b>KIỂM CHỨNG DỰ ĐOÁN</b></div>${cards}
    ${lab && lab.tasks.some(x => x.type === 'lab') ? `<button class="btn gold" id="btnRvExplore">${icon('flask')} Tự chạy thử thông số khác</button>` : ''}</div>`, 'reveal');
  renderMath($('#ov'));
  const b = $('#btnRvExplore'); if (b) b.onclick = () => { exploreOpen = true; benchSig = ''; hideOverlay(); renderBench(); };
}
function showSummary(p) {
  const s = p.summary; if (!s) return;
  const missed = (s.cards || []).filter(c => c.rate < 50).slice(0, 5);
  showOverlay(`<div class="panel holo center sum-card"><small class="muted">Tổng kết thí nghiệm</small><h2>${esc(s.classTitle)}</h2>
    <div class="big-rate"><b>${s.rate}%</b><span>thí nghiệm cả lớp kiểm chứng thành công</span></div>
    ${missed.length ? `<h3>Cùng xem lại các thí nghiệm khó</h3><div class="miss-list">${missed.map(c => `<div class="miss"><b>${rich(c.text || '', { inline: true })}</b>${c.demo ? `<span>Ví dụ: ${esc(c.demo.paramText)} → <b>${esc(c.demo.display)}</b></span>` : c.answerText ? `<span>Đáp án: ${rich(c.answerText, { inline: true })}</span>` : ''}<i>${c.rate}% thành công</i></div>`).join('')}</div>` : `<p>Cả lớp đã kiểm chứng hầu hết các thí nghiệm. Tuyệt vời!</p>`}</div>`, 'summary');
  renderMath($('#ov'));
}
function showFinal() {
  const d = finalData; if (!d) return;
  const exps = (d.experiments || []).map(x => `<div class="fx-row ${x.ok ? 'ok' : ''}"><i style="--c:${L.ZONES[x.zone]?.color || '#888'}"></i><span>${rich(x.text || '', { inline: true })}</span><b>${x.ok ? (x.tries === 1 ? 'Đúng ngay' : `Đúng ở lần ${x.tries}`) : x.tries ? 'Khác' : '—'}</b></div>`).join('');
  showOverlay(`<div class="panel holo center final-card"><div class="me-av">${avatarSvg(d.avatar, 100, COLORS[d.color ?? 0], d.items)}</div>
    <h2>${esc(d.name)}</h2>
    ${d.titles?.length ? `<div class="titles">${d.titles.map(t => `<span class="title-badge">${icon('trophy')} ${esc(t)}</span>`).join('')}</div>` : ''}
    <div class="fstats"><span>Điểm <b>${d.score}</b></span><span>Hạng <b>${d.rank}</b>/${d.players}</span><span>Thành công <b>${d.correct}</b>/${d.total}</span><span>Đúng ngay lần đầu <b>${d.first}</b></span><span>Lần kích hoạt <b>${d.tries}</b></span>${d.explores ? `<span>Chạy thử tự do <b>${d.explores}</b></span>` : ''}</div>
    ${d.items?.length ? `<div class="items">${d.items.map(k => `<span>${esc(L.ITEMS[k]?.name || k)}</span>`).join('')}</div>` : ''}
    ${exps ? `<h3>Nhật ký thí nghiệm của em</h3><div class="fx-list">${exps}</div>` : ''}
    <p class="muted">${esc(d.classTitle || '')} · Cả lớp thành công ${d.classRate}%</p>
    ${practice ? `<button class="btn neon" onclick="location.reload()">Luyện tiếp</button>` : ''}</div>`, 'final');
  renderMath($('#ov'));
}

// ================= Tiện ích giao diện =================
function burst(kind, html) { const b = $('#burst'); b.className = 'burst ' + kind; b.innerHTML = html; void b.offsetWidth; b.classList.add('show'); clearTimeout(burst.t); burst.t = setTimeout(() => b.classList.add('hidden'), 1900); }
function showOverlay(html, cls = '') { const o = $('#ov'); o.className = 'overlay ' + cls; o.innerHTML = html; o.classList.remove('hidden'); o.scrollTop = 0; }
function hideOverlay() { $('#ov').classList.add('hidden'); }
function vibrate(ms) { try { if (!audioSettings.calm) navigator.vibrate?.(ms); } catch { /* bỏ qua */ } }
function openSettings() {
  const s = audioSettings; $('#sheet').classList.remove('hidden');
  $('#sheetBody').innerHTML = `<h2>Cài đặt</h2>
    <label class="f">Âm lượng nhạc nền</label><input type="range" min="0" max="1" step="0.05" value="${s.music}" id="stMusic">
    <label class="f">Âm lượng hiệu ứng</label><input type="range" min="0" max="1" step="0.05" value="${s.sfx}" id="stSfx">
    <label class="tog"><input type="checkbox" id="stCalm" ${s.calm ? 'checked' : ''}> Giảm hiệu ứng nhấp nháy và rung</label>`;
  $('#stMusic').oninput = (e) => { ensureAudio(); setVolume('music', +e.target.value); };
  $('#stSfx').oninput = (e) => { ensureAudio(); setVolume('sfx', +e.target.value); sfx.select(); };
  $('#stCalm').onchange = (e) => { setCalm(e.target.checked); document.body.classList.toggle('calm', e.target.checked); };
}
document.body.classList.toggle('calm', !!audioSettings.calm);
