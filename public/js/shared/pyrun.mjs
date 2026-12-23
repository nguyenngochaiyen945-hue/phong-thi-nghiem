// Trình thông dịch Python thu nhỏ, an toàn – chạy chương trình của giáo viên với thông số của học sinh.
// Không dùng eval/Function, không truy cập mạng hay tệp; giới hạn số bước, độ dài kết quả và kích thước dữ liệu.
// Hỗ trợ: số nguyên/thực, chuỗi, True/False/None, danh sách; + - * / // % ** ; so sánh (chuỗi so sánh), and/or/not, ^ (XOR);
// gán, gán kép (+= -= *= /= //= %=), if/elif/else, for … in range()/danh sách/chuỗi, while, break, continue, pass;
// print(…, sep=, end=), len, abs, min, max, sum, int, float, str, round, sorted, list, bool, math.sqrt/floor/ceil/pi/gcd.

export class PyError extends Error { constructor(msg, line) { super(line ? `Dòng ${line}: ${msg}` : msg); this.line = line || 0; this.plain = msg; } }
export class PyFloat { constructor(v) { this.v = v; } }
const LIMIT = { steps: 20000, out: 4000, list: 10000, trace: 160 };
const KW = new Set(['if', 'elif', 'else', 'for', 'in', 'while', 'break', 'continue', 'pass', 'and', 'or', 'not', 'True', 'False', 'None', 'def', 'return', 'import', 'from', 'class', 'lambda', 'with', 'try', 'except', 'global']);
const OPS = ['**=', '//=', '==', '!=', '<=', '>=', '+=', '-=', '*=', '/=', '%=', '**', '//', '+', '-', '*', '/', '%', '<', '>', '=', '(', ')', '[', ']', ',', ':', '.', '^'];

// ---------------- Tách từ ----------------
export function tokenize(src) {
  const toks = []; const stack = [0];
  const lines = String(src).replace(/\r/g, '').replace(/\t/g, '    ').split('\n');
  lines.forEach((raw, li) => {
    const line = li + 1;
    let i = 0; const s = raw;
    let ind = 0; while (s[ind] === ' ') ind++;
    const rest = s.slice(ind);
    if (!rest.trim() || rest.trim().startsWith('#')) return;
    if (ind > stack[stack.length - 1]) { stack.push(ind); toks.push({ t: 'indent', line }); }
    else { while (ind < stack[stack.length - 1]) { stack.pop(); toks.push({ t: 'dedent', line }); } if (ind !== stack[stack.length - 1]) throw new PyError('Thụt lề không khớp', line); }
    i = ind;
    while (i < s.length) {
      const c = s[i];
      if (c === ' ') { i++; continue; }
      if (c === '#') break;
      if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(s[i + 1] || ''))) {
        let j = i; while (j < s.length && /[0-9_]/.test(s[j])) j++;
        let fl = false;
        if (s[j] === '.' && /[0-9]/.test(s[j + 1] || '')) { fl = true; j++; while (j < s.length && /[0-9]/.test(s[j])) j++; }
        else if (s[j] === '.' && !/[a-zA-Z_]/.test(s[j + 1] || '')) { fl = true; j++; }
        if (/[eE]/.test(s[j] || '') && /[-+0-9]/.test(s[j + 1] || '')) { fl = true; j++; if (/[-+]/.test(s[j])) j++; while (j < s.length && /[0-9]/.test(s[j])) j++; }
        const txt = s.slice(i, j).replace(/_/g, ''); const v = Number(txt);
        toks.push({ t: 'num', v: fl ? new PyFloat(v) : v, line }); i = j; continue;
      }
      if (c === '"' || c === "'") {
        let j = i + 1; let out = '';
        while (j < s.length && s[j] !== c) { if (s[j] === '\\' && j + 1 < s.length) { const n = s[j + 1]; out += n === 'n' ? '\n' : n === 't' ? '\t' : n; j += 2; } else out += s[j++]; }
        if (j >= s.length) throw new PyError('Thiếu dấu đóng chuỗi', line);
        toks.push({ t: 'str', v: out, line }); i = j + 1; continue;
      }
      if (/[a-zA-Z_\u00C0-\u1EF9]/.test(c)) {
        let j = i; while (j < s.length && /[a-zA-Z0-9_\u00C0-\u1EF9]/.test(s[j])) j++;
        const w = s.slice(i, j);
        toks.push({ t: KW.has(w) ? 'kw' : 'name', v: w, line }); i = j; continue;
      }
      const op = OPS.find(o => s.startsWith(o, i));
      if (!op) throw new PyError(`Ký tự lạ “${c}”`, line);
      toks.push({ t: 'op', v: op, line }); i += op.length;
    }
    toks.push({ t: 'nl', line });
  });
  while (stack.length > 1) { stack.pop(); toks.push({ t: 'dedent', line: lines.length }); }
  toks.push({ t: 'eof', line: lines.length });
  return toks;
}

