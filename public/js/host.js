// Màn hình trình chiếu – Phòng Thí Nghiệm Điên Rồ: phòng thí nghiệm toàn màn hình, Giáo sư Siêu Quậy dẫn chương trình
// (giọng đọc tiếng Việt nếu máy có). Màn hình lớn chiếu mô hình thí nghiệm, tiến độ cả lớp theo thời gian thực,
// rồi kích hoạt cỗ máy với thông số mẫu của giáo viên, so sánh dự đoán của cả lớp, giải thích, tổng kết và trao danh hiệu.
// Khi học sinh đang làm, màn hình lớn KHÔNG hiện kết quả.
import { io } from '/socket.io/socket.io.esm.min.js';
import * as L from './shared/lab.mjs';
import { $, $$, esc, api, toast, icon, copyText, rich, renderMath, confirmBox, mediaHtml } from './common.js';
import { sfx, cue, playMusic, audioSettings, setMuted, setVolume, ensureAudio, speak, stopSpeak, setVoice, hasVoice } from './audio.js';
import { avatarSvg, COLORS } from './art.js';
import { LabStage } from './labstage.js';
import { drawSim, simDuration } from './simview.js';

const code = new URLSearchParams(location.search).get('code');
if (!code) location.href = '/giao-vien';
let st = null, ph = null, offset = 0, info = null, roster = [], timerInt = null, lastTick = -1, sideSig = '';
let screen = null;   // nội dung màn hình lớn trong phòng thí nghiệm
const serverNow = () => Date.now() + offset;
const nameOf = (id) => st?.players.find(p => p.id === id)?.name || roster.find(p => p.id === id)?.name || '';

const stage = new LabStage($('#stageCanvas'), { mode: 'host' });
stage.setScreen((c, box, t) => drawScreen(c, box, t));
function profRead(text, bubble = true) {
  const t = L.speakable(text); if (!t) return;
  if (bubble) stage.say(t.length > 120 ? t.slice(0, 117).replace(/\s+\S*$/, '') + '…' : t, Math.min(9000, 1500 + t.length * 55));
  speak(t, { onStart: () => { stage.prof.talkUntil = performance.now() + 60000; }, onEnd: () => { stage.prof.talkUntil = 0; } });
}

