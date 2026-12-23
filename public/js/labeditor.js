// Phần soạn riêng cho dạng “Thí nghiệm dự đoán”: mẫu mô phỏng, chương trình / biểu thức / quy tắc, bảng thông số,
// và khu chạy thử – kết quả do máy chủ tính thật từ thông số (cùng hàm dùng khi chơi), có hoạt cảnh như học sinh thấy.
import { $, $$, esc, api, toast, modal, icon, rich, renderMath, mediaHtml } from './common.js';
import * as L from './shared/lab.mjs';
import { drawSim, simDuration } from './simview.js';

const SAMPLE = {
  code: { code: 'x = {x}\ntong = 0\nfor i in range(1, x + 1):\n    tong = tong + i\nprint(tong)', explanation: 'Vòng lặp cộng các số từ 1 đến {x}, nên chương trình in ra {ketqua}.' },
  formula: { expr: 'a * b', unit: 'cm²', explanation: 'Diện tích hình chữ nhật = dài × rộng = {a} × {b} = {ketqua}.' },
  circuit: { expr: '(A AND B) OR C', explanation: 'Đèn sáng khi cả A và B cùng bật, hoặc khi C bật.' },
  float: { explanation: 'Vật nổi khi khối lượng riêng của vật nhỏ hơn của chất lỏng, chìm khi lớn hơn.' },
  water: { explanation: 'Ở áp suất thường, nước đông đặc ở 0 °C và sôi ở 100 °C. Với {t} °C nước ở trạng thái: {ketqua}.' },
  lever: { explanation: 'Đòn bẩy cân bằng khi m₁ × d₁ = m₂ × d₂. Bên nào có tích lớn hơn sẽ chìm xuống.' },
  mix: { explanation: 'Trộn hai màu gốc cho màu bậc hai: Đỏ + Vàng = Cam, Vàng + Lam = Lục, Đỏ + Lam = Tím.' },
  fall: { explanation: 'Thời gian rơi t = √(2h / g) = √(2 × {h} / 10) ≈ {ketqua}. Vật nặng hay nhẹ đều rơi như nhau khi bỏ qua sức cản.' },
  ohm: { explanation: 'Theo định luật Ôm I = U / R = {U} / {R} = {ketqua}.' },
  bubble: { explanation: 'Mỗi lượt nổi bọt đưa số lớn nhất còn lại về cuối dãy. Sau {k} lượt dãy là {ketqua}.' },
  selection: { explanation: 'Mỗi bước chọn số nhỏ nhất còn lại và đổi lên đầu phần chưa xếp. Sau {k} bước: {ketqua}.' },
  bsearch: { explanation: 'Tìm kiếm nhị phân so sánh với phần tử giữa rồi bỏ đi một nửa dãy, nên chỉ cần {ketqua}.' },
  linear: { explanation: 'Tìm kiếm tuần tự so sánh lần lượt từ đầu dãy cho tới khi gặp {x}: {ketqua}.' },
  rules: { rules: [{ when: 't >= 40', then: 'Kem chảy thành nước' }, { when: 't >= 20', then: 'Kem mềm ra' }], otherwise: 'Kem vẫn đông cứng', explanation: 'Ở {t} °C: {ketqua}. Nhiệt độ càng cao kem càng nhanh chảy.' },
};
const NUMBER_TPL = (tpl) => L.TEMPLATES[tpl]?.answer === 'number';
const KIND_NAMES = { int: 'Số nguyên', num: 'Số thập phân', bool: 'Công tắc', choice: 'Lựa chọn', list: 'Dãy số', pick: 'Chọn từ dãy' };

export function labDefaults(tpl = 'code') {
  const tp = L.TEMPLATES[tpl]; const s = SAMPLE[tpl] || {};
  return { tpl, zone: tp.zone, params: JSON.parse(JSON.stringify(tp.params)), code: s.code || '', expr: s.expr || '', rules: (s.rules || []).map(r => ({ ...r })), otherwise: s.otherwise || '',
    unit: s.unit || '', decimals: '', tol: 0, g: 10, showExpr: true, allowError: false, hint: '', resultMedia: null, explanation: s.explanation || '' };
}