// ---------------- Phân tích cú pháp ----------------
export function parse(src, { expr = false } = {}) {
  const toks = tokenize(src); let p = 0;
  const peek = () => toks[p]; const next = () => toks[p++];
  const is = (t, v) => toks[p].t === t && (v === undefined || toks[p].v === v);
  const eat = (t, v) => { if (!is(t, v)) { const k = toks[p]; throw new PyError(v ? `Thiếu “${v}”` : 'Câu lệnh chưa đúng cú pháp', k.line); } return next(); };
  const UNSUP = { def: 'Chưa hỗ trợ định nghĩa hàm (def) – hãy viết trực tiếp', return: 'Chưa hỗ trợ return', import: 'Chỉ dùng sẵn được math.sqrt, math.floor… không cần import', from: 'Không cần import', class: 'Chưa hỗ trợ class', lambda: 'Chưa hỗ trợ lambda', with: 'Chưa hỗ trợ with', try: 'Chưa hỗ trợ try', except: 'Chưa hỗ trợ except', global: 'Chưa hỗ trợ global' };

  function block() {
    if (is('nl')) { next(); eat('indent'); const body = []; while (!is('dedent') && !is('eof')) body.push(stmt()); if (is('dedent')) next(); return body; }
    const s = simple(); eat('nl'); return [s];
  }
  function stmt() {
    const k = peek();
    if (k.t === 'kw' && UNSUP[k.v]) throw new PyError(UNSUP[k.v], k.line);
    if (k.t === 'indent') throw new PyError('Thụt lề thừa', k.line);
    if (is('kw', 'if')) {
      next(); const tests = [[expression(), (eat('op', ':'), block())]]; let orelse = null;
      while (is('kw', 'elif')) { next(); const c = expression(); eat('op', ':'); tests.push([c, block()]); }
      if (is('kw', 'else')) { next(); eat('op', ':'); orelse = block(); }
      return { k: 'if', tests, orelse, line: k.line };
    }
    if (is('kw', 'for')) {
      next(); const names = [eat('name').v]; while (is('op', ',')) { next(); names.push(eat('name').v); }
      eat('kw', 'in'); const iter = expression(); eat('op', ':');
      return { k: 'for', names, iter, body: block(), line: k.line };
    }
    if (is('kw', 'while')) { next(); const cond = expression(); eat('op', ':'); return { k: 'while', cond, body: block(), line: k.line }; }
    const s = simple(); if (!is('eof')) eat('nl'); return s;
  }
  function simple() {
    const k = peek();
    if (is('kw', 'break')) { next(); return { k: 'break', line: k.line }; }
    if (is('kw', 'continue')) { next(); return { k: 'continue', line: k.line }; }
    if (is('kw', 'pass')) { next(); return { k: 'pass', line: k.line }; }
    const e = expression();
    if (is('op', ',') && toks[p + 1]) {   // a, b = b, a
      const targets = [e]; while (is('op', ',')) { next(); targets.push(expression()); }
      eat('op', '='); const vals = [expression()]; while (is('op', ',')) { next(); vals.push(expression()); }
      targets.forEach(t => checkTarget(t, k.line));
      return { k: 'multi', targets, values: vals, line: k.line };
    }
    if (is('op', '=')) { next(); checkTarget(e, k.line); const v = expression(); if (is('op', '=')) throw new PyError('Chưa hỗ trợ gán liên tiếp a = b = …', k.line); return { k: 'assign', target: e, value: v, line: k.line }; }
    const aug = ['+=', '-=', '*=', '/=', '//=', '%=', '**='].find(o => is('op', o));
    if (aug) { next(); checkTarget(e, k.line); return { k: 'aug', target: e, op: aug.slice(0, -1), value: expression(), line: k.line }; }
    return { k: 'expr', e, line: k.line };
  }
  function checkTarget(e, line) { if (e.k !== 'name' && e.k !== 'index') throw new PyError('Vế trái của phép gán phải là tên biến', line); }
  function expression() { return orE(); }
  function orE() { let a = andE(); while (is('kw', 'or')) { const l = next().line; a = { k: 'bool', op: 'or', a, b: andE(), line: l }; } return a; }
  function andE() { let a = notE(); while (is('kw', 'and')) { const l = next().line; a = { k: 'bool', op: 'and', a, b: notE(), line: l }; } return a; }
  function notE() { if (is('kw', 'not')) { const l = next().line; return { k: 'not', a: notE(), line: l }; } return cmpE(); }
  function cmpE() {
    const first = xorE(); const ops = []; const rest = [];
    for (;;) {
      let op = null;
      if (toks[p].t === 'op' && ['==', '!=', '<', '<=', '>', '>='].includes(toks[p].v)) op = next().v;
      else if (is('kw', 'in')) { next(); op = 'in'; }
      else if (is('kw', 'not') && toks[p + 1].t === 'kw' && toks[p + 1].v === 'in') { next(); next(); op = 'not in'; }
      if (!op) break; ops.push(op); rest.push(xorE());
    }
    return ops.length ? { k: 'cmp', first, ops, rest, line: first.line } : first;
  }
  function xorE() { let a = arith(); while (is('op', '^')) { const l = next().line; a = { k: 'bin', op: '^', a, b: arith(), line: l }; } return a; }
  function arith() { let a = term(); while (is('op', '+') || is('op', '-')) { const t = next(); a = { k: 'bin', op: t.v, a, b: term(), line: t.line }; } return a; }
  function term() { let a = factor(); while (['*', '/', '//', '%'].some(o => is('op', o))) { const t = next(); a = { k: 'bin', op: t.v, a, b: factor(), line: t.line }; } return a; }
  function factor() { if (is('op', '-') || is('op', '+')) { const t = next(); return { k: 'neg', op: t.v, a: factor(), line: t.line }; } return power(); }
  function power() { const a = postfix(); if (is('op', '**')) { const t = next(); return { k: 'bin', op: '**', a, b: factor(), line: t.line }; } return a; }
  function postfix() {
    let a = atom();
    for (;;) {
      if (is('op', '(')) { const l = next().line; const args = []; const kw = {};
        while (!is('op', ')')) { if (toks[p].t === 'name' && toks[p + 1].t === 'op' && toks[p + 1].v === '=') { const n = next().v; next(); kw[n] = expression(); } else args.push(expression()); if (!is('op', ')')) eat('op', ','); }
        next(); a = { k: 'call', fn: a, args, kw, line: l }; continue; }
      if (is('op', '[')) { const l = next().line; let lo = null, hi = null, slice = false;
        if (!is('op', ':')) lo = expression();
        if (is('op', ':')) { next(); slice = true; if (!is('op', ']')) hi = expression(); }
        eat('op', ']'); a = slice ? { k: 'slice', obj: a, lo, hi, line: l } : { k: 'index', obj: a, idx: lo, line: l }; continue; }
      if (is('op', '.')) { const l = next().line; a = { k: 'attr', obj: a, name: eat('name').v, line: l }; continue; }
      return a;
    }
  }
  function atom() {
    const t = next();
    if (t.t === 'num' || t.t === 'str') return { k: 'const', v: t.v, line: t.line };
    if (t.t === 'name') return { k: 'name', id: t.v, line: t.line };
    if (t.t === 'kw' && t.v === 'True') return { k: 'const', v: true, line: t.line };
    if (t.t === 'kw' && t.v === 'False') return { k: 'const', v: false, line: t.line };
    if (t.t === 'kw' && t.v === 'None') return { k: 'const', v: null, line: t.line };
    if (t.t === 'op' && t.v === '(') { const e = expression(); eat('op', ')'); return e; }
    if (t.t === 'op' && t.v === '[') { const items = []; while (!is('op', ']')) { items.push(expression()); if (!is('op', ']')) eat('op', ','); } next(); return { k: 'list', items, line: t.line }; }
    if (t.t === 'nl' || t.t === 'eof') throw new PyError('Câu lệnh còn thiếu', t.line);
    if (t.t === 'kw' && UNSUP[t.v]) throw new PyError(UNSUP[t.v], t.line);
    throw new PyError(`Không hiểu “${t.v ?? t.t}”`, t.line);
  }
  if (expr) { const e = expression(); while (is('nl')) next(); if (!is('eof')) throw new PyError('Biểu thức chưa đúng', peek().line); return e; }
  const body = []; while (!is('eof')) { if (is('nl')) { next(); continue; } body.push(stmt()); }
  return body;
}

