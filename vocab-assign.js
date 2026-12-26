/* ============================================================
   vocab-assign.js — Giao từ cho từng lớp (trang "Giao từ" trong Google Sheet)
   + màn hình "Chọn từ" trong công cụ giáo viên (dùng chung cho Giao từ và Xuất Word)
   ============================================================ */
(function (global) {
  'use strict';
  var V = global.VOCAB, U = V.U, D = V.Data, el = U.el;
  function CFG() { return V.CONFIG; }
  var A = V.Assign = { rows: [], cls: '', loaded: false };

  function key(w) { return String(w || '').trim().toLowerCase(); }
  function url(q) { var u = CFG().webhookUrl; return u + (u.indexOf('?') >= 0 ? '&' : '?') + q + '&t=' + Date.now(); }

  /* ---- đọc danh sách đã giao của một lớp: rows = [{set, word}] ---- */
  A.fetch = function (cls) {
    if (!CFG().webhookUrl || !cls) return Promise.resolve({ ok: false, rows: [] });
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null, to = ctl && setTimeout(function () { ctl.abort(); }, 9000);
    return fetch(url('action=assign&class=' + encodeURIComponent(cls)), ctl ? { signal: ctl.signal } : {})
      .then(function (r) { return r.json(); }).then(function (j) { clearTimeout(to); return j && j.ok ? { ok: true, rows: j.rows || [] } : { ok: false, rows: [] }; })
      .catch(function () { clearTimeout(to); return { ok: false, rows: [] }; });
  };
  /* Ngày mở theo phần: dòng của trang "Giao từ" có set = "<mã bộ>~p<k>", word = "-", cột open = "now" | "d:YYYY-MM-DD" (cũng nhận YYYY-MM-DD, dd/mm/yyyy). */
  A.parseOpen = function (v) {
    v = String(v == null ? '' : v).trim(); if (!v) return null;
    if (/^(now|mở ngay)$/i.test(v)) return { mode: 'now' };
    var m = /^(?:d:)?(\d{4})-(\d{1,2})-(\d{1,2})/.exec(v) || null, y, mo, d;
    if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; }
    else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(v))) { d = +m[1]; mo = +m[2]; y = +m[3]; }
    else return null;
    return { mode: 'date', y: y, m: mo, d: d, day: Math.floor(Date.UTC(y, mo - 1, d) / 864e5), iso: y + '-' + (mo < 10 ? '0' : '') + mo + '-' + (d < 10 ? '0' : '') + d };
  };
  A.openOf = function (setId, k) {   // → null (tự động) | {mode:'now'} | {mode:'date', day, iso}
    var o = A.opens || {}; return o[String(setId).toLowerCase() + '~p' + k] || null;
  };
  A.index = function (rows) {    // → { setId: { words: {word:1}, any: bool } }  ("-" = bộ này chưa giao từ nào)
    var m = {}, opens = {};
    (rows || []).forEach(function (r) {
      var s = String(r.set || '').trim(); if (!s) return;
      if (/~p\d+$/.test(s)) { var po = A.parseOpen(r.open); if (po) opens[s.toLowerCase()] = po; return; }
      var o = m[s] || (m[s] = { words: {}, count: 0 });
      if (r.word && r.word !== '-') { o.words[key(r.word)] = 1; o.count++; }
    });
    A.lastOpens = opens;
    return m;
  };
  // học sinh: nạp danh sách của lớp mình
  A.loadForStudent = function (cls) {
    return A.fetch(cls).then(function (r) { A.cls = cls; A.rows = r.rows; A.idx = A.index(r.rows); A.opens = A.lastOpens || {}; A.loaded = r.ok; return r.ok; });
  };
  /* Chương trình áp dụng "chưa giao = không thấy" (mặc định PET). Chương trình khác (IELTS) vẫn như cũ: bộ chưa có dòng giao nào thì thấy hết. */
  A.strict = function (program) { var l = CFG().assignStrict || ['PET']; return l.indexOf(program) >= 0; };
  function setProgram(setId) { var rd = D.readingsById && D.readingsById[setId]; return rd ? rd.program : ''; }
  /* Từ w có được lớp này học qua bộ `setId` không?
     - Bộ có dòng giao: chỉ các từ được giao.   - Bộ chưa có dòng nào: chương trình "strict" (PET) → KHÔNG; chương trình khác → mọi từ.
     - Chưa đọc được danh sách giao của lớp (mất mạng…): không chặn, để học sinh vẫn học được. */
  A.allowedIn = function (setId, w) {
    if (!A.loaded) return true;
    var o = A.idx && A.idx[setId];
    if (!o) return !A.strict(setProgram(setId));
    return !!o.words[key(w.word)];
  };
  /* Part (bộ từ) có mở cho học sinh của lớp này không? Cần ít nhất 1 từ được giao; Part đã mở thì học ĐỦ từ của Part. */
  A.partOpen = function (rd) {
    if (!A.loaded || !A.strict(rd.program)) return true;
    var o = A.idx && A.idx[rd.id];
    return !!(o && o.count > 0);
  };
  /* Lọc danh sách từ (kho core, Ôn cả Test…) theo từ đã giao; chỉ áp dụng cho học sinh. */
  A.filter = function (words, programs) {
    return words.filter(function (w) {
      var sets = (w.readings || []).filter(function (r) { var rd = D.readingsById[r]; return rd && rd.branch !== 'class' && (!programs || programs.indexOf(rd.program) >= 0); });
      if (!sets.length) return true;
      return sets.some(function (s) { return A.allowedIn(s, w); });
    });
  };

  /* ---- ghi (giáo viên): items = [{set, words:[...]}] ---- */
  A.save = function (auth, cls, items) {
    if (!CFG().webhookUrl) return Promise.reject(new Error('Chưa có webhookUrl trong vocab-config.js'));
    if (!auth || !auth.teacher || !auth.password) return Promise.reject(new Error('Cần đăng nhập giáo viên bằng mã và mật khẩu ở trang "Giáo viên" của Sheet.'));
    return V.Logger.post({ type: 'vocab_assign', teacher: auth.teacher, password: auth.password, 'class': cls, items: items });
  };

  /* ============ màn hình Chọn từ ============ */
  // Gom các bộ (reading) trong phạm vi chương trình theo Test (unit). Cùng unit + cùng book = một Test (Reading và Listening gộp chung).
  A.tests = function (programs) {
    var tests = [], by = {};
    D.readings.forEach(function (rd) {
      if (rd.branch === 'class' || programs.indexOf(rd.program) < 0) return;
      var k = (rd.unit || 'Khác') + '|' + (rd.book || '');
      var t = by[k] || (by[k] = { key: k, unit: rd.unit || 'Khác', book: rd.book || '', parts: [] });
      if (tests.indexOf(t) < 0) tests.push(t);
      t.parts.push(rd);
    });
    return tests;
  };

  /**
   * Dựng khung chọn từ. opts: { programs, auth, withAssign, onChange }
   * Trả về { node, selected(): [word], current(): {cls, test, part}, setClass(c) }
   */
  A.picker = function (opts) {
    var st = { cls: '', testKey: '', partId: '', type: '', only: '', picked: {}, idx: {}, fromSheet: false };
    var node = el('div', { class: 'picker' });
    var tests = A.tests(opts.programs);
    var selCls, selTest = el('select', { id: 'pk-test' }), selPart = el('select', { id: 'pk-part' }), selType = el('select', { id: 'pk-type' }), selOnly = el('select', { id: 'pk-only' });
    var classes = opts.classes || [];
    if (classes.length) {
      selCls = el('select', { id: 'pk-class' }, [el('option', { value: '', text: '— chọn lớp —' })].concat(classes.map(function (c) { return el('option', { value: c['class'], text: c['class'] + (c.name ? ' · ' + c.name : '') + ' (' + c.program + ')' }); })));
    } else selCls = el('input', { id: 'pk-class', type: 'text', placeholder: 'Mã lớp (ví dụ 72PETRB)' });
    selTest.appendChild(el('option', { value: '', text: '— chọn Test —' }));
    tests.forEach(function (t) { selTest.appendChild(el('option', { value: t.key, text: t.unit + (t.book ? ' · ' + t.book : '') })); });
    [['', 'Core + Topic'], ['core', 'Chỉ core'], ['topic', 'Chỉ topic']].forEach(function (o) { selType.appendChild(el('option', { value: o[0], text: o[1] })); });
    [['', 'Tất cả trạng thái'], ['no', 'Chưa giao'], ['yes', 'Đã giao']].forEach(function (o) { selOnly.appendChild(el('option', { value: o[0], text: o[1] })); });
    var status = el('p', { class: 'dim', role: 'status' }), list = el('div', { class: 'pk-list' });

    function curTest() { return tests.filter(function (t) { return t.key === st.testKey; })[0]; }
    function partsInScope() {
      var t = curTest(); if (!t) return [];
      return st.partId ? t.parts.filter(function (p) { return p.id === st.partId; }) : t.parts;
    }
    function wordsInScope() {
      var seen = {}, out = [];
      partsInScope().forEach(function (rd) {
        D.wordsOfReading(rd.id).forEach(function (w) { if (!seen[w.id]) { seen[w.id] = 1; out.push(w); } });
      });
      return out;
    }
    function isAssigned(w) {   // đã giao ở ít nhất một bộ đang chọn mà từ thuộc về
      return partsInScope().some(function (rd) { var o = st.idx[rd.id]; return o && o.words[key(w.word)] && w.readings.indexOf(rd.id) >= 0; });
    }
    function visible() {
      return wordsInScope().filter(function (w) {
        if (st.type && w.type !== st.type) return false;
        if (st.only === 'yes' && !isAssigned(w)) return false;
        if (st.only === 'no' && isAssigned(w)) return false;
        return true;
      });
    }
    function render() {
      list.innerHTML = '';
      var t = curTest();
      if (!t) { list.appendChild(el('p', { class: 'dim', text: 'Chọn Test (và Part nếu muốn) để xem từ.' })); return; }
      var ws = visible();
      if (opts.withAssign && st.cls) {
        var none = partsInScope().filter(function (rd) { return !st.idx[rd.id]; }).length;
        if (none) list.appendChild(el('p', { class: 'dim', text: none + ' bộ chưa có dòng giao nào: học sinh lớp này đang thấy TẤT CẢ từ của các bộ đó. Giao một từ trở lên thì học sinh chỉ thấy các từ đã giao.' }));
      }
      var head = el('div', { class: 'row' }, [
        el('button', { class: 'btn ghost small', type: 'button', text: 'Tích tất cả đang hiện', onclick: function () { ws.forEach(function (w) { st.picked[w.id] = 1; }); render(); } }),
        el('button', { class: 'btn ghost small', type: 'button', text: 'Bỏ tích', onclick: function () { st.picked = {}; render(); } }),
        el('span', { class: 'dim', text: Object.keys(st.picked).length + ' từ đã tích · ' + ws.length + ' từ đang hiện' })]);
      list.appendChild(head);
      var tb = el('table', { class: 'pk-table' }, [el('tr', {}, [el('th'), el('th', { text: 'Từ' }), el('th', { text: 'Loại' }), el('th', { text: 'Nghĩa' }), el('th', { text: 'Bộ' })].concat(opts.withAssign ? [el('th', { text: 'Giao' })] : []))]);
      ws.forEach(function (w) {
        var cb = el('input', { type: 'checkbox', checked: !!st.picked[w.id], 'aria-label': w.word, onchange: function () { if (this.checked) st.picked[w.id] = 1; else delete st.picked[w.id]; head.lastChild.textContent = Object.keys(st.picked).length + ' từ đã tích · ' + ws.length + ' từ đang hiện'; if (opts.onChange) opts.onChange(); } });
        var parts = w.readings.filter(function (r) { return partsInScope().some(function (p) { return p.id === r; }); }).map(function (r) { return D.readingsById[r].title || r; }).join(', ');
        tb.appendChild(el('tr', { class: st.picked[w.id] ? 'on' : '' }, [el('td', {}, [cb]), el('td', { text: w.word }), el('td', { text: w.type === 'core' ? '● core' : '◆ topic' }), el('td', { text: w.vi || '' }), el('td', { class: 'dim', text: parts })]
          .concat(opts.withAssign ? [el('td', { class: isAssigned(w) ? 'good-line' : 'dim', text: st.cls ? (isAssigned(w) ? 'Đã giao' : 'Chưa giao') : '—' })] : [])));
      });
      list.appendChild(tb);
      if (!ws.length) list.appendChild(el('p', { class: 'dim', text: 'Không có từ nào khớp bộ lọc.' }));
      if (opts.onChange) opts.onChange();
    }
    function fillParts() {
      selPart.innerHTML = ''; selPart.appendChild(el('option', { value: '', text: 'Cả Test' }));
      var t = curTest(); if (t) t.parts.forEach(function (p) { selPart.appendChild(el('option', { value: p.id, text: p.title || p.id })); });
      st.partId = '';
    }
    function loadClass() {
      st.idx = {}; if (!opts.withAssign || !st.cls) { render(); return; }
      status.textContent = 'Đang đọc danh sách đã giao của lớp ' + st.cls + '…';
      A.fetch(st.cls).then(function (r) {
        st.idx = A.index(r.rows); st.opens = A.lastOpens || {}; st.fromSheet = r.ok;
        status.textContent = r.ok ? '' : '⚠️ Chưa đọc được trang "Giao từ" (chưa dán code Apps Script mới / chưa triển khai phiên bản mới / mất mạng). Trạng thái "Đã giao" có thể chưa đúng.';
        render();
      });
    }
    selCls.addEventListener('change', function () { st.cls = String(this.value || '').trim().toUpperCase(); loadClass(); });
    selTest.addEventListener('change', function () { st.testKey = this.value; fillParts(); st.picked = {}; render(); });
    selPart.addEventListener('change', function () { st.partId = this.value; render(); });
    selType.addEventListener('change', function () { st.type = this.value; render(); });
    selOnly.addEventListener('change', function () { st.only = this.value; render(); });
    node.appendChild(el('div', { class: 'pk-bar' }, [
      opts.withAssign || opts.needClass ? el('label', {}, ['Lớp', selCls]) : null,
      el('label', {}, ['Test', selTest]), el('label', {}, ['Part', selPart]), el('label', {}, ['Loại từ', selType]),
      opts.withAssign ? el('label', {}, ['Trạng thái', selOnly]) : null]));
    node.appendChild(status); node.appendChild(list);
    fillParts(); render();

    var api = {
      node: node, state: st,
      picked: function () { return wordsInScope().filter(function (w) { return st.picked[w.id]; }); },
      visible: visible, scopeWords: wordsInScope, scopeParts: partsInScope, curTest: curTest,
      isAssigned: isAssigned, refresh: render, reload: loadClass,
      assignedWords: function () { return wordsInScope().filter(isAssigned); },
      // tính danh sách mới từng bộ khi giao thêm (mode 'add') hoặc bỏ giao (mode 'remove') các từ đang tích
      plan: function (mode) {
        var pk = {}; api.picked().forEach(function (w) { pk[key(w.word)] = 1; });
        return partsInScope().filter(function (rd) {   // chỉ bộ có từ đã tích
          return D.wordsOfReading(rd.id).some(function (w) { return pk[key(w.word)]; });
        }).map(function (rd) {
          var o = st.idx[rd.id], cur = o ? Object.keys(o.words) : [], inSet = {};
          D.wordsOfReading(rd.id).forEach(function (w) { inSet[key(w.word)] = w.word; });
          var next = {}; cur.forEach(function (k) { next[k] = 1; });
          Object.keys(pk).forEach(function (k) { if (!inSet[k]) return; if (mode === 'add') next[k] = 1; else delete next[k]; });
          var names = Object.keys(next).map(function (k) { return inSet[k] || k; });
          return { set: rd.id, words: names };
        });
      }
    };
    return api;
  };

  /* panel "Chọn từ & giao cho lớp" trong công cụ giáo viên */
  A.panel = function (ctx) {   // ctx: { programs, auth, classes, exportFn }
    var wrap = el('div', { class: 'panel', id: 'assign-panel' });
    wrap.appendChild(el('h3', { text: '📝 Chọn từ · Giao cho lớp · Xuất Word' }));
    wrap.appendChild(el('p', { class: 'dim', text: 'Chọn lớp, chọn Test hoặc từng Part, tích các từ rồi bấm Giao. Lớp chưa được giao từ nào ở một bộ thì học sinh thấy tất cả từ của bộ đó. Danh sách giao được lưu ở trang "Giao từ" trong Google Sheet.' }));
    var msg = el('p', { role: 'status', class: 'dim', id: 'assign-msg' });
    var pk = A.picker({ programs: ctx.programs, classes: ctx.classes, withAssign: true, needClass: true, onChange: function () { if (typeof renderOpen === 'function') renderOpen(); } });
    function flash(t, bad) { msg.className = bad ? 'warn' : 'good-line'; msg.textContent = t; }
    function doSave(mode) {
      var cls = pk.state.cls;
      if (!cls) { flash('Chọn lớp trước nhé.', true); return; }
      if (!pk.state.testKey) { flash('Chọn Test (hoặc Part) trước nhé.', true); return; }
      if (!Object.keys(pk.state.picked).length) { flash('Chưa tích từ nào.', true); return; }
      var items = pk.plan(mode);
      msg.className = 'dim'; msg.textContent = 'Đang lưu…';
      A.save(ctx.auth, cls, items).then(function () {
        setTimeout(function () {   // POST no-cors không đọc được kết quả → hỏi lại Sheet để chắc chắn
          A.fetch(cls).then(function (r) {
            var idx = A.index(r.rows), ok = r.ok;
            items.forEach(function (it) { var o = idx[it.set], want = it.words.length; var got = o ? Object.keys(o.words).length : 0; if (got !== want) ok = false; });
            if (ok) { pk.state.idx = idx; pk.state.picked = {}; pk.refresh(); flash('✔ Đã lưu cho lớp ' + cls + '.'); }
            else flash('⚠️ Chưa thấy dữ liệu mới trên Sheet. Nguyên nhân thường gặp: (1) chưa dán code Apps Script mới và triển khai "Phiên bản mới"; (2) đăng nhập giáo viên chưa qua trang "Giáo viên" của Sheet (mật khẩu không khớp). Thử lại sau vài giây hoặc xem trang "Giao từ".', true);
          });
        }, 1800);
      }).catch(function (e) { flash('⚠️ ' + (e && e.message || e), true); });
    }
    var btns = el('div', { class: 'row' }, [
      el('button', { class: 'btn primary', type: 'button', id: 'btn-assign', text: '✅ Giao các từ đã tích', onclick: function () { doSave('add'); } }),
      el('button', { class: 'btn ghost', type: 'button', id: 'btn-unassign', text: '↩ Bỏ giao các từ đã tích', onclick: function () { doSave('remove'); } }),
      ctx.exportFn ? el('button', { class: 'btn ghost', type: 'button', id: 'btn-export', text: '📄 Xuất file Word…', onclick: function () { ctx.exportFn(pk); } }) : null]);
    /* ---- Ngày mở theo phần (chỉ hiện với bộ có hơn maxWords từ, đã chia phần) ---- */
    var openBox = el('div', { class: 'panel open-box', id: 'open-box', hidden: true }), openMsg = el('p', { role: 'status', class: 'dim', id: 'open-msg' }), openRows = [];
    function todayIso() { var d = new Date(Date.now() + 7 * 3600e3); return d.toISOString().slice(0, 10); }
    function renderOpen() {
      var st = pk && pk.state; if (!st) return;
      var sets = pk.scopeParts().filter(function (rd) { return D.splitParts(rd).length > 1; });
      openBox.innerHTML = ''; openRows = [];
      if (!st.cls || !sets.length) { openBox.hidden = true; return; }
      openBox.hidden = false;
      openBox.appendChild(el('h3', { text: '🗓 Ngày mở theo phần · lớp ' + st.cls }));
      openBox.appendChild(el('p', { class: 'dim', text: 'Bộ lớn tự chia thành các phần (tối đa ' + ((CFG().parts && CFG().parts.maxWords) || 20) + ' từ). Để "Tự động" là mỗi em học theo lịch riêng (Buổi 2 mở từ hôm sau; phần sau mở khi xong Buổi 2 của phần trước). "Mở ngay" cho học liền trong một buổi trên lớp. "Chọn ngày" = không mở trước ngày đó.' }));
      sets.forEach(function (rd) {
        var ps = D.splitParts(rd), tb = el('table', {}, [el('tr', {}, [el('th', { text: 'Phần' }), el('th', { text: 'Số từ' }), el('th', { text: 'Các từ đầu' }), el('th', { text: 'Ngày mở cho cả lớp' })])]);
        ps.forEach(function (ws, i) {
          var k = i + 1, cur = (st.opens || {})[rd.id.toLowerCase() + '~p' + k] || null;
          var sel = el('select', { 'aria-label': 'Ngày mở phần ' + k }, [['auto', 'Tự động theo từng em'], ['now', 'Mở ngay'], ['date', 'Chọn ngày…']].map(function (o) { return el('option', { value: o[0], text: o[1] }); }));
          var dt = el('input', { type: 'date', value: cur && cur.iso ? cur.iso : todayIso(), 'aria-label': 'Ngày mở phần ' + k });
          sel.value = cur ? cur.mode : 'auto'; dt.hidden = sel.value !== 'date';
          sel.addEventListener('change', function () { dt.hidden = sel.value !== 'date'; });
          openRows.push({ set: rd.id + '~p' + k, sel: sel, dt: dt });
          tb.appendChild(el('tr', {}, [el('td', { text: 'Phần ' + k }), el('td', { text: String(ws.length) }), el('td', { class: 'dim', text: ws.slice(0, 3).map(function (w) { return w.word; }).join(', ') + (ws.length > 3 ? ', …' : '') }), el('td', {}, [sel, ' ', dt])]));
        });
        openBox.appendChild(el('h4', { text: rd.title })); openBox.appendChild(tb);
      });
      openBox.appendChild(el('div', { class: 'row' }, [el('button', { class: 'btn primary', type: 'button', id: 'btn-save-open', text: 'Lưu ngày mở', onclick: saveOpen })]));
      openBox.appendChild(openMsg);
    }
    function saveOpen() {
      var cls = pk.state.cls, items = [], want = {};
      for (var i = 0; i < openRows.length; i++) {
        var r = openRows[i], v = r.sel.value === 'now' ? 'now' : r.sel.value === 'date' ? 'd:' + r.dt.value : '';
        if (r.sel.value === 'date' && !/^\d{4}-\d\d-\d\d$/.test(r.dt.value)) { openMsg.className = 'warn'; openMsg.textContent = 'Chọn ngày cho ' + r.set.replace(/~p/, ' · phần ') + ' nhé.'; return; }
        items.push({ set: r.set, words: [], open: v }); want[r.set.toLowerCase()] = v ? A.parseOpen(v) : null;
      }
      openMsg.className = 'dim'; openMsg.textContent = 'Đang lưu…';
      A.save(ctx.auth, cls, items).then(function () {
        setTimeout(function () {
          A.fetch(cls).then(function (res) {
            A.index(res.rows); var got = A.lastOpens || {}, ok = res.ok;
            Object.keys(want).forEach(function (k) { var a = want[k], b = got[k]; if ((a && a.mode) !== (b && b.mode) || (a && a.iso) !== (b && b.iso)) ok = false; });
            if (ok) { pk.state.opens = got; openMsg.className = 'good-line'; openMsg.textContent = '✔ Đã lưu ngày mở cho lớp ' + cls + '.'; }
            else { openMsg.className = 'warn'; openMsg.textContent = '⚠️ Chưa thấy dữ liệu mới trên Sheet. Thường do chưa dán code Apps Script mới và triển khai "Phiên bản mới" (cần có cột open ở trang "Giao từ").'; }
          });
        }, 1800);
      }).catch(function (e) { openMsg.className = 'warn'; openMsg.textContent = '⚠️ ' + (e && e.message || e); });
    }
    wrap.appendChild(pk.node); wrap.appendChild(btns); wrap.appendChild(msg); wrap.appendChild(openBox); renderOpen();
    wrap.picker = pk;
    return wrap;
  };
})(window);