// ================= Màn hình lớn trong phòng thí nghiệm =================
// screen: { kind: 'model' | 'run' | 'text', tasks: [...], idx, start }
function drawScreen(c, box, t) {
  if (!screen || !screen.tasks?.length) return;
  const n = screen.tasks.length; const idx = n > 1 ? Math.floor((performance.now() - screen.start) / 7000) % n : 0;
  const tk = screen.tasks[idx];
  if (n > 1) { c.fillStyle = '#94a3b8'; c.font = '800 16px "Baloo 2", system-ui'; c.textAlign = 'right'; c.textBaseline = 'top'; c.fillText(`Thí nghiệm ${idx + 1}/${n}`, box.x + box.w, box.y - 14); }
  if (tk.view) {
    let k = 1, sim = null;
    if (screen.kind === 'run' && tk.sim) { const dur = Math.max(1200, simDuration(tk.view, tk.sim) * 1000); const el = performance.now() - screen.start - 900 - idx * 0; k = Math.max(0, Math.min(1, el / dur)); sim = el > 0 ? tk.sim : null; }
    drawSim(c, box, tk.view, tk.params || {}, sim, k, t);
  } else drawTextCard(c, box, tk);
}
function drawTextCard(c, b, tk) {
  c.fillStyle = '#0f172a'; c.fillRect(b.x, b.y, b.w, b.h);
  const Z = L.ZONES[tk.zone] || L.ZONES.general;
  c.fillStyle = Z.color; c.font = '900 26px "Baloo 2", system-ui'; c.textAlign = 'left'; c.textBaseline = 'top'; c.fillText(screen.kind === 'run' ? 'ĐÁP ÁN' : 'CÂU HỎI', b.x + 20, b.y + 14);
  const txt = String(screen.kind === 'run' && tk.answerText ? tk.answerText : tk.text || '').replace(/[*_`#$]/g, '');
  c.fillStyle = '#f8fafc'; c.font = '800 30px "Baloo 2", system-ui';
  const words = txt.split(/\s+/); let line = '', y = b.y + 64;
  for (const w of words) { const tt = line ? line + ' ' + w : w; if (c.measureText(tt).width > b.w - 40 && line) { c.fillText(line, b.x + 20, y); y += 40; line = w; if (y > b.y + b.h - 40) break; } else line = tt; }
  if (line && y <= b.y + b.h - 40) c.fillText(line, b.x + 20, y);
}

// ================= Kết nối & điều khiển âm thanh =================
const soundIco = () => { $('#bSound').innerHTML = icon(audioSettings.muted ? 'mute' : 'sound'); }; soundIco();
const voiceIco = () => { $('#bVoice').innerHTML = icon('mic'); $('#bVoice').classList.toggle('off', !audioSettings.voice); $('#bVoice').title = audioSettings.voice ? 'Giọng giáo sư: bật' : 'Giọng giáo sư: tắt'; }; voiceIco();
$('#bSound').onclick = () => { ensureAudio(); setMuted(!audioSettings.muted); soundIco(); if (audioSettings.muted) stopSpeak(); };
$('#bVoice').onclick = () => { setVoice(!audioSettings.voice); voiceIco(); if (audioSettings.voice && !hasVoice()) toast('Máy này chưa có giọng đọc tiếng Việt – giáo sư sẽ nói bằng bong bóng chữ.', ''); };
$('#bVol').value = audioSettings.music; $('#bVol').oninput = (e) => { ensureAudio(); setVolume('music', +e.target.value); };
$('#bFull').innerHTML = icon('full'); $('#bFull').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.(); };
document.addEventListener('pointerdown', () => { ensureAudio(); if (ph) musicFor(ph); }, { once: true });

const socket = io({ transports: ['websocket', 'polling'] });
socket.on('connect', () => socket.emit('host:join', code, (r) => { if (r?.error) { toast(r.error, 'err'); setTimeout(() => { location.href = '/giao-vien'; }, 2000); } }));
socket.on('disconnect', () => toast('Mất kết nối máy chủ – đang kết nối lại…', 'err'));
api(`/api/rooms/${code}/info`).then(r => { info = r; $('#qrImg').src = r.qr; $('#qrBig').src = r.qr; $('#joinHost').textContent = r.url.replace(/^https?:\/\//, '').replace(/\?.*/, ''); $('#bigCode').textContent = r.code; $('#qrCode2').textContent = r.code; $('#tCode').textContent = r.code; }).catch(e => toast(e.message, 'err'));
$('#bQrBig').onclick = () => $('#qrFull').classList.remove('hidden');
$('#qrFull').onclick = () => $('#qrFull').classList.add('hidden');
$('#bCopy').onclick = () => { if (info) copyText(info.url).then(() => toast('Đã sao chép đường link', 'ok')); };

socket.on('state', (s) => {
  const prevN = st?.players.length || 0; st = s;
  $('#tPlayers').textContent = s.connectedCount;
  if (s.players.length > prevN && s.phase === 'lobby') { sfx.select(); stage.fx({ type: 'join' }); }
  renderLobby(); renderControls();
  stage.setRoster(s.players.filter(p => p.connected).map(p => ({ avatar: p.avatar, color: p.color, items: p.items })));
  if (['observe', 'lab'].includes(s.phase) && s.round_) renderSide(s.round_);
});
socket.on('roster', (l) => { roster = l; renderLobby(); });
socket.on('phase', (p) => { const prev = ph; ph = p; offset = p.serverNow - Date.now(); onPhase(p, prev); });
socket.on('fx', (e) => {
  stage.fx(e);
  if (e.type === 'correct') feed(`${e.name} ${e.tries === 1 ? 'dự đoán chuẩn ngay lần đầu!' : `kiểm chứng thành công ở lần ${e.tries}!`}`, 'ok');
  else if (e.type === 'event') { feed(e.line, 'event'); profRead(e.line, false); }
});

// ================= Giai đoạn =================
function musicFor(p) {
  const m = { lobby: 'lab', intro: 'lab', observe: 'labthink', lab: 'labthink', reveal: 'lab', summary: 'lab', results: 'results', ended: 'results' }[p.phase] ?? null;
  playMusic(p.paused ? 'labthink' : m);
}
function onPhase(p, prev) {
  const changed = !prev || prev.phase !== p.phase || prev.round !== p.round;
  const Z = L.ZONES[p.zone] || L.ZONES.general;
  document.body.dataset.phase = p.phase; document.body.style.setProperty('--zc', Z.color);
  $('#tPhase').textContent = p.paused ? 'Tạm dừng' : (L.PHASES[p.phase] || p.name || '');
  $('#tRound').textContent = p.total && p.round && ['observe', 'lab', 'reveal'].includes(p.phase) ? `Vòng ${Math.min(p.round, p.total)}/${p.total}` : '';
  $('#tModeBox').classList.toggle('hidden', !['observe', 'lab', 'reveal'].includes(p.phase)); $('#tMode').textContent = Z.short; $('#tModeBox').style.setProperty('--mc', Z.color);
  ['lobby', 'intro', 'side', 'summary', 'results'].forEach(id => $('#' + id).classList.add('hidden'));
  if (changed) stage.setPhase(p.phase, { zone: p.zone, round: p.round, total: p.total });
  stage.setPanel(['observe', 'lab', 'reveal'].includes(p.phase) ? 0.36 : 0);
  musicFor(p);
  clearInterval(timerInt); lastTick = -1;
  const tick = () => {
    const l = p.until && !p.paused ? Math.max(0, Math.ceil((p.until - serverNow()) / 1000)) : null;
    const show = l != null && p.phase !== 'ended';
    $('#tTimerBox').classList.toggle('hidden', !show); $('#tTimer').textContent = l ?? '';
    $('#tTimerBox').classList.toggle('low', show && l <= 5 && p.phase === 'lab');
    if (show && l <= 5 && l > 0 && l !== lastTick && p.phase === 'lab') { lastTick = l; sfx.countdown?.(l); }
  };
  tick(); timerInt = setInterval(tick, 250);
  renderControls();
  if (p.paused) stage.say('Tạm dừng một chút nhé, các nhà khoa học!', 3000);
  switch (p.phase) {
    case 'lobby': $('#lobby').classList.remove('hidden'); renderLobby(); screen = null; break;
    case 'intro': showIntro(p); if (changed) { sfx.fanfare?.(); setTimeout(() => profRead(L.MC_LINES.intro), 600); } break;
    case 'observe': case 'lab':
      $('#side').classList.remove('hidden'); sideSig = '';
      if (p.host) { setModelScreen(p.host, changed); renderSide(p.host); }
      if (changed && p.phase === 'observe') setTimeout(() => profRead(p.observe?.lead || 'Quan sát thật kỹ nhé!'), 1200);
      if (changed && p.phase === 'lab') { sfx.start?.(); profRead(p.lab?.lead || 'Kéo cần gạt nào!'); }
      break;
    case 'reveal': $('#side').classList.remove('hidden'); if (p.reveal) { showReveal(p.reveal); if (changed) readReveal(p.reveal); } break;
    case 'summary': showSummary(p.summary); if (changed) { sfx.reveal?.(); if (p.summary) setTimeout(() => profRead(`Cả lớp kiểm chứng thành công ${p.summary.rate} phần trăm thí nghiệm. Danh hiệu: ${p.summary.classTitle}!`), 800); } break;
    case 'results': case 'ended': showResults(p.results); if (changed && p.phase === 'results') readTitles(p.results); break;
  }
}
function setModelScreen(h, changed) {
  const tasks = h.tasks.map(tk => ({ view: tk.view, params: tk.demoParams, text: tk.text, zone: tk.zone }));
  if (changed || !screen || screen.kind !== 'model' || screen.round !== h.round) screen = { kind: 'model', tasks, start: performance.now(), round: h.round };
}
function showIntro(p) {
  const plan = (p.intro?.plan || []).map((x, i) => { const Z = L.ZONES[x.zone] || L.ZONES.general; return `<div class="pl-step" style="--mc:${Z.color}"><b>${i + 1}</b><span>${esc(Z.short)}</span>${x.event ? `<i>${esc(L.EVENTS[x.event]?.name || '')}</i>` : ''}</div>`; }).join('');
  $('#intro').classList.remove('hidden');
  $('#intro').innerHTML = `<div class="panel holo intro-panel"><h2>Chuyện gì sẽ xảy ra?</h2>
    <div class="rules3"><div>${icon('eye')}<b>Quan sát</b> mô hình và các thông số</div><div>${icon('settings')}<b>Điều chỉnh</b> thanh trượt, công tắc trên máy em</div><div>${icon('target')}<b>Dự đoán</b> rồi kéo cần gạt kích hoạt</div><div>${icon('book')}<b>Kiểm chứng</b>: cỗ máy chạy thật và giải thích</div></div>
    <p class="center">Sai không bị loại – hãy đổi thông số và thử lại! Đoán đúng ngay lần đầu được nhiều điểm nhất.</p>
    ${plan ? `<div class="plan-row">${plan}</div>` : ''}</div>`;
}
// bảng bên phải khi đang thí nghiệm: câu hỏi + tiến độ của cả lớp (không lộ kết quả)
function renderSide(h) {
  const sig = JSON.stringify([ph?.phase, h.round, h.tasks.map(t => [t.progress.tried, t.progress.ok, t.progress.done, t.progress.connected])]);
  if (sig === sideSig) return; sideSig = sig;
  const Z = L.ZONES[h.zone] || L.ZONES.general;
  let doneAll = 0, conn = 0;
  $('#side').innerHTML = `<div class="side-head" style="--mc:${Z.color}"><b>${esc(Z.machine)}</b><span>${esc(Z.desc)}</span></div>
    <div class="side-list one">${h.tasks.map((t, i) => { const p = t.progress; const tot = Math.max(1, p.connected || p.total); doneAll += p.done; conn += tot;
      return `<div class="lab-card" style="--tc:${Z.color}">
        ${h.tasks.length > 1 ? `<small class="muted">Thí nghiệm ${i + 1}</small>` : ''}
        <div class="lc-q rich">${rich(t.text || '')}</div>${t.media ? mediaHtml(t.media) : ''}
        ${t.view ? `<div class="lc-params">${(t.view.defs || []).map(d => `<span>${esc(d.label)}${d.fixed ? ' (cố định)' : ''}</span>`).join('')}</div>` : ''}
        ${ph?.phase === 'lab' ? `<div class="lc-prog"><div><b>${p.tried}</b><small>đã kích hoạt</small></div><div><b>${p.ok}</b><small>thành công</small></div><div><b>${p.first}</b><small>đúng ngay</small></div><div><b>${p.tries}</b><small>lượt chạy</small></div></div>
          <div class="st-prog big"><i style="width:${p.done / tot * 100}%"></i></div>` : `<div class="lc-wait">${icon('eye')} Quan sát mô hình – cần gạt sắp mở!</div>`}
      </div>`; }).join('')}</div>`;
  renderMath($('#side'));
  stage.setProgress(conn ? doneAll / conn : 0);
}
// công bố: màn hình lớn chạy thí nghiệm với thông số mẫu; bảng bên phải so sánh dự đoán của cả lớp
function showReveal(r) {
  screen = { kind: 'run', start: performance.now(), round: r.round, tasks: r.cards.map(cd => ({ view: cd.view, params: cd.demo?.params || {}, sim: cd.demo?.sim || null, text: cd.text, zone: cd.zone, answerText: cd.answerText })) };
  const Z = L.ZONES[r.zone] || L.ZONES.general;
  $('#side').innerHTML = `<div class="side-head" style="--mc:${Z.color}"><b>Kiểm chứng – vòng ${r.round}</b><span>So sánh dự đoán của cả lớp với kết quả thật</span></div>
    <div class="side-list one">${r.cards.map(cd => { const s = cd.stats; const tot = Math.max(1, s.attempted);
      return `<div class="lab-card rv" style="--tc:${Z.color}">
        <div class="lc-q rich small">${rich(cd.text || '')}</div>
        ${cd.demo ? `<div class="demo"><code>${esc(cd.demo.paramText)}</code><span>→</span><b>${esc(cd.demo.sim.display)}</b></div>` : cd.answerText ? `<div class="demo"><span>Đáp án:</span><b>${rich(cd.answerText, { inline: true })}</b></div>` : ''}
        <div class="cmp-chart"><div class="f" style="--w:${s.first / tot * 100}%"><span>Đúng ngay</span><i></i><b>${s.first}</b></div><div class="l" style="--w:${s.later / tot * 100}%"><span>Thử lại rồi đúng</span><i></i><b>${s.later}</b></div><div class="m" style="--w:${s.miss / tot * 100}%"><span>Khác dự đoán</span><i></i><b>${s.miss}</b></div>${s.none ? `<div class="n" style="--w:${s.none / Math.max(1, s.total) * 100}%"><span>Chưa thử</span><i></i><b>${s.none}</b></div>` : ''}</div>
        ${cd.samples?.length ? `<div class="samples"><small>Một vài dự đoán (ẩn danh):</small>${cd.samples.map(x => `<div class="${x.ok ? 'ok' : 'no'}"><code>${esc(x.params)}</code><span>đoán <b>${esc(x.pred)}</b></span><span>→ <b>${esc(x.value)}</b></span><em>${x.ok ? '✓' : '✗'}</em></div>`).join('')}</div>` : ''}
        ${cd.explanation ? `<div class="rv-exp">${icon('book')} ${rich(cd.explanation)}</div>` : ''}
        ${cd.resultMedia ? mediaHtml(cd.resultMedia) : ''}
      </div>`; }).join('')}</div>`;
  renderMath($('#side'));
}
function readReveal(r) {
  const cd = r.cards[0]; if (!cd) return;
  const rate = cd.stats.rate;
  const line = (rate >= 70 ? L.MC_LINES.good : L.MC_LINES.bad); const pick = line[r.round % line.length];
  setTimeout(() => profRead(`${cd.demo ? `Kết quả là ${cd.demo.sim.display}. ` : ''}${pick} ${rate} phần trăm cả lớp kiểm chứng thành công.`), 2600);
}
function showSummary(s) {
  if (!s) return; screen = null;
  $('#summary').classList.remove('hidden');
  const missed = s.cards.filter(c => c.rate < 50);
  $('#summary').innerHTML = `<div class="panel holo sum-panel"><div class="sum-top"><div class="big-rate"><b>${s.rate}%</b><span>thí nghiệm kiểm chứng thành công</span></div><div><small class="muted">Danh hiệu của lớp${s.className ? ` ${esc(s.className)}` : ''}</small><h2>${esc(s.classTitle)}</h2></div></div>
    <h3>Bức tường kết quả thí nghiệm</h3>
    <div class="exp-wall">${s.cards.slice().sort((a, b) => a.rounds[0] - b.rounds[0]).map(c => { const Z = L.ZONES[c.zone] || L.ZONES.general; const tot = Math.max(1, c.attempted);
      return `<div class="ew" style="--tc:${Z.color}"><small>${esc(Z.short)}</small><div class="rich">${rich(c.text || '', { inline: true })}</div>${c.demo ? `<div class="demo"><code>${esc(c.demo.paramText)}</code> → <b>${esc(c.demo.display)}</b></div>` : c.answerText ? `<div class="demo">Đáp án: <b>${rich(c.answerText, { inline: true })}</b></div>` : ''}
        <div class="class-bar"><i class="f" style="width:${c.first / tot * 100}%"></i><i class="l" style="width:${c.later / tot * 100}%"></i><i class="m" style="width:${c.miss / tot * 100}%"></i></div><b class="pct">${c.rate}%</b></div>`; }).join('')}</div>
    ${missed.length ? `<h3>Cùng xem lại</h3><div class="miss-list small">${missed.slice(0, 4).map(c => `<div class="miss"><b>${rich(c.text || '', { inline: true })}</b><span>${rich(c.explanation || '', { inline: true })}</span><i>${c.rate}% thành công</i></div>`).join('')}</div>` : ''}</div>`;
  renderMath($('#summary'));
}
function showResults(r) {
  if (!r) return; screen = null;
  $('#results').classList.remove('hidden');
  const who = (p) => p ? `<div class="who">${avatarSvg(p.avatar, 64, COLORS[p.color ?? 0], p.items)}<b>${esc(p.name)}</b><small>${p.score} điểm · ${p.correct} thí nghiệm</small></div>` : '';
  $('#results').innerHTML = `<div class="panel holo res-panel"><h2>${esc(r.classTitle)}</h2>
    <div class="titles4">${r.titles.map((t, i) => `<div class="t4" style="--d:${i * 0.35}s">${icon('trophy')}<h3>${esc(t.name)}</h3>${who(t.player)}<p>${esc(t.desc)}</p></div>`).join('')}</div>
    <div class="res-cols"><div><h3>Bảng vàng nhà khoa học</h3>${(r.board || []).slice(0, 8).map((p, i) => `<div class="rteam" style="--tc:${COLORS[p.color ?? 0]}"><b>${i + 1}</b>${avatarSvg(p.avatar, 26, COLORS[p.color ?? 0])}<span>${esc(p.name)}</span><i>${p.first} đúng ngay</i><em>${p.score}</em></div>`).join('') || '<p class="muted">Chưa có điểm.</p>'}</div>
    <div><h3>Kết quả các thí nghiệm</h3><div class="card-bars">${(r.wall || []).map(c => `<div><span>${esc(String(c.text || '').replace(/[*_`$#]/g, '').slice(0, 40))}</span><i style="width:${c.rate}%;--h:${c.rate * 1.2}"></i><b>${c.rate}%</b></div>`).join('')}</div>
      <p class="muted small">${r.players} học sinh · ${r.totals.tries} lần kích hoạt · ${r.totals.explores} lần chạy thử tự do</p></div></div></div>`;
}
function readTitles(r) {
  if (!r) return;
  const parts = r.titles.map(t => `${t.name}: ${t.player ? t.player.name : ''}`);
  setTimeout(() => profRead(`Xin chúc mừng các nhà khoa học! ${parts.join('. ')}.`), 1400);
}
function renderLobby() {
  if (!st || st.phase !== 'lobby') return;
  const list = st.players;
  $('#plTitle').textContent = list.length ? `${list.length} nhà khoa học nhí đã vào phòng` : 'Đang chờ các nhà khoa học nhí…';
  $('#estTxt').textContent = `${st.total} vòng · khoảng ${Math.round(st.estimateSec / 60)} phút`;
  $('#plist').innerHTML = list.map(p => `<button class="pl ${p.connected ? '' : 'off'}" data-id="${p.id}">${avatarSvg(p.avatar, 40, COLORS[p.color ?? 0], p.items)}<span>${esc(p.name)}</span></button>`).join('');
  $$('#plist .pl').forEach(b => b.onclick = async () => { if (await confirmBox(`Mời ${nameOf(+b.dataset.id)} ra khỏi phòng?`, 'Mời ra')) socket.emit('host:kick', +b.dataset.id); });
}
function feed(text, kind = '') {
  const el = document.createElement('div'); el.className = 'feed-item ' + kind; el.textContent = text;
  const f = $('#feed'); f.prepend(el); while (f.children.length > 4) f.lastChild.remove();
  setTimeout(() => el.classList.add('out'), 5200); setTimeout(() => el.remove(), 6000);
}
function renderControls() {
  if (!st) return; const p = st.phase; const live = ['intro', 'observe', 'lab', 'reveal', 'summary'].includes(p);
  $('#cStart').classList.toggle('hidden', p !== 'lobby'); $('#cStart').disabled = st.players.length < 1;
  $('#cStart').title = st.players.length < 1 ? 'Chưa có học sinh nào trong phòng' : '';
  $('#cLock').textContent = st.locked ? 'Mở khóa phòng' : 'Khóa phòng';
  $('#cLock').classList.toggle('hidden', ['results', 'ended'].includes(p));
  $('#cPause').classList.toggle('hidden', !['observe', 'lab', 'reveal'].includes(p)); $('#cPause').textContent = st.paused ? 'Tiếp tục' : 'Tạm dừng';
  $('#cNext').classList.toggle('hidden', !live && p !== 'results');
  $('#cNext').textContent = { results: 'Kết thúc buổi chơi', observe: 'Mở cần gạt ngay', lab: 'Kết thúc thí nghiệm', reveal: 'Vòng tiếp theo', summary: 'Trao danh hiệu', intro: 'Bỏ qua giới thiệu' }[p] || 'Bỏ qua bước này';
  $('#cExtend').classList.toggle('hidden', p !== 'lab' || st.paused);
  $('#cBoard').classList.toggle('hidden', p === 'lobby' || p === 'ended'); $('#cBoard').textContent = st.leaderboardVisible ? 'Ẩn xếp hạng trên máy HS' : 'Hiện xếp hạng trên máy HS';
  $('#cEnd').classList.toggle('hidden', !live || p === 'summary');
  $('#cReport').classList.toggle('hidden', !['results', 'ended'].includes(p));
}
const Hx = (ev, arg) => new Promise(res => socket.emit(ev, arg, (r) => { if (r?.error) toast(r.error, 'err'); res(r); }));
$('#cStart').onclick = () => { ensureAudio(); Hx('host:start'); };
$('#cLock').onclick = () => Hx('host:lock', !st?.locked);
$('#cPause').onclick = () => Hx(st?.paused ? 'host:resume' : 'host:pause');
$('#cNext').onclick = () => Hx('host:next');
$('#cExtend').onclick = () => Hx('host:extend', 15);
$('#cBoard').onclick = () => Hx('host:leaderboard', !st?.leaderboardVisible);
$('#cEnd').onclick = async () => { if (await confirmBox('Kết thúc sớm? Điểm các em đã có được giữ nguyên, các vòng còn lại sẽ bỏ qua và chuyển sang tổng kết.', 'Kết thúc')) Hx('host:end'); };
$('#cReport').onclick = () => { if (st?.sessionId) window.open(`/giao-vien#bao-cao/${st.sessionId}`, '_blank'); };