// ---------------- Giá trị và phép toán ----------------
const isF = (x) => x instanceof PyFloat;
const isNum = (x) => typeof x === 'number' || isF(x) || typeof x === 'boolean';
const nv = (x) => isF(x) ? x.v : typeof x === 'boolean' ? (x ? 1 : 0) : x;
class Range { constructor(a, b, c) { this.a = a; this.b = b; this.c = c; } get len() { const n = Math.ceil((this.b - this.a) / this.c); return Math.max(0, n); } at(i) { return this.a + i * this.c; } }
const MATH = { __mod: 'math' };
function typeName(x) { if (x === null) return 'None'; if (typeof x === 'boolean') return 'bool'; if (typeof x === 'number') return 'int'; if (isF(x)) return 'float'; if (typeof x === 'string') return 'str'; if (Array.isArray(x)) return 'list'; if (x instanceof Range) return 'range'; return 'object'; }
function chk(v, line) { if (typeof v === 'number' && (!Number.isFinite(v) || Math.abs(v) > 9007199254740991)) throw new PyError('Số quá lớn', line); return v; }
export function pyFloatStr(v) {
  if (Number.isNaN(v)) return 'nan'; if (!Number.isFinite(v)) return v > 0 ? 'inf' : '-inf';
  if (Number.isInteger(v) && Math.abs(v) < 1e16) return v.toFixed(1);
  let s = String(v); s = s.replace(/e([+-])(\d)$/, 'e$10$2'); return s;
}
export function pyStr(x, repr = false) {
  if (x === null || x === undefined) return 'None';
  if (x === true) return 'True'; if (x === false) return 'False';
  if (typeof x === 'number') return String(x);
  if (isF(x)) return pyFloatStr(x.v);
  if (typeof x === 'string') return repr ? `'${x.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'` : x;
  if (Array.isArray(x)) return '[' + x.map(v => pyStr(v, true)).join(', ') + ']';
  if (x instanceof Range) return `range(${x.a}, ${x.b}${x.c !== 1 ? ', ' + x.c : ''})`;
  return '<đối tượng>';
}
function truthy(x) { if (x === null || x === false) return false; if (isNum(x)) return nv(x) !== 0; if (typeof x === 'string' || Array.isArray(x)) return x.length > 0; if (x instanceof Range) return x.len > 0; return true; }
function eq(a, b) {
  if (isNum(a) && isNum(b)) return nv(a) === nv(b);
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => eq(v, b[i]));
  return a === b;
}
function cmp(a, b, line) {
  if (isNum(a) && isNum(b)) return nv(a) < nv(b) ? -1 : nv(a) > nv(b) ? 1 : 0;
  if (typeof a === 'string' && typeof b === 'string') return a < b ? -1 : a > b ? 1 : 0;
  if (Array.isArray(a) && Array.isArray(b)) { for (let i = 0; i < Math.min(a.length, b.length); i++) { const c = cmp(a[i], b[i], line); if (c) return c; } return a.length - b.length; }
  throw new PyError(`Không so sánh được ${typeName(a)} với ${typeName(b)}`, line);
}
function arith(op, a, b, line) {
  if (isNum(a) && isNum(b)) {
    const x = nv(a), y = nv(b); const fl = isF(a) || isF(b);
    const mk = (v, f = fl) => f ? new PyFloat(v) : chk(v, line);
    switch (op) {
      case '+': return mk(x + y); case '-': return mk(x - y); case '*': return mk(x * y);
      case '/': if (y === 0) throw new PyError('Chia cho 0', line); return new PyFloat(x / y);
      case '//': if (y === 0) throw new PyError('Chia cho 0', line); return mk(Math.floor(x / y));
      case '%': if (y === 0) throw new PyError('Chia lấy dư cho 0', line); return mk(x - y * Math.floor(x / y));
      case '**': if (!fl && y >= 0) return mk(Math.pow(x, y)); if (x === 0 && y < 0) throw new PyError('Chia cho 0', line); return new PyFloat(Math.pow(x, y));
      case '^': if (fl) throw new PyError('Phép ^ (XOR) chỉ dùng với số nguyên hoặc True/False', line); { const r = x ^ y; return (typeof a === 'boolean' && typeof b === 'boolean') ? r === 1 : r; }
    }
  }
  if (op === '+' && typeof a === 'string' && typeof b === 'string') { if (a.length + b.length > LIMIT.out * 4) throw new PyError('Chuỗi quá dài', line); return a + b; }
  if (op === '+' && Array.isArray(a) && Array.isArray(b)) { if (a.length + b.length > LIMIT.list) throw new PyError('Danh sách quá dài', line); return a.concat(b); }
  if (op === '*' && (typeof a === 'string' || Array.isArray(a)) && typeof b === 'number') return repeat(a, b, line);
  if (op === '*' && (typeof b === 'string' || Array.isArray(b)) && typeof a === 'number') return repeat(b, a, line);
  if (op === '%' && typeof a === 'string') throw new PyError('Chưa hỗ trợ định dạng chuỗi bằng %', line);
  const vn = { '+': 'cộng', '-': 'trừ', '*': 'nhân', '/': 'chia', '//': 'chia nguyên', '%': 'chia lấy dư', '**': 'lũy thừa', '^': 'XOR' }[op];
  throw new PyError(`Không ${vn} được ${typeName(a)} với ${typeName(b)}`, line);
}
function repeat(x, n, line) { if (n <= 0) return Array.isArray(x) ? [] : ''; if (x.length * n > LIMIT.list) throw new PyError('Kết quả quá dài', line); return Array.isArray(x) ? [].concat(...Array(n).fill(x)) : x.repeat(n); }
const BRK = { brk: 1 }, CNT = { cnt: 1 };

