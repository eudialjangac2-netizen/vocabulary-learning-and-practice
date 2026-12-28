/* ============================================================
   vocab-progress.js — Màn "Học sinh & tiến độ" của giáo viên (28/12/2026)
   Đọc kết quả học sinh đã ghi ở trang "Từ vựng" (Apps Script: action=classProgress), gom theo học sinh → bộ từ → phần → cấp.
   Phần tính toán (aggregate…) là hàm thuần, không đụng giao diện, để kiểm thử riêng.
   ============================================================ */
(function (global) {
  'use strict';
  var V = global.VOCAB, U = V.U, D = V.Data, Act = V.Act, el = U.el;
  var P = V.Progress = {};
  var TZH = 7;

  /* ---------------- tính toán ---------------- */
  // "28/12/2026 19:36:05" (giờ Việt Nam) hoặc ISO → mili-giây; không đọc được → null
  P.parseTime = function (s) {
    s = String(s == null ? '' : s).trim(); if (!s || s === '-') return null;
    var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
    if (m) return Date.UTC(+m[3], +m[2] - 1, +m[1], +(m[4] || 0) - TZH, +(m[5] || 0), +(m[6] || 0));
    var t = Date.parse(s); return isNaN(t) ? null : t;
  };
  P.dayOf = function (ts) { return Math.floor((ts + TZH * 3600e3) / 864e5); };
  P.agoText = function (ts, now) {
    if (ts == null) return 'Chưa học';
    var d = P.dayOf(now) - P.dayOf(ts);
    return d <= 0 ? 'Hôm nay' : d === 1 ? 'Hôm qua' : d + ' ngày trước';
  };
  P.fmtDur = function (sec) { return sec < 60 ? sec + ' giây' : sec < 3600 ? Math.round(sec / 60) + ' phút' : (Math.round(sec / 360) / 10) + ' giờ'; };

  // Ghép dòng kết quả với danh sách lớp: theo mã học sinh → theo tên (bỏ dấu) → tên gõ là mã. Không ghép được → unmatched.
  function tokKey(n) { return U.norm(n).split(' ').filter(String).sort().join(' '); }
  P.attach = function (roster, rows) {
    var byCode = {}, byName = {}, byTok = {}, list = (roster || []).map(function (r) { var s = { code: String(r.code || '').toUpperCase(), name: r.name || r.code, rows: [] }; if (s.code) byCode[s.code] = s; var nk = U.norm(s.name); if (nk && !byName[nk]) byName[nk] = s; var tk = tokKey(s.name); if (tk) byTok[tk] = byTok[tk] ? null : s; return s; });
    var unmatched = [];
    (rows || []).forEach(function (r) {
      var s = (r.c && r.c !== '-' && byCode[String(r.c).toUpperCase()]) || byName[U.norm(r.n)] || byCode[String(r.n || '').toUpperCase()] || byTok[tokKey(r.n)];   // cuối cùng: cùng bộ chữ nhưng đảo thứ tự họ tên (chỉ khi duy nhất)
      (s ? s.rows : unmatched).push(r);
    });
    return { students: list, unmatched: unmatched };
  };

  // Một "lượt làm" → thông tin cần dùng
  P.parseRow = function (r) {
    var t0 = P.parseTime(r.t0), t1 = P.parseTime(r.t1), k = String(r.k || '');
    return { t: t1 || t0, t0: t0, passed: /^Đạt/.test(k), doing: /^Đang/.test(k), done: /^Đạt|^Chưa đạt/.test(k), scope: r.m === 'Core' ? 'core' : r.m === 'Topic' ? 'topic' : 'both',
      a: r.a || 0, f: r.f || 0, tabs: r.x || 0, secs: r.s || 0, wrong: r.w && r.w !== '-' ? r.w.split(/,\s*/).filter(String) : [] };
  };

  // Trạng thái từng cấp của một học sinh trong MỘT phần: rows = các dòng của học sinh có Tên bài = tên phần; levelKeyOf(label) → khoá cấp
  // run: {words, kind…}; keys: các cấp bắt buộc; typesIn(run) → ['core','topic']; trả về {byKey, done, total, last, a, f, tabs, secs, wrong}
  P.runState = function (rows, run, keys, levelKeyOf, typesIn) {
    var by = {}, last = null, a = 0, f = 0, tabs = 0, secs = 0, wrong = {};
    keys.forEach(function (k) { by[k] = { key: k, tried: 0, passed: false, doing: false, scopes: {}, best: null, tabs: 0, secs: 0, last: null }; });
    rows.forEach(function (r) {
      var k = levelKeyOf(r.l); if (!k || !by[k]) return;
      var p = P.parseRow(r), lv = by[k];
      lv.tried++; lv.tabs += p.tabs; lv.secs += p.secs; tabs += p.tabs; secs += p.secs;
      if (p.t != null && (lv.last == null || p.t > lv.last)) lv.last = p.t;
      if (p.t != null && (last == null || p.t > last)) last = p.t;
      if (p.doing) lv.doing = true;
      if (p.done) { a += p.a; f += p.f; var acc = p.a ? Math.round(p.f / p.a * 100) : null; if (acc != null && (lv.best == null || acc > lv.best)) lv.best = acc; }
      if (p.passed) { lv.passed = true; lv.scopes[p.scope] = 1; }
      p.wrong.forEach(function (w) { wrong[w] = (wrong[w] || 0) + 1; });
    });
    var ts = typesIn(run), done = 0;
    keys.forEach(function (k) {
      var lv = by[k], L = Act.LEVELS[k], ok = lv.passed && (!L.scope || lv.scopes.both || ts.every(function (t) { return lv.scopes[t]; }));
      lv.ok = !!ok; if (ok) done++;
    });
    return { byKey: by, done: done, total: keys.length, last: last, a: a, f: f, tabs: tabs, secs: secs, wrong: wrong, started: rows.some(function (r) { return levelKeyOf(r.l); }) };
  };

  /* ---------------- giao diện ---------------- */
  var I;   // nội bộ của vocab-app.js (V.App.i)
  var st = { cls: '', set: '', filter: 'all', more: false, data: {}, loading: false, err: '' };
  function userClasses() { return (I.user().classes || []); }
  function levelKeyOf(label) {
    var m = P._lm; if (!m) {
      m = P._lm = {};
      Object.keys(Act.LEVELS).forEach(function (k) { m[Act.LEVELS[k].label] = k; });
      Object.keys(Act.CORE_LABELS || {}).forEach(function (k) { m[Act.CORE_LABELS[k]] = k; });
    }
    return m[label] || null;
  }
  function requiredKeys(run) { return I.levelList(run).filter(function (k) { return k !== 'rev' && I.avail(run, k).ok && (run.kind === 'test' || !Act.LEVELS[k].optional); }); }
  function setsFor(cls) {
    var prog = cls && cls.program;
    return D.readings.filter(function (rd) { return rd.branch !== 'class' && (!prog || rd.program === prog); });
  }
  function fetchClass(cls, force) {
    var key = cls.class, c = st.data[key];
    if (c && !force && Date.now() - c.at < 60000) return Promise.resolve(c);
    var a = I.user().auth || {};
    return I.webhookJson('action=classProgress&teacher=' + encodeURIComponent(a.teacher || '') + '&password=' + encodeURIComponent(a.password || '') + '&class=' + encodeURIComponent(key)).then(function (r) {
      if (r.state !== 'json') throw new Error(r.state === 'off' ? 'off' : 'net');
      var j = r.j;
      if (!j || !j.ok) throw new Error(j && j.reason === 'auth' ? 'auth' : j && j.reason === 'class' ? 'class' : 'old');
      if (!(j.v >= 1)) throw new Error('old');   // Apps Script bản cũ trả lời chung chung
      var att = P.attach(j.roster, j.rows);
      var out = { at: Date.now(), cls: key, students: att.students, unmatched: att.unmatched, total: (j.rows || []).length, serverAt: j.at };
      st.data[key] = out; return out;
    });
  }
  function errText(e) {
    var m = String(e && e.message || e);
    return m === 'off' ? 'Chưa kết nối được Google Sheet (chưa cấu hình webhook).' : m === 'net' ? 'Chưa tải được dữ liệu (mạng yếu?). Bấm "Làm mới" để thử lại.'
      : m === 'auth' ? 'Mã giáo viên hoặc mật khẩu chưa khớp. Đăng xuất rồi đăng nhập lại nhé.' : m === 'class' ? 'Lớp này không nằm trong danh sách lớp của thầy/cô.'
      : 'Apps Script chưa là bản mới (chưa có phần tiến độ học sinh). Dán lại file .gs, chạy "Cập nhật định dạng các trang" và tạo phiên bản triển khai mới.';
  }
  // tính trạng thái của một học sinh trong một bộ: danh sách phần + tổng
  function setView(stu, rd) {
    var runs = I.partRuns(rd), tot = { done: 0, total: 0, last: null, a: 0, f: 0, tabs: 0, secs: 0, wrong: {}, started: false };
    var parts = runs.map(function (run) {
      var keys = requiredKeys(run), rows = stu.rows.filter(function (r) { return r.b === run.title || (runs.length > 1 && r.b === rd.title); });   // lượt làm cả bộ (trước khi chia phần) được tính cho mọi phần, giống tiến độ phía học sinh
      var s = P.runState(rows, run, keys, levelKeyOf, I.typesIn);
      s.run = run; tot.done += s.done; tot.total += s.total; tot.a += s.a; tot.f += s.f; tot.tabs += s.tabs; tot.secs += s.secs; tot.started = tot.started || s.started;
      if (s.last != null && (tot.last == null || s.last > tot.last)) tot.last = s.last;
      Object.keys(s.wrong).forEach(function (w) { tot.wrong[w] = (tot.wrong[w] || 0) + s.wrong[w]; });
      return s;
    });
    tot.parts = parts; tot.finished = tot.total > 0 && tot.done >= tot.total;
    return tot;
  }
  function bar(done, total) { return el('span', { class: 'tp-bar' }, [el('i', { style: 'width:' + (total ? Math.round(done / total * 100) : 0) + '%' })]); }
  function sel(label, opts, val, onch) {
    var s = el('select', { 'aria-label': label, onchange: function () { onch(this.value); } }, opts.map(function (o) { return el('option', { value: o[0], text: o[1], selected: o[0] === val }); }));
    return el('label', { class: 'tp-sel' }, [el('span', { class: 'dim', text: label }), s]);
  }
  function tile(n, label, cls) { return el('div', { class: 'tp-tile' + (cls ? ' ' + cls : '') }, [el('b', { text: String(n) }), el('span', { text: label })]); }

  P.view = function () {
    I = V.App.i; I.stopCurrent(); I.theme('core');
    var wrap = el('div', { class: 'tprog' }), classes = userClasses();
    wrap.appendChild(el('div', { class: 'hello' }, [el('h1', { text: 'Học sinh & tiến độ' }),
      el('p', { class: 'dim', text: 'Lấy từ kết quả học sinh đã ghi trên Google Sheet. Cập nhật mỗi khi mở trang.' })]));
    if (!classes.length) {
      wrap.appendChild(el('div', { class: 'panel msg' }, [el('p', { text: 'Chưa có lớp nào gắn với tài khoản giáo viên này. Kiểm tra trang "Giáo viên" và "Lớp" trong Google Sheet.' })]));
      I.mount(wrap); return;
    }
    if (!st.cls || !classes.some(function (c) { return c.class === st.cls; })) st.cls = classes[0].class;
    var cls = classes.filter(function (c) { return c.class === st.cls; })[0], sets = setsFor(cls);
    var q = /[?&]s=([^&]+)/.exec(location.hash);
    var box = el('div', { class: 'tp-body' });
    var head = el('div', { class: 'panel tp-ctl' }, [
      sel('Lớp', classes.map(function (c) { return [c.class, c.class + (c.name ? ' · ' + c.name : '')]; }), st.cls, function (v) { st.cls = v; st.set = ''; st.more = false; st.filter = 'all'; P.view(); }),
      sets.length ? sel('Bộ từ', sets.map(function (r) { return [r.id, r.title]; }), st.set && sets.some(function (r) { return r.id === st.set; }) ? st.set : sets[0].id, function (v) { st.set = v; st.more = false; P.view(); }) : null,
      el('button', { class: 'btn ghost small', type: 'button', text: 'Làm mới', onclick: function () { load(true); } })]);
    wrap.appendChild(head); wrap.appendChild(box);
    I.mount(wrap);
    function load(force) {
      box.innerHTML = ''; box.appendChild(el('div', { class: 'panel msg' }, [el('p', { class: 'dim', text: 'Đang tải kết quả của lớp…' })]));
      st.err = '';
      fetchClass(cls, force).then(function (d) { if (!box.isConnected) return; paint(d); }).catch(function (e) { if (!box.isConnected) return; box.innerHTML = ''; box.appendChild(el('div', { class: 'panel msg warn' }, [el('p', { text: errText(e) })])); });
    }
    function paint(d) {
      box.innerHTML = '';
      var setId = st.set && sets.some(function (r) { return r.id === st.set; }) ? st.set : sets.length ? (function () {   // mặc định: bộ lớp học gần đây nhất
        var best = null, bt = -1; sets.forEach(function (rd) { var titles = {}; I.partRuns(rd).forEach(function (r) { titles[r.title] = 1; });
          d.students.forEach(function (s) { s.rows.forEach(function (r) { if (titles[r.b]) { var t = P.parseTime(r.t0) || 0; if (t > bt) { bt = t; best = rd.id; } } }); }); });
        return best || sets[0].id; })() : '';
      st.set = setId; var bsel = head.querySelector('select[aria-label="Bộ từ"]'); if (bsel) bsel.value = setId;
      var rd = sets.filter(function (r) { return r.id === setId; })[0];
      if (q) { var stu = d.students.filter(function (s) { return s.code === decodeURIComponent(q[1]); })[0]; if (stu && rd) { paintStudent(d, stu, rd); return; } }
      if (!rd) { box.appendChild(el('div', { class: 'panel msg' }, [el('p', { text: 'Chưa có bộ từ nào cho chương trình của lớp này.' })])); return; }
      paintClass(d, rd);
    }
    function paintClass(d, rd) {
      var now = Date.now(), vs = d.students.map(function (s) { return { s: s, v: setView(s, rd) }; });
      var today = P.dayOf(now), nStart = vs.filter(function (x) { return x.v.started; }).length;
      var nToday = d.students.filter(function (s) { return s.rows.some(function (r) { var t = P.parseTime(r.t0); return t != null && P.dayOf(t) === today; }); }).length;
      box.appendChild(el('div', { class: 'tp-tiles' }, [tile(d.students.length, 'học sinh trong lớp'), tile(nStart, 'đã bắt đầu bộ này'), tile(d.students.length - nStart, 'chưa bắt đầu', 'bad'), tile(nToday, 'có học hôm nay')]));
      var fs = [['all', 'Tất cả'], ['new', 'Chưa bắt đầu'], ['doing', 'Đang học'], ['done', 'Đã xong cả bộ']];
      box.appendChild(el('div', { class: 'tp-filters', role: 'group', 'aria-label': 'Lọc học sinh' }, fs.map(function (f) {
        return el('button', { class: 'tp-chip' + (st.filter === f[0] ? ' on' : ''), type: 'button', text: f[1], onclick: function () { st.filter = f[0]; st.more = false; paintAgain(); } });
      })));
      var holder = el('div', {}); box.appendChild(holder);
      function paintAgain() { box.innerHTML = ''; paintClass(d, rd); }
      var list = vs.filter(function (x) { return st.filter === 'all' || (st.filter === 'new' ? !x.v.started : st.filter === 'done' ? x.v.finished : x.v.started && !x.v.finished); });
      list.sort(function (a, b) { return (a.v.started === b.v.started ? 0 : a.v.started ? 1 : -1) || a.s.name.localeCompare(b.s.name, 'vi'); });
      var nParts = I.partRuns(rd).length, LIM = 12, shown = st.more ? list : list.slice(0, LIM);
      var th = [el('th', { text: 'Học sinh' })];
      var firstV = vs[0] && vs[0].v;
      for (var i = 0; i < nParts; i++) (function (i) {
        var dn = vs.filter(function (x) { return x.v.parts[i].total && x.v.parts[i].done >= x.v.parts[i].total; }).length;
        th.push(el('th', { class: 'tp-part' }, [el('span', { text: nParts > 1 ? 'Phần ' + (i + 1) : 'Các cấp' }), el('small', { text: 'xong ' + dn + ' / ' + vs.length })]));
      })(i);
      th.push(el('th', { text: 'Học gần nhất' }), el('th', { text: 'Đúng lần đầu' }), el('th', { text: 'Chuyển tab' }));
      var tb = el('table', { class: 'tbl tp-tbl' }, [el('thead', {}, [el('tr', {}, th)])]), body = el('tbody');
      shown.forEach(function (x) {
        var tr = el('tr', { class: 'tp-row', tabindex: '0', data: { code: x.s.code }, onclick: function () { open(x.s.code); }, onkeydown: function (e) { if (e.key === 'Enter') open(x.s.code); } });
        function open(code) { st.part = 0; location.hash = '#/teacher?sec=progress&s=' + encodeURIComponent(code); }
        tr.appendChild(el('td', {}, [el('b', { text: x.s.name }), el('div', { class: 'dim', text: x.s.code })]));
        x.v.parts.forEach(function (pt) {
          var cell;
          if (!pt.started) cell = el('span', { class: 'dim', text: '—' });
          else if (pt.total && pt.done >= pt.total) cell = el('span', { class: 'tp-ok', text: 'Xong' });
          else cell = el('span', { class: 'tp-cell' }, [bar(pt.done, pt.total), el('span', { text: pt.done + '/' + pt.total })]);
          tr.appendChild(el('td', {}, [cell]));
        });
        var old = x.v.last != null && P.dayOf(now) - P.dayOf(x.v.last) >= 3;
        tr.appendChild(el('td', { class: !x.v.started || old ? 'tp-late' : '', text: P.agoText(x.v.last, now) }));
        tr.appendChild(el('td', { text: x.v.a ? Math.round(x.v.f / x.v.a * 100) + '%' : '—' }));
        tr.appendChild(el('td', {}, [x.v.tabs >= 10 ? el('span', { class: 'tp-flag', text: String(x.v.tabs) }) : document.createTextNode(x.v.started ? String(x.v.tabs) : '—')]));
        body.appendChild(tr);
      });
      tb.appendChild(body);
      holder.appendChild(el('div', { class: 'panel tp-wrap' }, [el('div', { class: 'tbl-wrap' }, [tb])]));
      if (!list.length) holder.appendChild(el('p', { class: 'dim', text: 'Không có học sinh nào ở mục này.' }));
      if (list.length > shown.length) holder.appendChild(el('p', {}, [el('button', { class: 'btn ghost small', type: 'button', text: 'Hiện thêm ' + (list.length - shown.length) + ' học sinh', onclick: function () { st.more = true; paintAgain(); } })]));
      var note = [];
      if (!d.students.length) note.push('Lớp này chưa có học sinh nào ở trang "Mã học sinh" của Google Sheet.');
      if (d.unmatched.length) {
        var cnt = {}; d.unmatched.forEach(function (r) { cnt[r.n || '(trống)'] = (cnt[r.n || '(trống)'] || 0) + 1; });
        note.push(d.unmatched.length + ' lượt làm chưa ghép được với danh sách lớp (tên tự gõ từ trước khi có mã học sinh): ' + Object.keys(cnt).slice(0, 6).map(function (k) { return k + ' ×' + cnt[k]; }).join(', ') + '.');
      }
      note.push('Cập nhật lúc ' + new Date(d.at).toLocaleTimeString('vi-VN') + '. Tiến độ ôn cách quãng không lưu trên Sheet nên không hiện ở đây.');
      holder.appendChild(el('p', { class: 'dim tp-note', text: note.join(' ') }));
    }
    function paintStudent(d, stu, rd) {
      var now = Date.now(), v = setView(stu, rd), parts = v.parts, pi = Math.min(st.part || 0, parts.length - 1);
      box.appendChild(el('p', {}, [el('a', { class: 'tp-back', href: '#/teacher?sec=progress', text: '← Cả lớp ' + cls.class })]));
      box.appendChild(el('div', { class: 'hello' }, [el('h2', { text: stu.name }), el('div', { class: 'dim', text: stu.code + ' · ' + (cls.name || cls.class) + ' · ' + rd.title })]));
      box.appendChild(el('div', { class: 'tp-tiles' }, [tile(P.agoText(v.last, now), 'học gần nhất'), tile(v.a ? Math.round(v.f / v.a * 100) + '%' : '—', 'đúng ngay lần đầu'),
        tile(v.tabs, 'lần chuyển tab', v.tabs >= 10 ? 'bad' : ''), tile(v.secs ? P.fmtDur(v.secs) : '—', 'thời gian học bộ này')]));
      if (parts.length > 1) box.appendChild(el('div', { class: 'tp-filters', role: 'group', 'aria-label': 'Chọn phần' }, parts.map(function (p, i) {
        return el('button', { class: 'tp-chip' + (i === pi ? ' on' : ''), type: 'button', text: 'Phần ' + (i + 1) + ' · ' + p.done + '/' + p.total, onclick: function () { st.part = i; box.innerHTML = ''; paintStudent(d, stu, rd); } });
      })));
      var ps = parts[pi], tb = el('table', { class: 'tbl tp-tbl' }, [el('thead', {}, [el('tr', {}, ['Cấp', 'Kết quả', 'Đúng lần đầu', 'Số lượt', 'Chuyển tab', 'Thời gian', 'Lần gần nhất'].map(function (h) { return el('th', { text: h }); }))])]), body = el('tbody');
      Object.keys(ps.byKey).forEach(function (k) {
        var lv = ps.byKey[k], res = lv.ok ? ['Đạt', 'tp-ok'] : lv.doing && !lv.passed ? ['Đang làm', 'tp-doing'] : lv.tried ? ['Chưa đạt', 'tp-late'] : ['Chưa làm', 'dim'];
        body.appendChild(el('tr', {}, [el('td', { text: I.levelLabel(ps.run, k) }), el('td', {}, [el('span', { class: res[1], text: res[0] })]), el('td', { text: lv.best != null ? lv.best + '%' : '—' }),
          el('td', { text: lv.tried ? String(lv.tried) : '—' }), el('td', { text: lv.tried ? String(lv.tabs) : '—' }), el('td', { text: lv.secs ? P.fmtDur(lv.secs) : '—' }), el('td', { text: lv.last ? P.agoText(lv.last, now) : '—' })]));
      });
      tb.appendChild(body); box.appendChild(el('div', { class: 'panel tp-wrap' }, [el('div', { class: 'tbl-wrap' }, [tb])]));
      var ws = Object.keys(v.wrong).sort(function (a, b) { return v.wrong[b] - v.wrong[a] || a.localeCompare(b); }).slice(0, 24);
      box.appendChild(el('div', { class: 'panel' }, [el('h3', { text: 'Từ bạn này hay sai' }),
        ws.length ? el('div', { class: 'tp-words' }, ws.map(function (w) { return el('span', { class: 'tp-w' }, [w, el('small', { text: ' ×' + v.wrong[w] })]); })) : el('p', { class: 'dim', text: 'Chưa có từ sai nào được ghi lại.' })]));
    }
    if (!sets.length) { box.innerHTML = ''; box.appendChild(el('div', { class: 'panel msg' }, [el('p', { text: 'Chưa có bộ từ nào cho chương trình của lớp này.' })])); return; }
    load(false);
  };
})(window);