// ---------- giao diện ----------
export function labEditorHtml(q) {
  const d = q.data; const tpl = d.tpl; const tp = L.TEMPLATES[tpl] || {};
  const defs = L.paramDefs(d);
  const tplBtn = (k) => { const t = L.TEMPLATES[k]; return `<button type="button" data-tpl="${k}" class="${k === tpl ? 'on' : ''}" style="--c:${L.ZONES[t.zone].color}"><b>${esc(t.name)}</b><small>${esc(L.ZONES[t.zone].short)} · ${esc(L.ANSWER_KINDS[t.answer] || '')}</small></button>`; };
  let spec = '';
  if (tpl === 'code') spec = `<label class="f">Chương trình Python (chạy trong trình thông dịch an toàn, có giới hạn bước) – dùng <code>{tên}</code> để chèn thông số, ví dụ <code>x = {x}</code></label>
      <textarea class="input mono" id="lbCode" rows="8" spellcheck="false">${esc(d.code || '')}</textarea>
      <label class="check" style="margin-top:6px"><input type="checkbox" id="lbErr" ${d.allowError ? 'checked' : ''}> Cho phép chương trình báo lỗi (học sinh dự đoán “Lỗi” – dùng cho bài tìm lỗi)</label>
      <p class="muted small">Hỗ trợ: biến, số, chuỗi, danh sách, if/elif/else, for/while, range, len, print, hàm def, phép toán và so sánh. Không có nhập/xuất tệp hay mạng.</p>`;
  else if (tpl === 'formula') spec = `<label class="f">Biểu thức tính kết quả theo thông số (cú pháp Python: + - * / // % **, abs, round, min, max; so sánh cho kết quả Đúng/Sai)</label>
      <input class="input mono" id="lbExpr" value="${esc(d.expr || '')}" placeholder="a * b">
      <label class="check" style="margin-top:6px"><input type="checkbox" id="lbShow" ${d.showExpr !== false ? 'checked' : ''}> Hiện biểu thức cho học sinh trên cỗ máy (bỏ chọn nếu muốn học sinh tự tìm quy luật)</label>`;
  else if (tpl === 'circuit') spec = `<label class="f">Biểu thức logic với các công tắc (AND, OR, NOT, XOR – hoặc and, or, not)</label><input class="input mono" id="lbExpr" value="${esc(d.expr || '')}" placeholder="(A AND B) OR C">`;
  else if (tpl === 'rules') spec = `<label class="f">Quy tắc “nếu … thì …” – xét từ trên xuống, quy tắc đầu tiên đúng quyết định kết quả. Điều kiện dùng tên thông số, ví dụ <code>t >= 40</code>, <code>m > 5 and v < 3</code></label>
      <div class="rules-ed">${(d.rules || []).map((r, i) => `<div class="rr"><input class="input mono" data-rw="${i}" value="${esc(r.when)}" placeholder="Điều kiện"><span>→</span><input class="input" data-rt="${i}" value="${esc(r.then)}" placeholder="Kết quả"><button type="button" class="icon-btn danger" data-rdel="${i}">${icon('trash')}</button></div>`).join('')}</div>
      <div class="row" style="margin-top:6px"><button type="button" class="btn sm ghost" id="lbAddRule">${icon('plus')} Thêm quy tắc</button><div class="grow"><input class="input" id="lbOther" value="${esc(d.otherwise || '')}" placeholder="Trường hợp còn lại → kết quả"></div></div>`;
  else spec = `<p class="muted small">${esc(tp.desc || '')} Máy chủ tính kết quả theo đúng quy luật khoa học của mẫu này.</p>`;
  if (NUMBER_TPL(tpl)) spec += `<div class="grid3" style="margin-top:8px"><div><label class="f">Đơn vị kết quả</label><input class="input" id="lbUnit" maxlength="20" value="${esc(d.unit || '')}" placeholder="${esc(tp.unit || 'vd: cm²')}"></div>
      <div><label class="f">Số chữ số thập phân</label><input class="input" type="number" id="lbDec" min="0" max="4" value="${d.decimals ?? ''}" placeholder="${tp.decimals ?? 2}"></div>
      <div><label class="f">Sai số chấp nhận (0 = theo làm tròn)</label><input class="input" type="number" id="lbTol" min="0" step="any" value="${d.tol || 0}"></div>
      ${tpl === 'fall' ? `<div><label class="f">Gia tốc g (m/s²)</label><input class="input" type="number" id="lbG" min="1" max="100" step="0.1" value="${d.g || 10}"></div>` : ''}</div>`;
  const pRow = (p, i) => `<tr data-pr="${i}">
      <td><input class="input mono" data-pf="name" value="${esc(p.name)}" style="width:70px"></td>
      <td><input class="input" data-pf="label" value="${esc(p.label)}"></td>
      <td><select class="input" data-pf="kind">${Object.entries(KIND_NAMES).map(([k, v]) => `<option value="${k}" ${p.kind === k ? 'selected' : ''}>${v}</option>`).join('')}</select></td>
      ${['int', 'num', 'list'].includes(p.kind) ? `<td><input class="input" type="number" step="any" data-pf="min" value="${p.min}" style="width:70px"></td><td><input class="input" type="number" step="any" data-pf="max" value="${p.max}" style="width:70px"></td>` : '<td></td><td></td>'}
      <td>${p.kind === 'int' || p.kind === 'num' ? `<input class="input" type="number" step="any" data-pf="step" value="${p.step}" style="width:64px">` : p.kind === 'list' ? `<input class="input" type="number" data-pf="len" value="${p.len}" min="2" max="9" style="width:64px" title="Độ dài dãy">` : ''}</td>
      <td>${p.kind === 'bool' ? `<label class="check"><input type="checkbox" data-pf="value" ${p.value ? 'checked' : ''}> bật</label>` : p.kind === 'list' ? `<input class="input mono" data-pf="value" value="${esc(p.value.join(', '))}">` : p.kind === 'choice' ? `<select class="input" data-pf="value">${p.options.map(o => `<option ${o === p.value ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>` : `<input class="input" type="number" step="any" data-pf="value" value="${p.value}" style="width:80px">`}</td>
      <td>${p.kind === 'choice' ? `<input class="input" data-pf="options" value="${esc(p.options.join('; '))}" placeholder="A; B; C" title="Các lựa chọn, cách nhau dấu ;">` : p.kind === 'pick' ? `<select class="input" data-pf="from">${defs.filter(x => x.kind === 'list').map(x => `<option ${x.name === p.from ? 'selected' : ''}>${esc(x.name)}</option>`).join('') || '<option value="">(cần một dãy số)</option>'}</select>` : p.kind === 'list' ? `<label class="check"><input type="checkbox" data-pf="sorted" ${p.sorted ? 'checked' : ''}> luôn tăng dần</label>` : ''}</td>
      <td><label class="check" title="Khóa: học sinh không chỉnh được"><input type="checkbox" data-pf="fixed" ${p.fixed ? 'checked' : ''}> khóa</label></td>
      <td><button type="button" class="icon-btn danger" data-pdel="${i}">${icon('trash')}</button></td></tr>`;
  return `<label class="f">Mẫu mô phỏng (cỗ máy học sinh sẽ vận hành)</label><div class="tpl-grid">${L.TEMPLATE_KEYS.map(tplBtn).join('')}</div>
    <div style="margin-top:12px">${spec}</div>
    <label class="f" style="margin-top:12px">Thông số học sinh điều chỉnh (tối đa 6) – “khóa” để giữ cố định</label>
    <div class="scroll"><table class="ptable"><tr><th>Tên</th><th>Nhãn hiển thị</th><th>Kiểu</th><th>Nhỏ nhất</th><th>Lớn nhất</th><th>Bước / độ dài</th><th>Giá trị mặc định</th><th>Lựa chọn / nguồn</th><th></th><th></th></tr>${defs.map(pRow).join('')}</table></div>
    <div class="row" style="margin-top:6px"><button type="button" class="btn sm ghost" id="lbAddP" ${defs.length >= 6 ? 'disabled' : ''}>${icon('plus')} Thêm thông số</button><button type="button" class="btn sm ghost" id="lbResetP">Khôi phục thông số mẫu</button></div>
    <div class="grid2" style="margin-top:12px"><div><label class="f">Gợi ý cho học sinh (không bắt buộc)</label><input class="input" id="lbHint" maxlength="400" value="${esc(d.hint || '')}" placeholder="Ví dụ: Để ý xem vòng lặp chạy bao nhiêu lần"></div>
      <div><label class="f">Hình ảnh / video minh họa kết quả (hiện khi kiểm chứng)</label><div class="row" style="flex-wrap:nowrap;gap:6px"><label class="btn sm ghost">${icon('upload')}<input type="file" id="lbRFile" accept="image/*,video/*" hidden></label><input class="input grow" id="lbRUrl" placeholder="https://..." value="${esc(d.resultMedia?.url || '')}"></div></div></div>
    <div class="lab-test" style="margin-top:12px"><div><canvas id="lbCv"></canvas><div class="muted small" id="lbPT" style="margin-top:4px"></div></div>
      <div><b>Chạy thử như học sinh</b><div id="lbTry" class="stack" style="margin:6px 0"></div>
        <div class="row"><button type="button" class="btn blue" id="lbRun">${icon('play')} Kích hoạt thử</button><button type="button" class="btn sm ghost" id="lbRand">Thông số ngẫu nhiên</button></div>
        <div id="lbOut" style="margin-top:8px"></div></div></div>`;
}

function tryInputs(defs, vals) {
  return defs.map(p => { const v = vals[p.name]; const id = `data-tp="${esc(p.name)}"`;
    const ctl = p.kind === 'bool' ? `<input type="checkbox" ${id} ${v ? 'checked' : ''}>` : p.kind === 'choice' ? `<select class="input" ${id}>${p.options.map(o => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>` : p.kind === 'list' ? `<input class="input mono" ${id} value="${esc((v || []).join(', '))}">` : `<input class="input" type="number" step="any" ${id} value="${v}">`;
    return `<label class="try-row small"><span>${esc(p.label)} <code>${esc(p.name)}</code>${p.fixed ? ' <span class="badge">khóa</span>' : ''}</span>${ctl}</label>`; }).join('');
}
function readTry(box) {
  const o = {};
  $$('[data-tp]', box).forEach(i => { const n = i.dataset.tp; o[n] = i.type === 'checkbox' ? i.checked : i.tagName === 'SELECT' ? i.value : /,/.test(i.value) || i.classList.contains('mono') ? i.value.split(/[,;\s]+/).filter(Boolean).map(Number) : +i.value; });
  return o;
}
const viewOf = (d, defs, sim) => ({ tpl: d.tpl, defs, answer: sim?.kind || L.TEMPLATES[d.tpl]?.answer, unit: sim?.unit || '', options: sim?.options || null, code: d.code, expr: d.expr, g: d.g || 10 });

// vòng vẽ canvas: mô hình đứng yên → hoạt cảnh kết quả thật
function mountCanvas(cv) {
  const st = { view: null, params: {}, sim: null, start: 0, dur: 1 };
  const loop = (now) => {
    if (!cv.isConnected) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1); const w = cv.clientWidth || 400; const h = cv.clientHeight || 240;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
    if (st.view) { const k = st.sim ? Math.min(1, (now - st.start) / st.dur) : 0; drawSim(c, { x: 8, y: 8, w: w - 16, h: h - 16 }, st.view, st.params, st.sim, k, now / 1000); }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  return { idle(view, params) { Object.assign(st, { view, params, sim: null }); }, run(view, params, sim) { Object.assign(st, { view, params, sim, start: performance.now(), dur: Math.max(900, simDuration(view, sim) * 1000) }); } };
}
async function runLab(d, params) { return api('/api/lab-run', { method: 'POST', body: { data: d, params } }); }
function outHtml(r) {
  if (!r.ok && !r.sim) return `<div class="err">${esc(r.error || 'Không chạy được')}</div>${(r.warnings || []).map(w => `<div class="warn small">${esc(w)}</div>`).join('')}`;
  return `<div class="small muted">Kết quả thật:</div><div class="res">${esc(r.sim.display)}</div>${r.sim.error ? `<div class="err small">${esc(r.sim.error)}</div>` : ''}
    ${r.explanation ? `<div class="explain small rich">${rich(r.explanation)}</div>` : ''}
    ${(r.warnings || []).length ? r.warnings.map(w => `<div class="warn small">${esc(w)}</div>`).join('') : `<div class="ok-txt small">${icon('check')} Thí nghiệm hợp lệ – đã thử ở nhiều bộ thông số.</div>`}`;
}

export function bindLabEditor(box, q, { body, redraw, upload }) {
  const d = q.data;
  const re = () => { collectLab(body, q); redraw(); };
  $$('[data-tpl]', box).forEach(b => b.onclick = () => {
    collectLab(body, q); const keep = { text: q.data.text, media: q.data.media, resultMedia: q.data.resultMedia, hint: q.data.hint };
    const nd = labDefaults(b.dataset.tpl); const oldExp = q.data.explanation; const wasSample = !oldExp || Object.values(SAMPLE).some(s => s.explanation === oldExp);
    q.data = { ...q.data, ...nd, ...keep, explanation: wasSample ? nd.explanation : oldExp };
    const zs = $('#eZone', body); if (zs) zs.value = nd.zone; const ex = $('#eExp', body); if (ex) ex.value = q.data.explanation;
    redraw();
  });
  const add = $('#lbAddRule', box); if (add) add.onclick = () => { collectLab(body, q); if (q.data.rules.length < 10) q.data.rules.push({ when: '', then: '' }); redraw(); };
  $$('[data-rdel]', box).forEach(b => b.onclick = () => { collectLab(body, q); q.data.rules.splice(+b.dataset.rdel, 1); redraw(); });
  $('#lbAddP', box).onclick = () => { collectLab(body, q); const used = new Set(q.data.params.map(p => p.name)); const name = ['x', 'y', 'n', 'm', 'k', 'v', 'p'].find(n => !used.has(n)) || 'z'; q.data.params.push({ name, label: `Thông số ${name}`, kind: 'int', min: 1, max: 10, step: 1, value: 5 }); redraw(); };
  $('#lbResetP', box).onclick = () => { collectLab(body, q); q.data.params = JSON.parse(JSON.stringify(L.TEMPLATES[q.data.tpl].params)); redraw(); };
  $$('[data-pdel]', box).forEach(b => b.onclick = () => { collectLab(body, q); if (q.data.params.length <= 1) return toast('Cần ít nhất 1 thông số', 'err'); q.data.params.splice(+b.dataset.pdel, 1); redraw(); });
  $$('[data-pf="kind"], [data-pf="from"]', box).forEach(s => s.onchange = re);
  $('#lbRFile', box).onchange = async (e) => { const f = e.target.files[0]; if (!f) return; try { collectLab(body, q); const r = await upload(f); q.data.resultMedia = { type: r.type, url: r.url }; toast('Đã tải lên', 'ok'); redraw(); } catch (err) { toast(err.message, 'err'); } };
  // khu chạy thử
  const cv = mountCanvas($('#lbCv', box));
  const defs = L.paramDefs(d); let vals = L.cleanParams(d, {});
  const fillTry = () => { $('#lbTry', box).innerHTML = tryInputs(defs, vals); $('#lbPT', box).textContent = L.paramText(d, vals); cv.idle(viewOf(d, defs, null), vals); };
  fillTry();
  const go = async () => {
    collectLab(body, q); const dd = { ...q.data, text: q.data.text || 'Thử', explanation: $('#eExp', body)?.value || q.data.explanation };
    const out = $('#lbOut', box); out.innerHTML = '<span class="muted small">Đang chạy…</span>';
    try { const r = await runLab(dd, readTry(box)); out.innerHTML = outHtml(r); renderMath(out); if (r.sim) { vals = r.params; $('#lbPT', box).textContent = r.paramText; cv.run(viewOf(dd, r.defs || defs, r.sim), r.params, r.sim); } }
    catch (e) { out.innerHTML = `<div class="err">${esc(e.message)}</div>`; }
  };
  $('#lbRun', box).onclick = go;
  $('#lbRand', box).onclick = () => { collectLab(body, q); vals = L.initialParams(q.data, Math.floor(Math.random() * 1e9), true); fillTry(); go(); };
}

export function collectLab(body, q) {
  const d = q.data; const g = (s) => $(s, body);
  if (!g('.tpl-grid')) return;
  if (g('#lbCode')) d.code = g('#lbCode').value.replace(/\s+$/, '');
  if (g('#lbErr')) d.allowError = g('#lbErr').checked;
  if (g('#lbExpr')) d.expr = g('#lbExpr').value.trim();
  if (g('#lbShow')) d.showExpr = g('#lbShow').checked;
  if (g('.rules-ed')) { d.rules = $$('[data-rw]', body).map(i => ({ when: i.value.trim(), then: ($(`[data-rt="${i.dataset.rw}"]`, body)?.value || '').trim() })); d.otherwise = g('#lbOther').value.trim(); }
  if (g('#lbUnit')) { d.unit = g('#lbUnit').value.trim(); d.decimals = g('#lbDec').value === '' ? '' : +g('#lbDec').value; d.tol = +g('#lbTol').value || 0; }
  if (g('#lbG')) d.g = +g('#lbG').value || 10;
  d.hint = g('#lbHint').value.trim();
  const ru = g('#lbRUrl').value.trim(); d.resultMedia = ru ? { type: /\.(mp4|webm|mov)(\?|$)/i.test(ru) ? 'video' : (d.resultMedia?.url === ru ? d.resultMedia.type : 'image'), url: ru } : null;
  d.params = $$('[data-pr]', body).map(tr => {
    const f = (k) => $(`[data-pf="${k}"]`, tr); const kind = f('kind').value; const p = { name: f('name').value.trim(), label: f('label').value.trim(), kind };
    if (f('min')) p.min = +f('min').value; if (f('max')) p.max = +f('max').value;
    if (f('step')) p.step = +f('step').value; if (f('len')) p.len = +f('len').value;
    if (f('options')) p.options = f('options').value.split(/[;\n]/).map(x => x.trim()).filter(Boolean);
    if (f('from')) p.from = f('from').value; if (f('sorted')) p.sorted = f('sorted').checked;
    const v = f('value'); if (v) p.value = v.type === 'checkbox' ? v.checked : kind === 'list' ? v.value.split(/[,;\s]+/).filter(Boolean).map(Number) : v.tagName === 'SELECT' ? v.value : +v.value;
    if (kind === 'choice' && !p.options) p.options = ['A', 'B'];
    if (kind === 'choice' && v && v.tagName !== 'SELECT') p.value = p.options[0];
    p.fixed = f('fixed').checked;
    // đổi kiểu: bổ sung giá trị hợp lý
    if (kind === 'list' && !Array.isArray(p.value)) { p.value = [5, 2, 8, 1, 9]; p.min = p.min ?? 1; p.max = p.max ?? 20; }
    if ((kind === 'int' || kind === 'num') && typeof p.value !== 'number') p.value = p.min ?? 0;
    return p;
  });
}

// xem trước thí nghiệm: như học sinh thấy (mô hình, thông số mặc định) rồi kích hoạt cho ra kết quả thật
export function labPreview(q) {
  const d = q.data; const defs = L.paramDefs(d);
  const m = modal(`<header><h2>Xem trước thí nghiệm</h2><button class="btn sm ghost" data-close>Đóng</button></header>
    <div class="row small" style="margin-bottom:8px"><span class="zone-chip" style="--c:${(L.ZONES[d.zone] || L.ZONES.general).color}">${esc((L.ZONES[d.zone] || L.ZONES.general).name)}</span><span class="badge">${esc(L.TEMPLATES[d.tpl]?.name || '')}</span><span class="badge gold">${q.points} điểm</span></div>
    <div class="q-text rich">${rich(d.text || '')}</div>${mediaHtml(d.media)}
    <div class="lab-test" style="margin-top:10px"><div><canvas id="pvCv"></canvas><div class="muted small" id="pvPT"></div></div><div><div id="pvTry" class="stack"></div><button class="btn blue" id="pvRun" style="margin-top:8px">${icon('play')} Kích hoạt cỗ máy</button><div id="pvOut" style="margin-top:8px"></div></div></div>`, { wide: true });
  renderMath(m.el);
  const cv = mountCanvas($('#pvCv', m.el)); const vals = L.cleanParams(d, {});
  $('#pvTry', m.el).innerHTML = tryInputs(defs, vals); $('#pvPT', m.el).textContent = L.paramText(d, vals); cv.idle(viewOf(d, defs, null), vals);
  $('#pvRun', m.el).onclick = async () => {
    try { const r = await runLab(d, readTry(m.el)); const out = $('#pvOut', m.el); out.innerHTML = outHtml(r) + (d.resultMedia ? mediaHtml(d.resultMedia) : ''); renderMath(out); if (r.sim) { $('#pvPT', m.el).textContent = r.paramText; cv.run(viewOf(d, r.defs || defs, r.sim), r.params, r.sim); } }
    catch (e) { toast(e.message, 'err'); }
  };
}