function iterItems(x, line) {
  if (Array.isArray(x)) return { len: () => x.length, at: (i) => x[i] };
  if (typeof x === 'string') return { len: () => x.length, at: (i) => x[i] };
  if (x instanceof Range) return { len: () => x.len, at: (i) => x.at(i) };
  throw new PyError(`Không lặp được qua ${typeName(x)}`, line);
}
function toList(x, line) { const it = iterItems(x, line); const n = it.len(); if (n > LIMIT.list) throw new PyError('Danh sách quá dài', line); const out = []; for (let i = 0; i < n; i++) out.push(it.at(i)); return out; }
function idxOf(obj, i, line) { const n = obj.length; let k = nv(i); if (!Number.isInteger(k)) throw new PyError('Chỉ số phải là số nguyên', line); if (k < 0) k += n; if (k < 0 || k >= n) throw new PyError('Chỉ số vượt ngoài phạm vi', line); return k; }

// ---------------- Thực thi ----------------
export function run(src, { inputs = {}, maxSteps = LIMIT.steps, trace = false, keepEnv = false } = {}) {
  const env = new Map(Object.entries(inputs));
  let out = ''; let steps = 0; const tr = [];
  const tick = (line) => { if (++steps > maxSteps) throw new PyError('Chương trình chạy quá lâu (có thể lặp vô hạn)', line); };
  const snap = (line) => {
    if (!trace || tr.length >= LIMIT.trace) return;
    const vars = {}; let n = 0;
    for (const [k, v] of env) { if (n >= 8) break; if (v === MATH) continue; const s = pyStr(v, true); vars[k] = s.length > 40 ? s.slice(0, 38) + '…' : s; n++; }
    tr.push({ line, vars, out: out.length });
  };
  const write = (s, line) => { out += s; if (out.length > LIMIT.out) throw new PyError('Kết quả in ra quá dài', line); };
  const BUILT = {
    print(args, kw, line) { const sep = kw.sep !== undefined ? pyStr(kw.sep) : ' '; const end = kw.end !== undefined ? pyStr(kw.end) : '\n'; write(args.map(a => pyStr(a)).join(sep) + end, line); return null; },
    range(args, kw, line) { const n = args.map(a => { if (!(typeof a === 'number' || typeof a === 'boolean')) throw new PyError('range() cần số nguyên', line); return nv(a); });
      const [a, b, c] = n.length === 1 ? [0, n[0], 1] : [n[0], n[1], n[2] ?? 1]; if (c === 0) throw new PyError('Bước nhảy của range() không được bằng 0', line); return new Range(a, b, c); },
    len(args, kw, line) { const x = args[0]; if (typeof x === 'string' || Array.isArray(x)) return x.length; if (x instanceof Range) return x.len; throw new PyError(`len() không dùng được với ${typeName(x)}`, line); },
    abs(args, kw, line) { const x = args[0]; if (!isNum(x)) throw new PyError('abs() cần một số', line); return isF(x) ? new PyFloat(Math.abs(x.v)) : Math.abs(nv(x)); },
    min(args, kw, line) { const xs = args.length === 1 ? toList(args[0], line) : args; if (!xs.length) throw new PyError('min() của danh sách rỗng', line); return xs.reduce((m, v) => cmp(v, m, line) < 0 ? v : m); },
    max(args, kw, line) { const xs = args.length === 1 ? toList(args[0], line) : args; if (!xs.length) throw new PyError('max() của danh sách rỗng', line); return xs.reduce((m, v) => cmp(v, m, line) > 0 ? v : m); },
    sum(args, kw, line) { return toList(args[0], line).reduce((s, v) => arith('+', s, v, line), 0); },
    int(args, kw, line) { const x = args[0] ?? 0; if (typeof x === 'string') { const t = x.trim(); if (!/^[-+]?\d+$/.test(t)) throw new PyError(`Không đổi được “${x}” thành số nguyên`, line); return chk(parseInt(t, 10), line); } if (!isNum(x)) throw new PyError('int() cần số hoặc chuỗi', line); return Math.trunc(nv(x)); },
    float(args, kw, line) { const x = args[0] ?? 0; if (typeof x === 'string') { const v = Number(x.trim()); if (x.trim() === '' || Number.isNaN(v)) throw new PyError(`Không đổi được “${x}” thành số thực`, line); return new PyFloat(v); } if (!isNum(x)) throw new PyError('float() cần số hoặc chuỗi', line); return new PyFloat(nv(x)); },
    str(args) { return pyStr(args[0] ?? ''); },
    bool(args) { return truthy(args[0]); },
    round(args, kw, line) { const x = args[0]; if (!isNum(x)) throw new PyError('round() cần một số', line); const d = args[1] !== undefined ? nv(args[1]) : null;
      const bank = (v) => { const r = Math.round(v); return (Math.abs(v % 1) === 0.5) ? (r % 2 === 0 ? r : r - 1) : r; };
      if (d === null) return bank(nv(x)); const f = Math.pow(10, d); return new PyFloat(Math.round(nv(x) * f) / f); },
    sorted(args, kw, line) { const xs = toList(args[0], line).slice(); xs.sort((a, b) => cmp(a, b, line)); if (kw.reverse && truthy(kw.reverse)) xs.reverse(); return xs; },
    list(args, kw, line) { return args.length ? toList(args[0], line) : []; },
    input(args, kw, line) { throw new PyError('Trò chơi không dùng input() – hãy dùng thông số {tên} để nhận giá trị đầu vào', line); },
  };
  const MATHF = { sqrt: (x, l) => { if (x < 0) throw new PyError('Không lấy căn bậc hai của số âm', l); return new PyFloat(Math.sqrt(x)); }, floor: (x) => Math.floor(x), ceil: (x) => Math.ceil(x), fabs: (x) => new PyFloat(Math.abs(x)), gcd: (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a; }, pow: (a, b) => new PyFloat(Math.pow(a, b)) };
  env.set('math', MATH);

  function ev(e) {
    tick(e.line);
    switch (e.k) {
      case 'const': return e.v;
      case 'name': if (!env.has(e.id)) { if (BUILT[e.id] || e.id === 'sqrt') return { builtin: e.id }; throw new PyError(`Chưa có biến “${e.id}”`, e.line); } return env.get(e.id);
      case 'list': { const xs = e.items.map(ev); return xs; }
      case 'bool': { const a = ev(e.a); if (e.op === 'and') return truthy(a) ? ev(e.b) : a; return truthy(a) ? a : ev(e.b); }
      case 'not': return !truthy(ev(e.a));
      case 'neg': { const a = ev(e.a); if (!isNum(a)) throw new PyError('Dấu - chỉ dùng với số', e.line); if (e.op === '+') return a; return isF(a) ? new PyFloat(-a.v) : -nv(a); }
      case 'bin': return arith(e.op, ev(e.a), ev(e.b), e.line);
      case 'cmp': {
        let a = ev(e.first);
        for (let i = 0; i < e.ops.length; i++) {
          const b = ev(e.rest[i]); const op = e.ops[i]; let ok;
          if (op === '==') ok = eq(a, b); else if (op === '!=') ok = !eq(a, b);
          else if (op === 'in' || op === 'not in') { let has; if (typeof b === 'string') { if (typeof a !== 'string') throw new PyError('Phép in với chuỗi cần một chuỗi', e.line); has = b.includes(a); } else has = toList(b, e.line).some(v => eq(v, a)); ok = op === 'in' ? has : !has; }
          else { const c = cmp(a, b, e.line); ok = op === '<' ? c < 0 : op === '<=' ? c <= 0 : op === '>' ? c > 0 : c >= 0; }
          if (!ok) return false; a = b;
        }
        return true;
      }
      case 'index': { const o = ev(e.obj); const i = ev(e.idx); if (typeof o === 'string' || Array.isArray(o)) return o[idxOf(o, i, e.line)]; if (o instanceof Range) { const l = toList(o, e.line); return l[idxOf(l, i, e.line)]; } throw new PyError(`Không lấy phần tử của ${typeName(o)}`, e.line); }
      case 'slice': { const o = ev(e.obj); if (!(typeof o === 'string' || Array.isArray(o))) throw new PyError(`Không cắt được ${typeName(o)}`, e.line); const n = o.length; const fix = (v, d) => { if (v === null) return d; let k = nv(ev(v)); if (k < 0) k += n; return Math.max(0, Math.min(n, k)); }; return o.slice(fix(e.lo, 0), fix(e.hi, n)); }
      case 'attr': { const o = ev(e.obj); if (o === MATH) { if (e.name === 'pi') return new PyFloat(Math.PI); if (e.name === 'e') return new PyFloat(Math.E); if (MATHF[e.name]) return { mathfn: e.name }; throw new PyError(`math không có “${e.name}”`, e.line); } return { method: e.name, self: o }; }
      case 'call': {
        const f = ev(e.fn); const args = e.args.map(ev); const kw = {}; for (const k in e.kw) kw[k] = ev(e.kw[k]);
        if (f && f.builtin) { if (f.builtin === 'sqrt') return MATHF.sqrt(nv(args[0]), e.line); return BUILT[f.builtin](args, kw, e.line); }
        if (f && f.mathfn) { args.forEach(a => { if (!isNum(a)) throw new PyError(`math.${f.mathfn}() cần số`, e.line); }); return MATHF[f.mathfn](...args.map(nv), e.line); }
        if (f && f.method) return method(f.self, f.method, args, e.line);
        throw new PyError('Không gọi được giá trị này như một hàm', e.line);
      }
    }
    throw new PyError('Biểu thức chưa hỗ trợ', e.line);
  }
  function method(o, name, args, line) {
    if (Array.isArray(o)) {
      if (name === 'append') { if (o.length >= LIMIT.list) throw new PyError('Danh sách quá dài', line); o.push(args[0]); return null; }
      if (name === 'pop') { if (!o.length) throw new PyError('pop() từ danh sách rỗng', line); if (args.length) { const k = idxOf(o, args[0], line); return o.splice(k, 1)[0]; } return o.pop(); }
      if (name === 'insert') { let k = nv(args[0]); if (k < 0) k = Math.max(0, o.length + k); o.splice(Math.min(k, o.length), 0, args[1]); return null; }
      if (name === 'index') { const k = o.findIndex(v => eq(v, args[0])); if (k < 0) throw new PyError('Giá trị không có trong danh sách', line); return k; }
      if (name === 'count') return o.filter(v => eq(v, args[0])).length;
      if (name === 'reverse') { o.reverse(); return null; }
      if (name === 'sort') { o.sort((a, b) => cmp(a, b, line)); return null; }
      if (name === 'remove') { const k = o.findIndex(v => eq(v, args[0])); if (k < 0) throw new PyError('Giá trị không có trong danh sách', line); o.splice(k, 1); return null; }
    }
    if (typeof o === 'string') {
      if (name === 'upper') return o.toUpperCase(); if (name === 'lower') return o.toLowerCase();
      if (name === 'strip') return o.trim(); if (name === 'count') return o.split(pyStr(args[0])).length - 1;
      if (name === 'replace') return o.split(pyStr(args[0])).join(pyStr(args[1]));
      if (name === 'split') return args.length ? o.split(pyStr(args[0])) : o.trim().split(/\s+/).filter(Boolean);
      if (name === 'find') return o.indexOf(pyStr(args[0]));
    }
    throw new PyError(`${typeName(o)} không có phương thức “${name}”`, line);
  }
  function assign(t, v) {
    if (t.k === 'name') { if (t.id === 'math') throw new PyError('Không đặt tên biến là math', t.line); env.set(t.id, v); return; }
    const o = ev(t.obj); if (!Array.isArray(o)) throw new PyError(`Không gán được phần tử của ${typeName(o)}`, t.line);
    o[idxOf(o, ev(t.idx), t.line)] = v;
  }
  function exec(body) {
    for (const s of body) {
      tick(s.line);
      switch (s.k) {
        case 'expr': ev(s.e); snap(s.line); break;
        case 'assign': assign(s.target, ev(s.value)); snap(s.line); break;
        case 'multi': { const vals = s.values.length === 1 ? toList(ev(s.values[0]), s.line) : s.values.map(ev); if (vals.length !== s.targets.length) throw new PyError('Số giá trị không khớp số biến', s.line); s.targets.forEach((t, i) => assign(t, vals[i])); snap(s.line); break; }
        case 'aug': { const cur = ev(s.target); assign(s.target, arith(s.op, cur, ev(s.value), s.line)); snap(s.line); break; }
        case 'pass': break;
        case 'break': return BRK; case 'continue': return CNT;
        case 'if': { snap(s.line); let done = false; for (const [c, b] of s.tests) { if (truthy(ev(c))) { const r = exec(b); if (r) return r; done = true; break; } } if (!done && s.orelse) { const r = exec(s.orelse); if (r) return r; } break; }
        case 'while': { for (;;) { snap(s.line); if (!truthy(ev(s.cond))) break; const r = exec(s.body); if (r === BRK) break; } break; }
        case 'for': {
          const it = iterItems(ev(s.iter), s.line); const n = it.len();
          for (let i = 0; i < n && i < it.len(); i++) {
            const v = it.at(i);
            if (s.names.length === 1) env.set(s.names[0], v); else { const xs = toList(v, s.line); if (xs.length !== s.names.length) throw new PyError('Số giá trị không khớp số biến', s.line); s.names.forEach((nm, k) => env.set(nm, xs[k])); }
            snap(s.line); const r = exec(s.body); if (r === BRK) break;
          }
          break;
        }
      }
    }
    return null;
  }
  let error = null;
  try { exec(parse(src)); } catch (err) { if (err instanceof PyError) error = err; else if (err instanceof RangeError) error = new PyError('Chương trình quá phức tạp'); else throw err; }
  return { ...(keepEnv ? { env } : {}), output: out, error: error ? { message: error.message, line: error.line, plain: error.plain } : null, steps, trace: tr, vars: Object.fromEntries([...env].filter(([, v]) => v !== MATH).map(([k, v]) => [k, pyStr(v, true)])) };
}

// Tính một biểu thức (công thức toán, mạch logic) với các biến cho trước → giá trị Python thật
export function calc(src, vars = {}) {
  const ast = parse(String(src), { expr: true });
  const r = run(`__kq = ${String(src).replace(/\n/g, ' ')}`, { inputs: vars, maxSteps: 5000, keepEnv: true });
  if (r.error) throw new PyError(r.error.plain || r.error.message);
  return { ast, value: r.env.get('__kq') };
}
export const toJs = (v) => isF(v) ? v.v : v;
export { isF, truthy };
