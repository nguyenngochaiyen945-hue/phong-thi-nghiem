// Danh mục trò chơi: nhân vật nhà khoa học và thiết lập mặc định của phòng
'use strict';
const C = require('../../public/js/shared/lab.mjs');

const LOOKS = {
  avatars: Object.fromEntries(Object.entries(C.AVATARS).map(([k, v]) => [k, v.name])),
  colors: ['#ff5fa2', '#3fa9f5', '#ffc83d', '#7ee06a', '#a855f7', '#ff7a3d', '#22d3c5', '#ff4b5c'],
};
function sanitizeLook(l) {
  l = l && typeof l === 'object' ? l : {};
  const idx = (v, n, d) => { v = Math.floor(+v); return Number.isFinite(v) ? Math.max(0, Math.min(n - 1, v)) : d; };
  return { avatar: Object.prototype.hasOwnProperty.call(C.AVATARS, l.avatar) ? l.avatar : 'nova', color: idx(l.color, LOOKS.colors.length, 0) };
}

const DEFAULT_SETTINGS = {
  minutes: 6,                // thời lượng dự kiến
  rounds: 4,                 // số vòng thí nghiệm (mỗi vòng: quan sát 8 s → dự đoán & thử nghiệm 40 s → bùng nổ kết quả 17 s)
  perRound: 1,               // số thí nghiệm mỗi vòng (1–3)
  observeSec: 8,
  labSec: 40,
  revealSec: 17,
  maxTries: 3,               // số lần kích hoạt tối đa cho thí nghiệm có thông số điều chỉnh được
  vary: true,                // mỗi học sinh nhận thông số ban đầu khác nhau (tự suy luận, không chép đáp án)
  zones: [],                 // giới hạn khu vực (rỗng = mọi khu vực)
  events: true,              // tình huống bất ngờ (chỉ giải trí)
  className: '',
  voice: true,               // giáo sư nói bằng giọng tiếng Việt trên màn chiếu
  speedBonus: false,         // thưởng tốc độ nhỏ (tối đa 20%) cho dự đoán đúng ngay lần đầu
  showLeaderboard: true,
  requireStudentCode: false,
};

module.exports = { LOOKS, sanitizeLook, DEFAULT_SETTINGS };
