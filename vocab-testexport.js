/* ============================================================
   vocab-testexport.js — Màn "Xuất đề kiểm tra" (giáo viên): chọn từ (theo bộ + phần, hoặc từ đã giao cho lớp),
   chọn core / topic / cả hai, chọn số câu từng dạng → XEM TRƯỚC tờ đề và SỬA TRỰC TIẾP → tải file Word.
   Xem trước và file Word cùng vẽ từ một model (V.Export.model), nên xem gì tải nấy.
   ============================================================ */
(function (global) {
  'use strict';
  var V = global.VOCAB, U = V.U, D = V.Data, el = U.el, X = V.Export, A = V.Assign;
  var TE = V.TestExport = {};
  var KIND = [['core', 'Core'], ['topic', 'Topic'], ['both', 'Cả hai']];
  function lc(s) { return String(s == null ? '' : s).trim().toLowerCase(); }
  function letters(i) { return String.fromCharCode(65 + i); }
  function I() { return V.App.i; }

  TE.view = function () {
    var app = I(), user = app.user();
    if (!user || !user.teacher) { V.App.go('#/'); return; }
    app.stopCurrent(); app.theme('core');
    var st = { mode: 'set', rdId: '', parts: {}, kind: 'both', counts: X.defaultCounts(0), cls: '', idx: null, idxMsg: '', title: '', hint: false, key: true, model: null, note: '' };
    var left = el('div', { class: 'tex-left' }), right = el('div', { class: 'tex-right' }), rowOf = new WeakMap();
    var wrap = el('div', { class: 'tex' }, [
      el('div', { class: 'run-head' }, [el('h1', { text: 'Xuất đề kiểm tra' })]),
      el('p', { class: 'dim', text: 'Chọn từ, chọn dạng câu hỏi, xem trước và sửa ngay trên trang, rồi tải file Word.' }),
      el('div', { class: 'tex-grid' }, [left, right])]);

    /* ---------- dữ liệu nguồn ---------- */
    function tests() { return A.tests(app.userPrograms()); }
    function rdsAvailable() {
      var out = [];
      tests().forEach(function (t) {
        var ps = t.parts.filter(function (rd) { return st.mode === 'set' || (st.idx && st.idx[rd.id] && st.idx[rd.id].count > 0); });
        if (ps.length) out.push({ t: t, parts: ps });
      });
      return out;
    }
    function curRd() { return D.readingsById[st.rdId]; }
    function partList(rd) {
      var ps = D.splitParts(rd);
      return ps.map(function (ws, i) {
        var arr = st.mode === 'class' && st.idx && st.idx[rd.id] ? ws.filter(function (w) { return st.idx[rd.id].words[lc(w.word)]; }) : ws;
        return { k: i + 1, words: arr };
      }).filter(function (p) { return p.words.length; });
    }
    function chosenAll() {   // theo phần đã tick, chưa lọc core/topic
      var rd = curRd(), seen = {}, out = []; if (!rd) return out;
      partList(rd).forEach(function (p) { if (!st.parts[p.k]) return; p.words.forEach(function (w) { if (!seen[w.id]) { seen[w.id] = 1; out.push(w); } }); });
      return out;
    }
    function chosen() { return chosenAll().filter(function (w) { return st.kind === 'both' || (st.kind === 'core') === (w.type === 'core'); }); }
    function defaultTitle() {
      var rd = curRd(); if (!rd) return 'Kiểm tra từ vựng';
      var ps = partList(rd), on = ps.filter(function (p) { return st.parts[p.k]; });
      return 'Kiểm tra từ vựng — ' + rd.title + (ps.length > 1 && on.length < ps.length ? ' · Phần ' + on.map(function (p) { return p.k; }).join(', ') : '');
    }
    function resetCounts() { st.counts = X.defaultCounts(chosen().length, st.kind === 'topic'); st.title = defaultTitle(); }

    /* ---------- tạo đề ---------- */
    function regen() {
      var ws = chosen();
      st.model = ws.length ? X.model(ws, { title: st.title, counts: st.counts, hintFirst: st.hint, answerKey: st.key }) : null;
      st.note = ''; drawLeft(); drawRight();
    }
    function guard(fn) {   // đổi cài đặt sẽ làm mới đề: hỏi trước nếu đã có chỗ sửa
      if (st.model && X.hasEdits(st.model) && !confirm('Đề đang có chỗ đã sửa. Đổi cài đặt sẽ tạo lại đề và mất các chỗ sửa. Tiếp tục?')) { drawLeft(); return; }
      fn(); regen();
    }
    function pickRd(id) {
      st.rdId = id; st.parts = {}; var rd = curRd();
      if (rd) { var ps = partList(rd); ps.forEach(function (p) { st.parts[p.k] = true; }); }
      resetCounts();
    }

    /* ---------- cột trái: cài đặt ---------- */
    function seg(opts, cur, onPick, cls) {
      return el('div', { class: 'tex-seg ' + (cls || '') }, opts.map(function (o) {
        return el('button', { class: 'tex-sg' + (cur === o[0] ? ' on' : ''), type: 'button', 'aria-pressed': cur === o[0] ? 'true' : 'false', text: o[1], onclick: function () { if (cur !== o[0]) onPick(o[0]); } });
      }));
    }
    function drawLeft() {
      left.innerHTML = '';
      var avail = rdsAvailable();
      // 1 · chọn từ
      var c1 = el('section', { class: 'tex-card' }, [el('h2', { text: '1 · Chọn từ' })]);
      c1.appendChild(seg([['set', 'Theo bộ và phần'], ['class', 'Từ đã giao cho lớp']], st.mode, function (m) {
        guard(function () { st.mode = m; st.rdId = ''; st.parts = {}; st.model = null; st.counts = X.defaultCounts(0); });
      }));
      if (st.mode === 'class') {
        var classes = (user.classes || []).filter(function (c) { return app.userPrograms().indexOf(c.program) >= 0; });
        var sc = el('select', { id: 'tex-class', 'aria-label': 'Lớp' }, [el('option', { value: '', text: '— chọn lớp —' })].concat(classes.map(function (c) {
          return el('option', { value: c['class'], text: c['class'] + (c.name ? ' · ' + c.name : ''), selected: st.cls === c['class'] ? true : null }); })));
        sc.addEventListener('change', function () {
          var v = String(this.value || '').trim().toUpperCase();
          guard(function () { st.cls = v; st.idx = null; st.idxMsg = v ? 'Đang đọc danh sách đã giao của lớp ' + v + '…' : ''; st.rdId = ''; st.parts = {}; st.model = null; });
          if (v) A.fetch(v).then(function (r) { if (st.cls !== v) return; st.idx = r.ok ? A.index(r.rows) : null; st.idxMsg = r.ok ? '' : 'Chưa đọc được danh sách đã giao của lớp (kiểm tra Apps Script / mạng).'; drawLeft(); });
        });
        c1.appendChild(el('label', { class: 'tex-fld' }, [el('span', { text: 'Lớp' }), sc]));
        if (st.idxMsg) c1.appendChild(el('p', { class: 'dim', role: 'status', text: st.idxMsg }));
      }
      var selRd = el('select', { id: 'tex-set', 'aria-label': 'Bộ từ' }, [el('option', { value: '', text: '— chọn bộ từ —' })].concat(avail.map(function (g) {
        return el('optgroup', { label: g.t.unit + (g.t.book ? ' · ' + g.t.book : '') }, g.parts.map(function (rd) { return el('option', { value: rd.id, text: rd.title || rd.id, selected: st.rdId === rd.id ? true : null }); }));
      })));
      selRd.addEventListener('change', function () { var v = this.value; guard(function () { pickRd(v); }); });
      if (!(st.mode === 'class' && !st.idx)) c1.appendChild(el('label', { class: 'tex-fld' }, [el('span', { text: 'Bộ từ' }), selRd]));
      if (st.mode === 'class' && st.idx && !avail.length) c1.appendChild(el('p', { class: 'warn', text: 'Lớp này chưa được giao từ nào.' }));
      var rd = curRd();
      if (rd) {
        var ps = partList(rd), allOn = ps.every(function (p) { return st.parts[p.k]; });
        c1.appendChild(el('div', { class: 'tex-fld' }, [el('div', { class: 'tex-fl-h' }, [el('span', { text: 'Phần (chọn một hoặc nhiều)' }),
          ps.length > 1 ? el('button', { class: 'linkbtn', type: 'button', id: 'tex-allparts', text: allOn ? 'Bỏ chọn' : 'Chọn cả bộ', onclick: function () {
            guard(function () { ps.forEach(function (p) { st.parts[p.k] = !allOn; }); resetCounts(); }); } }) : null]),
          el('div', { class: 'tex-chips' }, ps.map(function (p) {
            var on = !!st.parts[p.k];
            return el('button', { class: 'tex-chip' + (on ? ' on' : ''), type: 'button', 'aria-pressed': on ? 'true' : 'false', 'data-part': p.k,
              text: (ps.length > 1 ? 'Phần ' + p.k : 'Cả bộ') + ' · ' + p.words.length + ' từ', onclick: function () { guard(function () { st.parts[p.k] = !on; resetCounts(); }); } });
          }))]));
        var all = chosenAll(), nc = all.filter(function (w) { return w.type === 'core'; }).length;
        c1.appendChild(el('div', { class: 'tex-fld' }, [el('span', { text: 'Loại từ' }), seg(KIND, st.kind, function (k) { guard(function () { st.kind = k; resetCounts(); }); }, 'tex-kind'),
          el('div', { class: 'tex-ratio' }, [el('span', { class: 'chip core', text: '● ' + nc + ' core' }), el('span', { class: 'chip topic', text: '◆ ' + (all.length - nc) + ' topic' }),
            el('span', { class: 'dim', text: st.kind === 'both' ? '= ' + all.length + ' từ. Khi lấy ít hơn, đề giữ đúng tỉ lệ core/topic của phần.' : 'Chỉ lấy ' + (st.kind === 'core' ? 'core' : 'topic') + ': ' + chosen().length + ' từ.' })])]));
      }
      left.appendChild(c1);

      // 2 · dạng câu hỏi
      var n = chosen().length, need = X.needWords(st.counts), c2 = el('section', { class: 'tex-card' }, [el('h2', { text: '2 · Dạng câu hỏi' })]);
      X.TYPES.forEach(function (t) {
        var inp = el('input', { type: 'number', min: 0, max: 60, value: st.counts[t[0]], id: 'ex-n-' + t[0], 'aria-label': t[1] });
        inp.addEventListener('change', function () { var v = Math.max(0, parseInt(this.value, 10) || 0); guard(function () { st.counts[t[0]] = v; }); });
        c2.appendChild(el('div', { class: 'tex-row' }, [el('span', { text: t[1] }), inp]));
      });
      var over = need > n;
      c2.appendChild(el('div', { class: 'tex-meter', role: 'status', id: 'tex-meter' }, [
        el('div', { class: 'tex-m-h' }, [el('b', { text: 'Cần ' + need + ' / có ' + n + ' từ' }), el('span', { class: over ? 'bad' : 'good', text: !n ? '' : over ? 'Thiếu ' + (need - n) + ' từ' : need === n ? 'Vừa đủ' : 'Còn dư ' + (n - need) + ' từ' })]),
        el('div', { class: 'tex-bar' }, [el('i', { style: 'width:' + (n ? Math.min(100, Math.round(need / n * 100)) : 0) + '%' + (over ? ';background:var(--bad)' : '') })]),
        el('p', { class: 'dim', text: 'Dịch nghĩa, Sắp xếp và Nối không dùng chung từ với dạng khác (vì sẽ lộ đáp án). Chỉ Điền từ và Trắc nghiệm được dùng chung từ.' })]));
      var hint = el('input', { type: 'checkbox', checked: st.hint ? true : null, id: 'ex-hint' }), key = el('input', { type: 'checkbox', checked: st.key ? true : null, id: 'ex-ans' });
      hint.addEventListener('change', function () { st.hint = this.checked; if (st.model) { st.model.hintFirst = st.hint; drawRight(); } });
      key.addEventListener('change', function () { st.key = this.checked; if (st.model) { st.model.answerKey = st.key; drawRight(); } });
      c2.appendChild(el('label', { class: 'fchk' }, [hint, ' Dịch nghĩa: gợi ý chữ cái đầu']));
      c2.appendChild(el('label', { class: 'fchk' }, [key, ' Có trang đáp án ở cuối']));
      left.appendChild(c2);
      left.appendChild(el('div', { class: 'tex-act' }, [
        el('button', { class: 'btn primary', type: 'button', id: 'ex-go', text: 'Tải file Word', disabled: st.model ? null : true, onclick: function () {
          if (!st.model) return; X.download(st.model, 'kiem-tra-tu-vung.docx'); st.note = '✔ Đã tạo file: ' + st.model.sections.length + ' phần, ' + X.countItems(st.model) + ' câu.'; drawNote(); } }),
        el('button', { class: 'btn ghost', type: 'button', id: 'ex-shuffle', text: 'Xáo lại đề', disabled: st.model ? null : true, onclick: function () { guard(function () { /* tạo lại với cùng cài đặt */ }); } }),
        el('button', { class: 'btn ghost', type: 'button', id: 'ex-reset', text: 'Đặt lại mặc định', title: 'Đưa cài đặt về như ban đầu, vẫn giữ bộ và phần đã chọn', disabled: st.rdId ? null : true, onclick: function () {
          var did = false;   // giữ bộ + phần đang chọn; Core/Topic về "Cả hai", số câu về gợi ý, hai ô tick về mặc định, rồi tạo lại đề
          guard(function () { did = true; st.kind = 'both'; st.hint = false; st.key = true; resetCounts(); });
          if (did) { st.note = '✔ Đã đặt lại cài đặt mặc định.'; drawNote(); } } })]));
      left.appendChild(el('p', { class: 'good-line', id: 'tex-note', role: 'status' }));
      drawNote();
    }
    function drawNote() { var n = U.$('#tex-note'); if (n) n.textContent = st.note || ''; }

    /* ---------- cột phải: tờ đề xem trước ---------- */
    function ed(val, set, it, cls) {   // chữ sửa được tại chỗ
      var s = el('span', { class: 'ed ' + (cls || ''), contenteditable: 'true', spellcheck: 'false', role: 'textbox', text: val });
      s.addEventListener('input', function () { set(s.textContent.replace(/\s+/g, ' ')); markEdited(it); });
      s.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); s.blur(); } });
      s.addEventListener('paste', function (e) { e.preventDefault(); var t = ((e.clipboardData || global.clipboardData).getData('text') || '').replace(/\s+/g, ' '); document.execCommand('insertText', false, t); });
      return s;
    }
    function markEdited(it) {
      if (!it || it.edited) return; it.edited = true;
      var r = rowOf.get(it); if (r) r.classList.add('edited');
      drawKey(); drawBadge();
    }
    function nEdited() { var n = 0; if (st.model) st.model.sections.forEach(function (s) { s.items.forEach(function (it) { if (it.edited) n++; }); }); return n; }
    function drawBadge() { var b = U.$('#tex-badge'); if (b) { var n = nEdited(); b.textContent = n ? 'Đã sửa ' + n + ' câu' : ''; b.hidden = !n; } }
    function actions(s, it) {
      var canRep = s.type !== 'match' && st.model.free.some(function (w) { return s.type !== 'gap' || st.model._ctx.gapFor(w); });
      return el('span', { class: 'tex-ia' }, [
        el('button', { class: 'tex-ib', type: 'button', 'data-act': 'replace', title: canRep ? 'Thay bằng một từ chưa dùng' : 'Không còn từ chưa dùng phù hợp', disabled: canRep ? null : true, text: 'Đổi từ khác',
          onclick: function () { if (!X.replaceItem(st.model, s.id, it.id)) st.note = 'Không còn từ chưa dùng phù hợp để đổi.'; else st.note = ''; drawRight(); drawLeft(); } }),
        el('button', { class: 'tex-ib', type: 'button', 'data-act': 'del', text: 'Xoá câu', onclick: function () { X.deleteItem(st.model, s.id, it.id); drawRight(); drawLeft(); } })]);
    }
    function rowEl(s, it, kids) {
      var r = el('div', { class: 'tex-q' + (it.edited ? ' edited' : ''), 'data-item': it.id }, kids.concat([el('span', { class: 'tex-tag', text: 'đã sửa' }), s.type === 'match' ? null : actions(s, it)]));
      rowOf.set(it, r); return r;
    }
    function drawSheet(sheet) {
      var m = st.model, n = 0;
      sheet.appendChild(el('div', { class: 'tex-title' }, [ed(m.title, function (v) { m.title = v; st.title = v; m.titleEdited = true; }, null)]));
      sheet.appendChild(el('div', { class: 'tex-line', text: 'Họ và tên: ______________   Lớp: _____   Ngày: _____   Điểm: ____' }));
      m.sections.forEach(function (s) {
        n++;
        sheet.appendChild(el('div', { class: 'tex-sh' }, [el('b', { text: 'Phần ' + n + '. ' }), ed(s.title, function (v) { s.title = v; s.edited = true; }, null, 'b'),
          el('button', { class: 'tex-ib', type: 'button', 'data-act': 'delsec', text: 'Xoá phần', onclick: function () { X.deleteSection(m, s.id); drawRight(); drawLeft(); } })]));
        if (s.type === 'gap') sheet.appendChild(el('div', { class: 'tex-box', text: 'Từ cho sẵn:  ' + X.boxWords(s).join('  ·  ') }));
        s.items.forEach(function (it, i) {
          if (s.type === 'trans') sheet.appendChild(rowEl(s, it, [el('span', { text: (i + 1) + '. ' }), ed(it.q, function (v) { it.q = v; }, it),
            el('span', { text: (m.hintFirst ? '   (bắt đầu bằng "' + String(it.ans).charAt(0) + '")' : '') + '   ______________________' })]));
          else if (s.type === 'scr') sheet.appendChild(rowEl(s, it, [el('span', { text: (i + 1) + '. ' }), ed(it.q, function (v) { it.q = v; }, it), el('span', { text: '  →  ______________________   (' }), ed(it.hint, function (v) { it.hint = v; }, it), el('span', { text: ')' })]));
          else if (s.type === 'gap') sheet.appendChild(rowEl(s, it, [el('span', { text: (i + 1) + '. ' }), ed(it.q, function (v) { it.q = v; }, it)]));
          else if (s.type === 'mcq') {
            var opts = el('span', { class: 'tex-opts' }, it.opts.map(function (o, k) { return el('span', { class: 'tex-opt' }, [el('span', { text: letters(k) + '. ' }), ed(o, function (v) { it.opts[k] = v; }, it)]); }));
            sheet.appendChild(rowEl(s, it, [el('span', { text: (i + 1) + '. ' }), ed(it.q, function (v) { it.q = v; }, it), el('div', { class: 'tex-ol' }, [opts])]));
          } else if (s.type === 'match') {
            var tb = el('table', { class: 'tex-mt' }, it.left.map(function (l, k) {
              return el('tr', {}, [el('td', {}, [el('span', { text: (k + 1) + '. ' }), ed(l, function (v) { it.left[k] = v; }, it), el('span', { text: '   ____' })]),
                el('td', {}, [el('span', { text: letters(k) + '. ' }), ed(it.right[k], function (v) { it.right[k] = v; }, it)])]); }));
            var box = el('div', { class: 'tex-q' + (it.edited ? ' edited' : ''), 'data-item': it.id }, [tb, el('span', { class: 'tex-tag', text: 'đã sửa' })]); rowOf.set(it, box); sheet.appendChild(box);
          }
        });
      });
    }
    function drawKey() {
      var k = U.$('#tex-key'); if (!k || !st.model) return; k.innerHTML = '';
      var m = st.model; if (!m.answerKey) { k.appendChild(el('p', { class: 'dim', text: 'Đã tắt "Có trang đáp án ở cuối": file Word sẽ không có trang đáp án.' })); return; }
      k.appendChild(el('div', { class: 'tex-title sm', text: 'ĐÁP ÁN — ' + m.title }));
      m.sections.forEach(function (s, si) {
        var line = el('div', { class: 'tex-kl' }, [el('b', { text: 'Phần ' + (si + 1) })]), bad = [];
        s.items.forEach(function (it, i) {
          var cell = el('span', { class: 'tex-kc' + (it.edited ? ' edited' : '') }, [s.type === 'match' ? null : el('span', { text: (i + 1) + '. ' }), ed(it.ans, function (v) { it.ans = v; }, null, 'key')]);
          line.appendChild(cell); if (it.edited && s.type !== 'match') bad.push(i + 1); else if (it.edited) bad.push('nhóm ' + (i + 1));
        });
        k.appendChild(line);
        if (bad.length) k.appendChild(el('p', { class: 'tex-remind', text: 'Câu ' + bad.join(', ') + ' ở Phần ' + (si + 1) + ' đã sửa nội dung. Hãy kiểm tra lại đáp án cho khớp.' }));
      });
    }
    function drawRight() {
      right.innerHTML = '';
      var m = st.model;
      right.appendChild(el('div', { class: 'tex-rh' }, [el('h2', { text: '3 · Xem trước và chỉnh sửa' }), el('span', { class: 'tex-badge', id: 'tex-badge', hidden: true }), el('span', { class: 'dim', text: 'Bấm vào chữ để gõ sửa.' })]));
      if (!m) { right.appendChild(el('div', { class: 'panel msg', id: 'tex-empty' }, [el('p', { text: st.mode === 'class' && !st.cls ? 'Chọn lớp, rồi chọn bộ từ và phần để xem đề.' : 'Chọn bộ từ và phần ở bên trái để xem đề.' })])); return; }
      if (m.warnings.length) right.appendChild(el('div', { class: 'panel msg warn', role: 'status' }, m.warnings.map(function (w) { return el('p', { text: 'Lưu ý: ' + w }); })));
      var sheet = el('div', { class: 'tex-sheet', id: 'tex-sheet' }); drawSheet(sheet); right.appendChild(sheet);
      right.appendChild(el('div', { class: 'tex-sheet tex-keysheet', id: 'tex-key' })); drawKey(); drawBadge();
    }

    pickRd('');
    drawLeft(); drawRight();
    app.mount(wrap);
    TE._state = st;   // phục vụ kiểm thử
  };
})(window);
