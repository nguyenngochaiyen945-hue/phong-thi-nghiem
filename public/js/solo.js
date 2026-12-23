// Chế độ tự luyện: một học sinh làm các thí nghiệm của bộ đề (máy chủ tính kết quả, không có bạn ảo, không lưu vào lịch sử lớp)
import { $, esc, api } from './common.js';
import * as L from './shared/lab.mjs';

const code = new URLSearchParams(location.search).get('ma') || '';
const main = $('#main');
async function start() {
  let d; try { d = await api(`/api/practice/${encodeURIComponent(code)}`); } catch (e) { main.innerHTML = `<div class="panel holo center"><h2>Không mở được bài tự luyện</h2><p>${esc(e.message)}</p></div>`; return; }
  main.innerHTML = `<div class="panel holo stack center"><h2>${esc(d.title)}</h2><p class="muted">${d.count} thí nghiệm và câu hỏi${d.labs ? ` · ${d.labs} mô phỏng` : ''}${[d.subject, d.grade].filter(Boolean).length ? ' • ' + esc([d.subject, d.grade].filter(Boolean).join(' • ')) : ''}</p>
    <div class="zones-row">${(d.zones || []).map(z => `<span style="--c:${L.ZONES[z]?.color || '#888'}">${esc(L.ZONES[z]?.short || '')}</span>`).join('')}</div>
    <p>Giáo sư Siêu Quậy chuẩn bị sẵn các cỗ máy. Em quan sát, chỉnh thông số, dự đoán rồi kích hoạt để kiểm chứng. Sai thì đổi thông số và thử lại!</p>
    <a class="btn neon xl" href="/play?tuhoc=${encodeURIComponent(code)}">Bắt đầu tự luyện</a>
    <p class="muted small">Không cần tài khoản. Kết quả chỉ gửi cho thầy cô đã chia sẻ đường link này.</p></div>`;
}
start();
