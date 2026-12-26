/* ============================================================
   vocab-app.js — Giao diện: đăng nhập, thư viện, bài từ vựng, kho core,
   luồng chạy một cấp (làm lại từ sai, ghi Sheet), công cụ giáo viên
   ============================================================ */
(function (global) {
  'use strict';
  var V = global.VOCAB, U = V.U, D = V.Data, S = V.Store, Act = V.Act;
  var el = U.el, esc = U.esc;
  function CFG() { return V.CONFIG; }
  var App = V.App = { user: null, current: null, scope: {}, opts: { unlockAll: false } };
  var appEl, whoEl, homeBtn, backLink;

  /* ---------------- tiện ích giao diện ---------------- */
  function mount(node) { appEl.innerHTML = ''; appEl.appendChild(node); window.scrollTo(0, 0); }
  function chip(type, n) { return el('span', { class: 'chip ' + (type === 'core' ? 'chip-core' : 'chip-topic'), text: (type === 'core' ? '● Core' : '◆ Topic') + (n != null ? ' ' + n : '') }); }
  function theme(t) { document.body.dataset.theme = t || 'core'; }
  function displayName() { return (App.user.teacher ? '[TEST] ' : '') + App.user.name; }
  function pct(a, b) { return b ? Math.round(a / b * 100) : 0; }
  /* ---------------- chương trình (PET/IELTS) & nhóm từ ---------------- */
  // học sinh: đúng 1 chương trình theo mã lớp; giáo viên: các chương trình được phép (có thể chọn xem một)
  function userPrograms() {
    var u = App.user || {}, ps = u.teacher ? (u.programs && u.programs.length ? u.programs : D.PROGRAMS.slice()) : [u.program || 'IELTS'];
    if (u.teacher && App.progPick && ps.indexOf(App.progPick) >= 0) return [App.progPick];
    return ps;
  }
  function inScope(rd) { return userPrograms().indexOf(rd.program) >= 0 && rd.branch !== 'class'; }
  function scopedCore() {
    var ws = D.coreWords({ programs: userPrograms() });
    return App.user && !App.user.teacher && V.Assign ? V.Assign.filter(ws, userPrograms()) : ws;   // học sinh chỉ thấy từ lớp mình được giao
  }
  // học sinh chỉ thấy Part mà lớp mình đã được giao ít nhất 1 từ (giáo viên luôn thấy hết)
  function partOpenForUser(rd) { return !App.user || App.user.teacher || !V.Assign || V.Assign.partOpen(rd); }
  function progLabel(run) { return run.reading ? run.reading.program : userPrograms().join(';'); }
  function stopCurrent() { if (App.current) { App.current.aborted = true; App.current = null; } V.Audio.stop(); }

  /* ---------------- dựng "bài" (run) ---------------- */
  function readingRun(rd) {
    var ws = D.wordsOfReading(rd.id);
    return { id: rd.id, kind: 'reading', title: rd.title, sub: rd.topic || '', theme: rd.theme || 'spring', readingId: rd.id, reading: rd, words: ws, hasApply: (rd.apply || []).length > 0 };
  }
  function coreRun(act) {
    var ws = act.wordIds.map(function (id) { return D.byId[id]; }).filter(Boolean);
    return { id: 'core:' + act.created, kind: 'core', title: 'Kho từ core · buổi ' + act.no, sub: 'Danh sách sống từ mọi bài Reading', theme: 'core', words: ws, hasApply: false, created: act.created };
  }
  /* ---- thẻ "Ôn cả Test": gom mọi Part cùng unit + book, không khoá cấp ---- */
  function slug(x) { return U.norm(x || '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
  function testKey(rd) { return 'test:' + slug(rd.unit || 'khac'); }   // KHÔNG đưa tên sách vào khoá (khoá nằm trên đường dẫn → lộ sách cho học sinh)
  function testParts(rid) { return D.readings.filter(function (rd) { return inScope(rd) && rd.unit && testKey(rd) === rid; }); }
  function testRun(rid) {
    var parts = testParts(rid); if (!parts.length) return null;
    var seen = {}, ws = [];
    parts.forEach(function (rd) { D.wordsOfReading(rd.id).forEach(function (w) { if (!seen[w.id]) { seen[w.id] = 1; ws.push(w); } }); });
    if (!App.user.teacher && V.Assign) ws = V.Assign.filter(ws, userPrograms());   // học sinh: chỉ từ lớp được giao
    ws.sort(function (a, b) { return a.type === b.type ? 0 : a.type === 'core' ? -1 : 1; });
    var rd0 = parts[0];
    return { id: rid, kind: 'test', title: 'Ôn cả ' + rd0.unit, sub: parts.length + ' Part · ôn và luyện (không khoá theo thứ tự)', theme: 'core', words: ws, hasApply: false, parts: parts, program: rd0.program };
  }
  function getRun(rid) {
    if (rid === 'review') return reviewRun();
    if (rid.indexOf('test:') === 0) { var tr = testRun(rid); if (!tr) App.flash = 'Chưa có từ nào để ôn trong Test này.'; return tr && tr.words.length ? tr : null; }
    if (rid.indexOf('core:') === 0) { var a = S.d.core.active; return a && ('core:' + a.created) === rid ? coreRun(a) : null; }
    rid = D.canonId(rid);
    var rd = D.readingsById[rid];
    if (rd && rd.branch === 'class') { App.flash = 'Bộ từ "sách học tại lớp" chưa mở trên web.'; return null; }
    if (rd && !inScope(rd) && !(App.user.teacher && (App.user.programs || D.PROGRAMS).indexOf(rd.program) >= 0)) {
      App.flash = 'Bộ từ này thuộc chương trình ' + rd.program + ' nên tài khoản này chưa mở được. Hỏi giáo viên nhé.'; return null;
    }
    if (rd && !partOpenForUser(rd)) { App.flash = 'Cô chưa giao bộ từ này cho lớp của em.'; return null; }
    return rd ? readingRun(rd) : null;
  }
  // chọn từ cho một buổi ôn cách quãng. scope: 'both' | 'core' | 'topic'; early = cả từ chưa đến hạn
  App.reviewScope = App.reviewScope || 'both';
  function pickReview(scope, early) {
    var max = CFG().review.maxWords, share = CFG().review.coreShare == null ? 0.7 : CFG().review.coreShare;
    var ids = (early ? S.activeRevIds() : S.dueIds()).filter(function (id) { return D.byId[id] && (scope === 'both' || D.byId[id].type === scope); })
      .sort(function (x, y) { return S.d.words[x].rev.next - S.d.words[y].rev.next; });   // quá hạn lâu nhất trước
    if (scope !== 'both') return ids.slice(0, max);
    var core = ids.filter(function (id) { return D.byId[id].type === 'core'; }), topic = ids.filter(function (id) { return D.byId[id].type !== 'core'; });
    var nCore = Math.min(core.length, Math.ceil(max * share)), nTopic = Math.min(topic.length, max - nCore);
    nCore = Math.min(core.length, max - nTopic);                                            // thiếu topic thì core bù
    return core.slice(0, nCore).concat(topic.slice(0, nTopic));
  }
  function reviewRun(scope, early) {
    var ids = pickReview(scope || App.reviewScope, early);
    return { id: 'review', kind: 'review', title: 'Ôn cách quãng', sub: 'Từ đến hạn ôn lại', theme: 'core', words: ids.map(function (i) { return D.byId[i]; }), hasApply: false };
  }
  function scopeWords(run, scope) {
    return run.words.filter(function (w) { return scope === 'both' || !scope || w.type === scope; });
  }
  function applyIds(run, key) {
    var s = {}, list = (run.reading && run.reading.apply) || [];
    if (key && Act.passagePlan) { var pl = Act.passagePlan(run); if (pl[key]) list = pl[key]; }
    list.forEach(function (b) { U.parseGaps(b.text || '').forEach(function (g) { if (g.t === 'blank') s[g.wid] = 1; }); });
    return s;
  }
  // danh sách mã từ cho một cấp
  function idsFor(run, key, scope) {
    var L = Act.LEVELS[key], ws = run.words, out;
    if (key === 'rev') {
      var act = ws.filter(function (w) { var p = S.peek(w.id); return p && p.rev && p.rev.active && (run.kind === 'review' || (p.rev.src !== 'good' && !p.rev.step)); });
      act.sort(function (a, b) { return S.peek(a.id).rev.next - S.peek(b.id).rev.next; });
      if (run.kind === 'review') return act.map(function (w) { return w.id; });
      return act.slice(0, CFG().review.maxWords).map(function (w) { return w.id; });
    }
    if (L.coreOnly) {
      var core = ws.filter(function (w) { return w.type === 'core'; });
      if (key === 'copy') return core.filter(function (w) { return !!w.exNew; }).map(function (w) { return w.id; });
      if (key === 'app1') return core.filter(function (w) { return !!Act.util.qSentence(w); }).map(function (w) { return w.id; });
      if (run.kind === 'reading' && run.hasApply) {            // từ nào có chỗ trống trong đoạn văn của CẤP này
        var ai = applyIds(run, key); return core.filter(function (w) { return ai[w.id]; }).map(function (w) { return w.id; });
      }
      return core.filter(function (w) { return !!w.exNew; }).map(function (w) { return w.id; });
    }
    if (L.scope) return scopeWords(run, scope).map(function (w) { return w.id; });
    return ws.map(function (w) { return w.id; });
  }
  function avail(run, key) {
    var L = Act.LEVELS[key];
    if (L.needs === 'reading' && !(run.kind === 'reading' && run.reading && (run.reading.text || []).length)) return { ok: false, reason: 'Cần bài đọc (không có trong chế độ này)' };
    if (L.needs === 'apply' && !(run.kind === 'reading' && run.hasApply)) return { ok: false, reason: 'Bộ này chưa có đoạn văn vận dụng' };
    if (key === 'rev') return { ok: true };
    if (!idsFor(run, key, 'both').length) return { ok: false, reason: L.coreOnly ? 'Chưa có từ core kèm câu ví dụ mới' : 'Không có từ' };
    return { ok: true };
  }
  function typesIn(run) { var t = {}; run.words.forEach(function (w) { t[w.type] = 1; }); return Object.keys(t); }
  function lvDone(run, key) {
    var L = Act.LEVELS[key], lv = S.run(run.id).levels[key];
    if (!avail(run, key).ok) return true;
    if (key === 'rev' && !idsFor(run, 'rev').length) return true;
    if (!lv) return false;
    if (!L.scope) return !!lv.passed;
    if (lv.scopes.both) return true;
    return typesIn(run).every(function (t) { return lv.scopes[t]; });
  }
  function backTo(run) { return run.kind === 'review' ? '#/' : '#/run/' + encodeURIComponent(run.id); }
  function levelList(run) { return Act.LEVEL_ORDER[run.kind === 'test' ? 'test' : run.kind === 'core' ? 'core' : 'reading']; }
  function isUnlocked(run, key) {
    if (App.user.teacher && App.opts.unlockAll) return true;
    if (run.kind === 'test') return true;   // thẻ Ôn cả Test không khoá theo thứ tự
    if (!CFG().sequentialLock) return true;
    var order = levelList(run), i = order.indexOf(key);
    for (var j = 0; j < i; j++) { if (Act.LEVELS[order[j]].optional) continue; if (avail(run, order[j]).ok && !lvDone(run, order[j])) return false; }
    return true;
  }
  function runProgress(run) {
    var order = levelList(run).filter(function (k) { return avail(run, k).ok && !(k === 'rev' && !idsFor(run, 'rev').length) && (run.kind === 'test' || !Act.LEVELS[k].optional); });
    var done = order.filter(function (k) { return lvDone(run, k); }).length;
    return { done: done, total: order.length };
  }
  function levelLabel(run, key) { return ((run.kind === 'core' || run.kind === 'test' || (run.kind === 'reading' && !run.hasApply)) && Act.CORE_LABELS[key]) || Act.LEVELS[key].label; }

  /* ---------------- ghi Sheet ---------------- */
  function logLevel(event, run, key, scope, d) {
    V.Logger.send({
      sheet: 'Từ vựng', event: event, attemptId: d.attemptId,
      'Thời gian bắt đầu': U.fmtVN(d.t0), 'Thời gian kết thúc': event === 'completed' ? U.fmtVN(d.t1) : '-',
      'Tên học sinh': displayName(), 'Mã lớp': App.user.classCode, 'Tên bài': run.title,
      'Loại bộ từ': run.kind === 'reading' ? 'Bài Reading' : run.kind === 'core' ? 'Kho core' : run.kind === 'test' ? 'Ôn cả Test' : 'Ôn cách quãng',
      'Cấp': levelLabel(run, key), 'Phạm vi': scope === 'core' ? 'Core' : scope === 'topic' ? 'Topic' : 'Core + Topic',
      'Số từ': d.total, 'Số từ đúng ngay lần đầu': event === 'completed' ? d.firstOk : '-',
      'Độ chính xác lần đầu (%)': event === 'completed' ? pct(d.firstOk, d.total) : '-', 'Số vòng': d.rounds || '-',
      'Kết quả': event === 'completed' ? (d.passed ? 'Đạt' : 'Chưa đạt (tạm dừng)') : 'Đang làm',
      'Từ sai': event === 'completed' ? (d.wrongWords.join(', ') || '-') : '-',
      'Số lần chuyển tab': d.tabs, 'Thời gian làm (giây)': event === 'completed' ? Math.round((d.t1 - d.t0) / 1000) : '-',
      'Chương trình': progLabel(run)
    });
  }
  function logWords(run, key, rows, t) {
    V.Logger.send({
      sheet: 'Từ vựng - chi tiết', rows: rows.map(function (r) {
        return { 'Thời gian': U.fmtVN(t), 'Tên học sinh': displayName(), 'Mã lớp': App.user.classCode, 'Tên bài': run.title, 'Cấp': levelLabel(run, key),
          'Mã từ': r.w.id, 'Từ': r.w.word, 'Loại': r.w.type === 'core' ? 'core' : 'topic', 'Số lần sai': r.wrong, 'Đúng ngay lần đầu': r.first ? 'Đúng' : 'Sai', 'Chương trình': progLabel(run) };
      })
    });
  }

  /* ============================================================
     CHẠY MỘT CẤP: vòng làm → làm lại chỉ các từ sai → kết quả
     ============================================================ */
  async function playLevel(run, key, scope, opt) {
    opt = opt || {};
    stopCurrent();
    var L = Act.LEVELS[key], ids = opt.ids || idsFor(run, key, scope);
    if (!ids.length) { go(backTo(run)); return; }
    if (run.kind !== 'review' && !opt.isRetry && !isUnlocked(run, key)) { go(backTo(run)); return; }   // chưa xong cấp trước thì không vào được
    var words = ids.map(function (id) { return D.byId[id]; });
    var stage = el('div', { class: 'stage' });
    var ctx = { stage: stage, run: run, pool: D.words, levelKey: key, scope: scope, aborted: false, round: 1, words: words, words0: words };
    App.current = ctx;
    var exitBtn = el('button', { class: 'btn ghost small', type: 'button', text: '✕ Thoát', onclick: function () {
      if (confirm('Thoát khỏi cấp này? Kết quả lượt đang làm sẽ không được lưu.')) { stopCurrent(); go(backTo(run)); }
    } });
    mount(el('div', { class: 'level-wrap' }, [el('div', { class: 'lvl-head' }, [el('b', { text: levelLabel(run, key) + (opt.isRetry ? ' · làm lại từ sai' : '') }), exitBtn]), stage]));
    var d = { attemptId: U.uid(), t0: Date.now(), tabs0: V.tabSwitches, total: words.length, rounds: 0 };
    d.tabs = 0;
    logLevel('started', run, key, scope, d);
    var passRate = CFG().passRate[key] || 0.8, first = {}, wrongCnt = {}, mastered = {}, remaining = words.slice(), round = 0, valve = false;
    while (true) {
      round++; ctx.round = round; ctx.words = remaining;
      var per = await L.fn(ctx);
      if (ctx.aborted) return;
      remaining.forEach(function (w) {
        var st = per[w.id] || { wrong: 0, ok: true };
        if (round === 1) first[w.id] = st.wrong === 0 && st.ok;
        wrongCnt[w.id] = (wrongCnt[w.id] || 0) + st.wrong;
        if (st.ok) mastered[w.id] = true;
        if (key === 'rev') {
          var p = S.peek(w.id), due = p && p.rev && p.rev.next != null && p.rev.next <= Date.now();
          if (round === 1) { if (due) S.reviewResult(w.id, st.wrong === 0 && st.ok); else if (st.wrong > 0 || !st.ok) S.reviewResult(w.id, false); }
        }
        S.recordRound(w.id, key, { wrong: st.wrong, ok: st.ok, first: round === 1 && !opt.isRetry });
      });
      S.save();
      var nM = Object.keys(mastered).length;
      if (nM / words.length >= passRate - 1e-9) break;
      remaining = words.filter(function (w) { return !mastered[w.id]; });
      var accNow = pct(nM, words.length);
      var canValve = round >= CFG().valveAttempts;
      valve = await new Promise(function (resolve) {
        U.$('.stage', appEl).innerHTML = '';
        var btns = [el('button', { class: 'btn primary', type: 'button', text: 'Làm lại ' + remaining.length + ' từ sai →', onclick: function () { resolve(false); } })];
        if (canValve) btns.push(el('button', { class: 'btn ghost', type: 'button', text: 'Tạm dừng, thoát ra (cấp này chưa xong)', onclick: function () { resolve(true); } }));
        stage.appendChild(el('div', { class: 'panel msg' }, [
          el('h3', { text: 'Chưa đạt mức ' + Math.round(passRate * 100) + '%' }),
          el('p', { html: 'Hiện đúng <b>' + nM + '/' + words.length + '</b> từ (' + accNow + '%). Chỉ cần làm lại các từ sai, không phải làm lại cả bộ:' }),
          el('p', { class: 'words', text: remaining.map(function (w) { return w.word; }).join(' · ') }),
          el('div', { class: 'row' }, btns)]));
      });
      if (ctx.aborted) return;
      if (valve) break;
    }
    var t1 = Date.now(), nMastered = Object.keys(mastered).length, firstOk = words.filter(function (w) { return first[w.id]; }).length;
    var passed = !valve && (nMastered / words.length >= passRate - 1e-9);
    var wrongWords = words.filter(function (w) { return !first[w.id]; });
    if (!opt.isRetry) {
      var lv = S.lvl(run.id, key);
      lv.attempts++; lv.bestAcc = Math.max(lv.bestAcc || 0, pct(firstOk, words.length)); lv.doneAt = t1;
      if (passed) { lv.passed = true; if (L.scope) { lv.scopes[scope] = true; } } else if (valve) lv.valve = true;
      S.save();
    }
    d.t1 = t1; d.firstOk = firstOk; d.passed = passed; d.rounds = round; d.wrongWords = wrongWords.map(function (w) { return w.word; });
    d.tabs = V.tabSwitches - d.tabs0;
    logLevel('completed', run, key, scope, d);
    logWords(run, key, words.map(function (w) { return { w: w, wrong: wrongCnt[w.id] || 0, first: !!first[w.id] }; }), t1);
    App.current = null; V.Audio.stop();
    showResult(run, key, scope, { words: words, first: first, firstOk: firstOk, passed: passed, wrongWords: wrongWords, seconds: Math.round((t1 - d.t0) / 1000), valve: valve, isRetry: opt.isRetry });
  }
  function showResult(run, key, scope, r) {
    var order = levelList(run), i = order.indexOf(key), nextKey = null, j;
    if (run.kind !== 'review') for (j = i + 1; j < order.length; j++) if (!(Act.LEVELS[order[j]].optional && run.kind !== 'test') && avail(run, order[j]).ok && !(order[j] === 'rev' && !idsFor(run, 'rev').length)) { nextKey = order[j]; break; }
    var acc = pct(r.firstOk, r.words.length);
    var emoji = r.valve ? '🌱' : acc >= 90 ? '🌟' : acc >= 80 ? '🎉' : '👍';
    var box = el('div', { class: 'panel result' }, [
      el('div', { class: 'big-emoji', text: emoji }),
      el('h2', { text: r.valve ? 'Tạm dừng — cấp này chưa xong, cần làm lại để mở cấp sau' : 'Hoàn thành!' }),
      el('div', { class: 'stats' }, [
        el('div', { class: 'stat' }, [el('b', { text: r.firstOk + '/' + r.words.length }), el('span', { text: 'từ đúng ngay lần đầu (' + acc + '%)' })]),
        el('div', { class: 'stat' }, [el('b', { text: Math.floor(r.seconds / 60) + ' phút ' + (r.seconds % 60) + ' giây' }), el('span', { text: 'thời gian làm' })])])]);
    if (r.wrongWords.length) {
      var tb = el('table', { class: 'tbl' }, [el('tr', {}, [el('th', { text: 'Từ cần chú ý' }), el('th', { text: 'Nghĩa' })])]);
      r.wrongWords.forEach(function (w) { tb.appendChild(el('tr', {}, [el('td', {}, [el('b', { text: w.word }), ' ', chip(w.type)]), el('td', { text: w.vi })])); });
      box.appendChild(tb);
      box.appendChild(el('p', { class: 'dim', text: 'Những từ này sẽ được xếp lịch ôn lại sau 1–3 ngày (mục "Ôn cách quãng" ở trang chủ).' }));
    } else box.appendChild(el('p', { class: 'good-line', text: 'Không sai từ nào ở lần đầu. Tuyệt vời!' }));
    var btns = el('div', { class: 'row' });
    if (r.wrongWords.length && r.passed && key !== 'rev') btns.appendChild(el('button', { class: 'btn warn', type: 'button', text: 'Làm lại ' + r.wrongWords.length + ' từ sai', onclick: function () { playLevel(run, key, scope, { ids: r.wrongWords.map(function (w) { return w.id; }), isRetry: true }); } }));
    if (nextKey && isUnlocked(run, nextKey) && !(Act.LEVELS[nextKey].scope)) btns.appendChild(el('button', { class: 'btn primary', type: 'button', text: 'Cấp tiếp theo →', onclick: function () { playLevel(run, nextKey, 'both'); } }));
    btns.appendChild(el('button', { class: 'btn ghost', type: 'button', text: run.kind === 'review' ? 'Về trang chủ' : 'Về danh sách các cấp', onclick: function () { go(backTo(run)); } }));
    box.appendChild(btns);
    mount(box);
  }

  /* ============================================================
     CÁC MÀN HÌNH
     ============================================================ */
  function viewLogin(msg) {
    theme('core'); stopCurrent();
    whoEl.textContent = ''; homeBtn.hidden = true;
    var nm = el('input', { type: 'text', id: 'login-name', placeholder: 'Họ và tên', autocomplete: 'name', value: U.lsGet('vocab.lastName') || '' });
    var cd = el('input', { type: 'text', id: 'login-code', placeholder: 'Mã lớp', autocomplete: 'off', autocapitalize: 'characters' });
    var err = el('div', { class: 'err', role: 'alert', text: msg || '' });
    function submit(e) { e.preventDefault(); login(nm.value, cd.value, err, U.$('#login-btn')); }
    mount(el('form', { class: 'panel login', onsubmit: submit }, [
      el('div', { class: 'login-ico', text: '🔤' }), el('h1', { text: CFG().appName }),
      el('p', { class: 'dim', text: 'Học từ vựng khoa học theo từng bước: thẻ từ → nhận biết → thông hiểu → vận dụng → ôn lại.' }),
      el('label', {}, ['Họ và tên', nm]), el('label', {}, ['Mã lớp', cd]), err,
      el('button', { class: 'btn primary big', type: 'submit', id: 'login-btn', text: 'Vào học' })]));
    (U.lsGet('vocab.lastName') ? cd : nm).focus();
  }
  // Hỏi Apps Script (trang "Giáo viên" + "Lớp"). state: 'ok' | 'bad' (sai mã) | 'off' (chưa cài trang / chưa triển khai bản mới) | 'net' (mất mạng)
  function lookupLogin(name, code) {
    var u = CFG().webhookUrl;
    if (!u || CFG().loginFromSheet === false) return Promise.resolve({ state: 'off' });
    var url = u + (u.indexOf('?') >= 0 ? '&' : '?') + 'action=login&name=' + encodeURIComponent(name) + '&code=' + encodeURIComponent(code) + '&t=' + Date.now();
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null, to = ctl && setTimeout(function () { ctl.abort(); }, 9000);
    return fetch(url, ctl ? { signal: ctl.signal } : {}).then(function (r) { return r.json(); }).then(function (j) {
      clearTimeout(to);
      if (j && j.ok && (j.role === 'teacher' || j.role === 'student')) return { state: 'ok', j: j };
      if (j && j.reason === 'no_match') return { state: 'bad' };
      return { state: 'off' };
    }).catch(function () { clearTimeout(to); return { state: 'net' }; });
  }
  function legacyLogin(nm, cd) {          // dự phòng khi trang "Giáo viên"/"Lớp" chưa có: dùng mã trong vocab-config.js
    var t = CFG().teacher;
    if (t && nm.toLowerCase() === t.name.toLowerCase() && cd.toLowerCase() === t.code.toLowerCase()) return { name: t.name, classCode: 'GV', teacher: true, programs: D.PROGRAMS.slice() };
    if (CFG().studentCode && cd.toLowerCase() === CFG().studentCode.toLowerCase()) return { name: nm, classCode: CFG().studentCode.toUpperCase(), teacher: false, program: CFG().studentProgram || 'IELTS' };
    return null;
  }
  async function login(name, code, errEl, btn) {
    var nm = String(name || '').trim().replace(/\s+/g, ' '), cd = String(code || '').trim();
    if (!nm || !cd) { errEl.textContent = 'Nhập đủ họ tên và mã lớp nhé.'; return; }
    errEl.textContent = ''; if (btn) { btn.disabled = true; btn.textContent = 'Đang kiểm tra…'; }
    var r = await lookupLogin(nm, cd), user = null;
    if (btn) { btn.disabled = false; btn.textContent = 'Vào học'; }
    if (r.state === 'ok') {
      var j = r.j;
      user = j.role === 'teacher'
        ? { name: j.name || nm, classCode: 'GV', teacher: true, programs: j.programs && j.programs.length ? j.programs : D.PROGRAMS.slice(), classes: j.classes || [], auth: { teacher: nm, password: cd } }
        : { name: nm, classCode: String(j.classCode || cd).toUpperCase(), teacher: false, program: j.program || 'IELTS' };
    } else if (r.state === 'bad') { errEl.textContent = 'Mã lớp chưa đúng. Hỏi giáo viên nhé.'; return; }
    else {
      user = legacyLogin(nm, cd);
      if (!user) { errEl.textContent = r.state === 'net' ? 'Chưa kiểm tra được mã lớp (mạng yếu?). Thử lại sau vài giây nhé.' : 'Mã lớp chưa đúng. Hỏi giáo viên nhé.'; return; }
    }
    U.lsSet('vocab.lastName', user.teacher ? '' : nm);
    try { sessionStorage.setItem('vocab.session', JSON.stringify(user)); } catch (e) { /* bỏ qua */ }
    start(user);
  }
  /* Đổi mã bộ từ (testN-partM → hw-testN-reading-partM; thẻ "Ôn cả Test" theo unit mới): chuyển tiến độ cũ sang mã mới, không mất kết quả. */
  function migrateRunIds() {
    var runs = S.d && S.d.runs; if (!runs) return;
    var testKeys = {}; D.readings.forEach(function (rd) { if (rd.unit) testKeys[testKey(rd)] = 1; });
    var changed = false;
    Object.keys(runs).forEach(function (k) {
      var nk = k, m = /^test:test-(\d+)(?:~.*)?$/.exec(k);
      if (m) { var cand = 'test:hw-test-' + m[1]; if (testKeys[cand]) nk = cand; }
      else nk = D.canonId(k);
      if (nk !== k && !runs[nk]) { runs[nk] = runs[k]; delete runs[k]; changed = true; }
    });
    if (changed) S.save();
  }
  function start(user) {
    App.user = user; S.init(user); migrateRunIds();
    App.opts.unlockAll = !!user.teacher;
    var assignP = (!user.teacher && V.Assign && CFG().webhookUrl && user.classCode) ? V.Assign.loadForStudent(user.classCode).catch(function () { return false; }) : Promise.resolve(false);
    if (user.teacher || /[?&]debug=1/.test(location.search)) V.debug = V.debug || {};
    document.body.classList.toggle('is-student', !user.teacher);
    whoEl.textContent = (user.teacher ? '👩‍🏫 ' : '🙂 ') + user.name + (user.teacher ? ' (giáo viên)' : '');
    homeBtn.hidden = false;
    V.Logger.flush();
    Promise.all([S.pull(), assignP]).then(function () { route(); });
  }
  function logout() { stopCurrent(); try { sessionStorage.removeItem('vocab.session'); } catch (e) { /* bỏ qua */ } App.user = null; location.hash = ''; viewLogin(); }

  function viewHome() {
    theme('core'); stopCurrent();
    var q = location.search, wrap = el('div', { class: 'home' });
    wrap.appendChild(el('div', { class: 'hello' }, [el('h1', { text: 'Chào ' + App.user.name + '!' }), el('p', { class: 'dim', text: 'Chọn một bộ từ để học. Mỗi bộ gồm 2 buổi: buổi 1 làm quen từ, buổi 2 vận dụng và ôn lại.' })]));
    if (App.flash) { wrap.appendChild(el('div', { class: 'panel msg warn', role: 'alert', text: App.flash })); App.flash = ''; }
    if (App.user.teacher && (App.user.programs || D.PROGRAMS).length > 1) {
      var all = App.user.programs || D.PROGRAMS;
      wrap.appendChild(el('div', { class: 'seg prog-pick' }, [['', 'Tất cả chương trình']].concat(all.map(function (p) { return [p, p]; })).map(function (o) {
        return el('button', { class: 'seg-b' + ((App.progPick || '') === o[0] ? ' on' : ''), type: 'button', text: o[1], onclick: function () { App.progPick = o[0]; viewHome(); } });
      })));
    }
    // ôn cách quãng
    var act = S.activeRevIds().length, due = S.dueIds().length;
    if (act) {
      var nd = S.nextDue(), dc = S.dueIds().filter(function (id) { return D.byId[id] && D.byId[id].type === 'core'; }).length;
      wrap.appendChild(el('div', { class: 'card review-card ' + (due ? 'due' : '') }, [
        el('div', { class: 'card-body' }, [el('h3', { text: '🔁 Ôn cách quãng' }),
          el('p', { text: due ? due + ' từ đến hạn ôn lại (core ' + dc + ' · topic ' + (due - dc) + ') · mỗi buổi ~5 phút' : 'Hôm nay chưa có từ nào đến hạn. ' + (nd ? 'Từ tiếp theo đến hạn: ' + U.fmtDay(nd) + '.' : '') })]),
        el('div', { class: 'card-act' }, [due ? el('button', { class: 'btn primary', type: 'button', text: 'Ôn ngay', onclick: function () { go('#/review'); } })
          : el('button', { class: 'btn ghost', type: 'button', text: 'Ôn sớm', onclick: function () { go('#/review?early=1'); } })])]));
    }
    var grid = el('div', { class: 'cards' }), sets = D.readings.filter(inScope).filter(partOpenForUser), lastUnit = null;
    if (!sets.length) wrap.appendChild(el('div', { class: 'panel msg' }, [el('p', { text: D.readings.some(inScope)
      ? 'Lớp của em chưa được cô giao bộ từ nào. Khi cô giao, các bộ từ sẽ hiện ở đây nhé.'
      : 'Chưa có bộ từ nào cho chương trình ' + userPrograms().join(' / ') + '. Giáo viên nhập bài ở trang "Bài đọc" trong Google Sheet nhé.' })]));
    function testCard(rd0) {
      var tr = testRun(testKey(rd0)); if (!tr || !tr.words.length || tr.parts.length < 2) return;
      var tp = runProgress(tr), tnc = tr.words.filter(function (w) { return w.type === 'core'; }).length;
      grid.appendChild(el('div', { class: 'card set-card test-card' }, [
        el('div', { class: 'card-body' }, [el('h3', { text: '🧩 ' + tr.title }), el('div', { class: 'dim', text: 'Từ của cả ' + tr.parts.length + ' Part · ôn và luyện, không khoá thứ tự' }),
          el('div', { class: 'chips' }, [chip('core', tnc), chip('topic', tr.words.length - tnc)]),
          el('div', { class: 'prog' }, [el('i', { style: 'width:' + pct(tp.done, tp.total) + '%' })]),
          el('div', { class: 'dim', text: 'Đã xong ' + tp.done + '/' + tp.total + ' dạng' })]),
        el('div', { class: 'card-act' }, [el('button', { class: 'btn primary', type: 'button', text: tp.done ? 'Ôn tiếp' : 'Bắt đầu ôn', onclick: function () { go('#/run/' + encodeURIComponent(tr.id)); } })])]));
    }
    var lastRd = null;
    sets.forEach(function (rd) {
      if (rd.unit && rd.unit !== lastUnit) { if (lastRd && lastUnit) testCard(lastRd); grid.appendChild(el('h2', { class: 'grp unit-h', text: rd.unit })); lastUnit = rd.unit; }
      lastRd = rd;
      var run = readingRun(rd), p = runProgress(run), nc = run.words.filter(function (w) { return w.type === 'core'; }).length;
      grid.appendChild(el('div', { class: 'card set-card', data: { theme: rd.theme || 'spring' } }, [
        el('div', { class: 'card-body' }, [el('h3', { text: rd.title }), el('div', { class: 'dim', text: rd.topic || '' }),
          el('div', { class: 'chips' }, [chip('core', nc), chip('topic', run.words.length - nc)]),
          el('div', { class: 'prog' }, [el('i', { style: 'width:' + pct(p.done, p.total) + '%' })]),
          el('div', { class: 'dim', text: 'Đã xong ' + p.done + '/' + p.total + ' cấp' })]),
        el('div', { class: 'card-act' }, [el('button', { class: 'btn primary', type: 'button', text: p.done ? 'Học tiếp' : 'Bắt đầu', onclick: function () { go('#/run/' + rd.id); } })])]));
    });
    if (lastRd && lastUnit) testCard(lastRd);
    var core = scopedCore(), cs = { new: 0, learning: 0, solid: 0 };
    core.forEach(function (w) { cs[S.wordStatus(w.id)]++; });
    if (core.length || App.user.teacher) grid.appendChild(el('div', { class: 'card set-card core-card' }, [
      el('div', { class: 'card-body' }, [el('h3', { text: '📚 Kho từ core tổng hợp' }), el('div', { class: 'dim', text: 'Mọi từ core của các bài Reading, cập nhật liên tục' }),
        el('div', { class: 'chips' }, [chip('core', core.length), el('span', { class: 'chip', text: 'Chắc ' + cs.solid }), el('span', { class: 'chip', text: 'Đang học ' + cs.learning }), el('span', { class: 'chip', text: 'Mới ' + cs.new })])]),
      el('div', { class: 'card-act' }, [el('button', { class: 'btn primary', type: 'button', text: 'Mở kho', onclick: function () { go('#/core'); } })])]));
    wrap.appendChild(grid);
    var foot = el('div', { class: 'foot-row' }, [el('button', { class: 'btn ghost small', type: 'button', text: 'Đăng xuất', onclick: logout })]);
    if (App.user.teacher) foot.insertBefore(el('button', { class: 'btn small', type: 'button', text: '🛠 Công cụ giáo viên', onclick: function () { go('#/teacher'); } }), foot.firstChild);
    wrap.appendChild(foot);
    mount(wrap);
  }

  function viewRun(rid) {
    stopCurrent();
    var run = getRun(rid);
    if (!run) { go('#/'); return; }
    theme(run.theme);
    var nc = run.words.filter(function (w) { return w.type === 'core'; }).length, nt = run.words.length - nc;
    var wrap = el('div', { class: 'run' });
    wrap.appendChild(el('div', { class: 'run-head' }, [
      el('h1', { text: run.title }), el('div', { class: 'dim', text: run.sub }),
      el('div', { class: 'chips' }, [chip('core', nc), chip('topic', nt)])]));
    // danh sách từ
    var tb = el('table', { class: 'tbl wl' }, [el('tr', {}, [el('th', { text: 'Từ' }), el('th', { text: 'Loại từ' }), el('th', { text: 'Nghĩa' }), el('th', { text: '' })])]);
    run.words.forEach(function (w) {
      tb.appendChild(el('tr', {}, [el('td', {}, [el('b', { text: w.word }), el('div', { class: 'dim', text: w.ipa || '' })]), el('td', { text: w.pos || '' }), el('td', { text: w.vi }), el('td', {}, [chip(w.type)])]));
    });
    wrap.appendChild(el('details', { class: 'panel wl-box' }, [el('summary', { text: 'Xem danh sách ' + run.words.length + ' từ của bộ này' }), tb]));
    var order = levelList(run), cur = 0;
    [1, 2].forEach(function (g) {
      var keys = order.filter(function (k) { return Act.LEVELS[k].group === g && !(Act.LEVELS[k].needs === 'apply' && !avail(run, k).ok); });
      wrap.appendChild(el('h2', { class: 'grp', text: g === 1 ? 'Buổi 1 · Làm quen từ' : 'Buổi 2 · Ôn lại và vận dụng' }));
      if (g === 2) wrap.appendChild(el('p', { class: 'dim grp-note', text: 'Nên học buổi 2 sau buổi 1 vài giờ hoặc vào hôm sau để nhớ lâu hơn.' }));
      keys.forEach(function (k) { wrap.appendChild(levelRow(run, k)); });
    });
    if (CFG().readingUrl && run.kind === 'reading') wrap.appendChild(el('p', {}, [el('a', { class: 'btn ghost small', href: CFG().readingUrl.replace('{id}', run.id), text: 'Về bài đọc →' })]));
    mount(wrap);
  }
  function levelRow(run, key) {
    var L = Act.LEVELS[key], av = avail(run, key), done = lvDone(run, key), lv = S.run(run.id).levels[key];
    var emptyRev = key === 'rev' && !idsFor(run, 'rev').length;
    var unlocked = isUnlocked(run, key), cls = 'lv-row ' + (!av.ok || emptyRev ? 'na' : done ? 'done' : unlocked ? 'open' : 'locked');
    var icon = !av.ok || emptyRev ? '—' : done ? '✅' : unlocked ? '▶' : '🔒';
    var info = [];
    if (!av.ok) info.push(av.reason + ' — bỏ qua');
    else if (emptyRev) info.push('Không có từ nào cần ôn lại — bỏ qua');
    else {
      info.push(L.desc);
      if (L.optional && run.kind !== 'test') info.push('Tuỳ chọn — không bắt buộc để mở cấp sau');
      if (lv && lv.attempts) info.push('Lần đầu tốt nhất: ' + lv.bestAcc + '% · ' + lv.attempts + ' lượt');
      if (lv && lv.valve && !lv.passed) info.push('Đã tạm dừng — cần đạt mức đạt mới mở cấp sau');
      if (!unlocked) info.push('Hoàn thành cấp trước để mở');
    }
    var row = el('div', { class: cls }, [el('div', { class: 'lv-ico', text: icon }), el('div', { class: 'lv-main' }, [el('b', { text: levelLabel(run, key) }), el('div', { class: 'dim', text: info.join(' · ') })])]);
    if (av.ok && !emptyRev) {
      var act = el('div', { class: 'lv-act' });
      var scope = App.scope[run.id + key] || 'both';
      if (L.scope) {
        var nc = scopeWords(run, 'core').length, nt = scopeWords(run, 'topic').length, opts = [];
        if (nc) opts.push(['core', 'Core (' + nc + ')']); if (nt) opts.push(['topic', 'Topic (' + nt + ')']); if (nc && nt) opts.push(['both', 'Cả hai (' + (nc + nt) + ')']);
        if (opts.length === 1) scope = opts[0][0];
        else if (!opts.some(function (o) { return o[0] === scope; })) scope = 'both';
        var seg = el('div', { class: 'seg' }, opts.map(function (o) {
          return el('button', { class: 'seg-b' + (o[0] === scope ? ' on' : ''), type: 'button', text: o[1], onclick: function () { App.scope[run.id + key] = o[0]; viewRun(run.id); } });
        }));
        act.appendChild(seg);
      } else if (L.coreOnly) act.appendChild(el('span', { class: 'dim', text: 'Chỉ từ core' }));
      var b = el('button', { class: 'btn ' + (done ? 'ghost' : 'primary'), type: 'button', disabled: !unlocked, text: done ? 'Làm lại' : 'Bắt đầu', onclick: function () {
        var sc = L.scope ? scope : 'both';
        if (done) {
          if (!confirm('Làm lại sẽ XOÁ kết quả hiện tại của cấp này' + (L.scope ? ' (phần ' + (scope === 'core' ? 'Core' : scope === 'topic' ? 'Topic' : 'Core + Topic') + ')' : '') + ' và các cấp sau sẽ bị khoá cho đến khi bạn làm xong lại. Làm lại nhé?')) return;
          S.resetLevel(run.id, key, sc, typesIn(run));
        }
        playLevel(run, key, sc);
      } });
      act.appendChild(b); row.appendChild(act);
    }
    return row;
  }

  /* ---------- Ôn cách quãng (toàn cục) ---------- */
  function viewReview(early) {
    stopCurrent(); theme('core');
    var pool = early ? S.activeRevIds() : S.dueIds();
    pool = pool.filter(function (id) { return D.byId[id]; });
    var nC = pool.filter(function (id) { return D.byId[id].type === 'core'; }).length, nT = pool.length - nC;
    if (!pool.length) {
      mount(el('div', { class: 'panel msg' }, [el('h3', { text: 'Chưa có từ nào cần ôn 🎉' }), el('p', { text: 'Khi học xong thông hiểu hoặc làm sai từ nào, hệ thống sẽ hẹn ngày ôn lại.' }),
        el('button', { class: 'btn primary', type: 'button', text: 'Về trang chủ', onclick: function () { go('#/'); } })]));
      return;
    }
    // nếu loại đang chọn không còn từ nào thì quay về "cả hai"
    if (App.reviewScope === 'core' && !nC) App.reviewScope = 'both';
    if (App.reviewScope === 'topic' && !nT) App.reviewScope = 'both';
    var scope = App.reviewScope, run = reviewRun(scope, early);
    var seg = el('div', { class: 'seg' }, [['both', 'Cả hai (' + pool.length + ')'], ['core', 'Core (' + nC + ')'], ['topic', 'Topic (' + nT + ')']].map(function (o) {
      return el('button', { class: 'seg-b' + (scope === o[0] ? ' on' : ''), type: 'button', disabled: (o[0] === 'core' && !nC) || (o[0] === 'topic' && !nT) || null, text: o[1],
        onclick: function () { App.reviewScope = o[0]; viewReview(early); } });
    }));
    var how = el('ul', { class: 'how' }, [
      el('li', { text: 'Lần ôn đầu: xem thẻ rồi trắc nghiệm hai chiều.' }),
      el('li', { text: 'Lần ôn sau: core nhìn nghĩa gõ lại từ, rồi điền từ vào câu; topic ghép từ với nghĩa.' }),
      el('li', { text: 'Làm sai thì từ đó quay lại và lần sau ôn từ đầu.' })]);
    mount(el('div', { class: 'panel msg' }, [el('h3', { text: '🔁 Ôn lại ' + run.words.length + ' từ' + (early ? ' (ôn sớm)' : '') }),
      el('p', { class: 'dim', text: 'Chọn loại từ muốn ôn. Mỗi buổi tối đa ' + CFG().review.maxWords + ' từ (~5 phút); từ quá hạn lâu nhất được ôn trước' + (scope === 'both' ? ', core chiếm phần lớn.' : '.') }),
      seg, how,
      el('p', { class: 'words', text: run.words.map(function (w) { return (w.type === 'core' ? '● ' : '◆ ') + w.word; }).join('   ') }),
      el('div', { class: 'row' }, [el('button', { class: 'btn primary', type: 'button', text: 'Bắt đầu ôn', onclick: function () { playLevel(run, 'rev', scope); } }),
        el('button', { class: 'btn ghost', type: 'button', text: 'Để sau', onclick: function () { go('#/'); } })])]));
  }

  /* ---------- Kho từ core tổng hợp ---------- */
  function pickCore(n, filter) {
    var pool = scopedCore().filter(function (w) { return !filter || !filter.length || w.readings.some(function (r) { return filter.indexOf(r) >= 0; }); });
    var now = Date.now(), seen = {}, out = [];
    function take(arr, max) { arr.forEach(function (w) { if (out.length < n && max-- > 0 && !seen[w.id]) { seen[w.id] = 1; out.push(w); } }); }
    var due = pool.filter(function (w) { var p = S.peek(w.id); return p && p.rev && p.rev.active && p.rev.next <= now; })
      .sort(function (a, b) { return S.peek(a.id).rev.next - S.peek(b.id).rev.next; });
    take(due, Math.ceil(n * 0.4));
    take(pool.filter(function (w) { return S.wordStatus(w.id) === 'new'; }), n);
    take(pool.filter(function (w) { return S.wordStatus(w.id) === 'learning'; }).sort(function (a, b) { return S.peek(b.id).wrongTotal - S.peek(a.id).wrongTotal; }), n);
    take(pool.filter(function (w) { return S.wordStatus(w.id) === 'solid'; }).sort(function (a, b) { return S.peek(a.id).lastSeen - S.peek(b.id).lastSeen; }), n);
    return out;
  }
  function viewCore() {
    stopCurrent(); theme('core');
    var core = scopedCore(), wrap = el('div', { class: 'core' });
    wrap.appendChild(el('div', { class: 'run-head' }, [
      el('h1', { text: '📚 Kho từ core tổng hợp' }),
      el('div', { class: 'dim', text: 'Gom mọi từ core của các bài Reading. Danh sách theo bài chỉ là bộ lọc của kho này (không nhân đôi dữ liệu). Dùng câu đơn thay cho đoạn văn dài.' })]));
    var act = S.d.core.active;
    if (act) {
      var run = coreRun(act), p = runProgress(run);
      wrap.appendChild(el('div', { class: 'card review-card' }, [
        el('div', { class: 'card-body' }, [el('h3', { text: 'Buổi đang học: ' + run.title }), el('div', { class: 'dim', text: run.words.length + ' từ · xong ' + p.done + '/' + p.total + ' cấp' }),
          el('p', { class: 'words', text: run.words.map(function (w) { return w.word; }).join(' · ') })]),
        el('div', { class: 'card-act' }, [el('button', { class: 'btn primary', type: 'button', text: 'Tiếp tục', onclick: function () { go('#/run/' + run.id); } }),
          p.done >= p.total ? el('button', { class: 'btn ghost', type: 'button', text: 'Kết thúc buổi này', onclick: function () { S.d.core.history.push({ created: act.created, no: act.no, ids: act.wordIds }); S.d.core.active = null; S.save(); viewCore(); } }) : null])]));
    }
    // chọn buổi mới
    var checks = {}, n = CFG().core.sessionSize;
    var filterBox = el('div', { class: 'filters' }, D.readings.filter(inScope).map(function (rd) {
      var cb = el('input', { type: 'checkbox', checked: true }); checks[rd.id] = cb;
      return el('label', { class: 'fchk' }, [cb, ' ' + rd.title]);
    }));
    wrap.appendChild(el('div', { class: 'panel' }, [el('h3', { text: act ? 'Hoặc bắt đầu buổi mới' : 'Bắt đầu một buổi mới' }),
      el('p', { class: 'dim', text: 'Mỗi buổi ' + n + ' từ, ưu tiên: từ đến hạn ôn → từ chưa học → từ hay sai → từ lâu chưa gặp. Lọc theo bài:' }), filterBox,
      el('button', { class: 'btn primary', type: 'button', text: 'Chọn ' + n + ' từ và bắt đầu', onclick: function () {
        if (act && !confirm('Buổi đang học sẽ được đóng lại. Bắt đầu buổi mới?')) return;
        var f = Object.keys(checks).filter(function (k) { return checks[k].checked; });
        var ws = pickCore(n, f);
        if (!ws.length) { alert('Không còn từ core nào để chọn.'); return; }
        if (act) S.d.core.history.push({ created: act.created, no: act.no, ids: act.wordIds });
        S.d.core.active = { created: Date.now(), no: S.d.core.history.length + 1, wordIds: ws.map(function (w) { return w.id; }) };
        S.save(); go('#/run/core:' + S.d.core.active.created);
      } })]));
    // sổ từ
    var rows = core.slice().sort(function (a, b) {
      var o = { learning: 0, new: 1, solid: 2 }, sa = o[S.wordStatus(a.id)], sb = o[S.wordStatus(b.id)];
      if (sa !== sb) return sa - sb;
      return ((S.peek(b.id) || {}).wrongTotal || 0) - ((S.peek(a.id) || {}).wrongTotal || 0);
    });
    var tb = el('table', { class: 'tbl wl' }, [el('tr', {}, [el('th', { text: 'Từ' }), el('th', { text: 'Nghĩa' }), el('th', { text: 'Số bài' }), el('th', { text: 'Lần sai' }), el('th', { text: 'Trạng thái' })])]);
    var lab = { new: 'Mới', learning: 'Đang học', solid: 'Chắc' };
    rows.forEach(function (w) {
      var st = S.wordStatus(w.id), p = S.peek(w.id);
      tb.appendChild(el('tr', {}, [el('td', {}, [el('b', { text: w.word }), el('div', { class: 'dim', text: w.pos || '' })]), el('td', { text: w.vi }), el('td', { text: String(w.readings.length) }),
        el('td', { text: String(p ? p.wrongTotal : 0) }), el('td', {}, [el('span', { class: 'st st-' + st, text: lab[st] })])]));
    });
    wrap.appendChild(el('details', { class: 'panel wl-box', open: true }, [el('summary', { text: 'Sổ từ core (' + core.length + ' từ) — theo dõi qua nhiều bài' }), tb]));
    mount(wrap);
  }

  /* ---------- Công cụ giáo viên ---------- */
  function wordsToCSV(words) {
    var cols = ['word', 'ipa', 'pos', 'type', 'en', 'vi', 'ex_reading', 'ex_new', 'synonyms', 'distractors', 'family', 'readings', 'topic', 'audio', 'variants', 'ex_new2', 'ex_new3', 'chunk', 'chunk2'];
    function q(s) { s = String(s == null ? '' : s); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
    var lines = [cols.join(',')];
    words.forEach(function (w) {
      var exr = w.exReading && typeof w.exReading === 'object' ? Object.keys(w.exReading).map(function (k) { return k + '::' + w.exReading[k]; }).join(' || ') : (w.exReading || '');
      lines.push([w.word, w.ipa, w.pos, w.type, w.en, w.vi, exr, w.exNew || '', (w.synonyms || []).join(';'), (w.distractors || []).join(';'), (w.family || []).join(';'),
        (w.readings || []).join(';'), w.topic === 'general' ? 'general' : w.topic, w.audio || '', (w.variants || []).join(';'), w.exNew2 || '', w.exNew3 || '', w.chunk || '', w.chunk2 || ''].map(q).join(','));
    });
    return '﻿' + lines.join('\n');
  }
  function download(name, text, mime) {
    var a = el('a', { href: URL.createObjectURL(new Blob([text], { type: mime })), download: name });
    document.body.appendChild(a); a.click(); setTimeout(function () { a.remove(); }, 500);
  }
  function viewTeacher() {
    if (!App.user.teacher) { go('#/'); return; }
    stopCurrent(); theme('core');
    var wrap = el('div', { class: 'teacher' });
    wrap.appendChild(el('div', { class: 'run-head' }, [el('h1', { text: '🛠 Công cụ giáo viên' })]));
    // chế độ thử
    var cb1 = el('input', { type: 'checkbox', checked: App.opts.unlockAll, onchange: function () { App.opts.unlockAll = this.checked; } });
    var cb2 = el('input', { type: 'checkbox', checked: V.state.showAnswers, onchange: function () { V.state.showAnswers = this.checked; } });
    wrap.appendChild(el('div', { class: 'panel' }, [el('h3', { text: 'Chế độ kiểm tra (QA)' }),
      el('label', { class: 'fchk' }, [cb1, ' Mở khoá mọi cấp (bỏ khoá tuần tự)']), el('label', { class: 'fchk' }, [cb2, ' Hiện đáp án đúng (gợi ý màu / chữ mờ)']),
      el('p', { class: 'dim', text: 'Kết quả làm bằng tài khoản giáo viên được ghi vào Sheet với tiền tố [TEST] và không ảnh hưởng tiến độ học sinh.' }),
      el('button', { class: 'btn warn small', type: 'button', text: 'Xoá tiến độ thử của tài khoản giáo viên', onclick: function () { if (confirm('Xoá toàn bộ tiến độ thử?')) { S.reset(); alert('Đã xoá.'); } } })]));
    // chọn từ / giao từ / xuất Word
    wrap.appendChild(V.Assign.panel({ programs: userPrograms(), auth: App.user.auth, classes: (App.user.classes || []).filter(function (c) { return userPrograms().indexOf(c.program) >= 0; }),
      exportFn: V.Export ? function (pk) { V.Export.dialog(pk, App.user.auth); } : null }));
    // kiểm tra dữ liệu
    var W = D.warnings, ne = W.filter(function (x) { return x.level === 'error'; }).length, nw = W.length - ne;
    var list = el('ul', { class: 'warn-list' });
    W.forEach(function (x) { list.appendChild(el('li', { class: x.level }, [el('b', { text: (x.level === 'error' ? '⛔ ' : '⚠️ ') + x.id + ': ' }), x.msg])); });
    wrap.appendChild(el('div', { class: 'panel' }, [el('h3', { text: 'Kiểm tra dữ liệu: ' + D.words.length + ' từ, ' + D.readings.length + ' bài — ' + ne + ' lỗi, ' + nw + ' cảnh báo' }),
      W.length ? list : el('p', { class: 'good-line', text: 'Dữ liệu ổn ✔' })]));
    // công cụ CSV
    var out = el('div', { class: 'csv-out' }), file = el('input', { type: 'file', accept: '.csv,text/csv', id: 'csv-file' });
    file.addEventListener('change', function () {
      var f = file.files[0]; if (!f) return;
      var rd = new FileReader();
      rd.onload = function () {
        var ws = D.csvToWords(String(rd.result)).map(function (w) { return Object.assign({}, w); });
        ws.forEach(function (w) { w.id = (w.id || w.word).toLowerCase().replace(/\s+/g, '-'); w.type = /topic/i.test(w.type || '') ? 'topic' : 'core'; w.posKey = U.posKey(w.pos); });
        var rr = D.readings, vw = D.validate(ws, rr), e = vw.filter(function (x) { return x.level === 'error'; }).length;
        out.innerHTML = '';
        out.appendChild(el('p', { html: 'Đọc được <b>' + ws.length + '</b> từ — ' + e + ' lỗi, ' + (vw.length - e) + ' cảnh báo.' }));
        var ul = el('ul', { class: 'warn-list' }); vw.slice(0, 40).forEach(function (x) { ul.appendChild(el('li', { class: x.level }, [el('b', { text: x.id + ': ' }), x.msg])); }); out.appendChild(ul);
        out.appendChild(el('button', { class: 'btn primary', type: 'button', text: '⬇ Tải words.json', onclick: function () {
          var clean = ws.map(function (w) { var c = Object.assign({}, w); delete c.posKey; delete c._all; return c; });
          download('words.json', JSON.stringify({ words: clean }, null, 1), 'application/json');
        } }));
      };
      rd.readAsText(f, 'utf-8');
    });
    wrap.appendChild(el('div', { class: 'panel' }, [el('h3', { text: 'Bảng từ' }),
      el('p', { text: D.source === 'sheet' ? '✔ Đang đọc bảng từ trực tiếp từ trang "Bảng từ" trong Google Sheet (' + D.words.length + ' từ). Sửa trên Sheet, tải lại trang này là thấy.' : '📄 Đang dùng file words.json (' + D.words.length + ' từ).' }),
      D.sourceNote ? el('p', { class: 'warn', text: '⚠️ ' + D.sourceNote }) : null,
      el('p', { text: D.readingsSource === 'sheet' ? '✔ Bài đọc và đoạn vận dụng đang đọc từ trang "Bài đọc" / "Đoạn vận dụng" trong Google Sheet (' + D.readings.length + ' bài).' : '📄 Bài đọc đang dùng readings.json trên GitHub (chưa có bài nào ở trang "Bài đọc" của Sheet).' }),
      D.readingsNote ? el('p', { class: 'warn', text: '⚠️ ' + D.readingsNote }) : null,
      el('p', { class: 'dim', text: 'Công cụ dự phòng: chọn file CSV UTF-8 để kiểm tra lỗi và tải words.json, hoặc tải bảng từ hiện tại về để sửa trong Excel.' }),
      el('div', { class: 'row' }, [file, el('button', { class: 'btn ghost small', type: 'button', text: '⬇ Tải bảng từ hiện tại (CSV)', onclick: function () { download('bang-tu.csv', wordsToCSV(D.words), 'text/csv'); } })]), out]));
    // webhook
    var whOut = el('div', { class: 'dim', role: 'status' });
    wrap.appendChild(el('div', { class: 'panel' }, [el('h3', { text: 'Ghi Google Sheet' }),
      el('p', { text: V.Logger.enabled() ? '✔ Đã cấu hình webhook. Kết quả ghi vào các trang: "Từ vựng", "Từ vựng - chi tiết" (và "Từ khó" sau khi chạy tổng hợp).' : '⚠️ Chưa dán địa chỉ Apps Script vào vocab-config.js (webhookUrl) — kết quả chưa được ghi lên Sheet.' }),
      el('div', { class: 'row' }, [el('button', { class: 'btn ghost small', type: 'button', text: '🔌 Kiểm tra kết nối Google Sheet', onclick: function () { testWebhook(whOut); } })]),
      whOut,
      el('p', { class: 'dim', text: 'Lưu tiến độ ôn cách quãng: ' + (CFG().syncProgress ? 'đồng bộ qua Google Sheet' : 'chỉ trên trình duyệt của học sinh') + ' · Âm thanh: ' + CFG().audio.mode })]));
    mount(wrap);
  }

  // Gửi thử 1 dòng [TEST] lên Sheet rồi hỏi lại Apps Script xem đã nhận chưa (giúp tìm lỗi cài đặt)
  async function testWebhook(out) {
    var url = CFG().webhookUrl;
    if (!url) { out.textContent = '⚠️ Chưa có webhookUrl trong vocab-config.js (file đang chạy trên web có thể là bản cũ — hãy kiểm tra lại file đã đẩy lên GitHub).'; return; }
    out.textContent = 'Đang kiểm tra…';
    var sep = url.indexOf('?') < 0 ? '?' : '&', before = null;
    try {
      var r = await fetch(url + sep + 'action=ping&t=' + Date.now()), txt = await r.text(), j = null;
      try { j = JSON.parse(txt); } catch (e) { /* không phải JSON */ }
      if (!j) { out.textContent = '✗ Địa chỉ trả về trang không phải của Apps Script (thường do mục "Người có quyền truy cập" chưa đặt là "Bất kỳ ai", hoặc địa chỉ sai). Đầu trang: ' + txt.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 120); return; }
      if (!j.ok) { out.textContent = '✗ Apps Script báo lỗi: ' + (j.error || 'không rõ'); return; }
      if (j.msg && j.sheet === undefined) { out.textContent = '✗ Apps Script đang chạy BẢN CŨ (chưa có chức năng kiểm tra). Hãy dán lại code mới rồi Triển khai → Quản lý triển khai → Phiên bản mới.'; return; }
      before = j.tuVungRows;
    } catch (e) { out.textContent = '✗ Không kết nối được tới Apps Script (' + e.message + '). Kiểm tra mạng hoặc địa chỉ /exec.'; return; }
    var t = Date.now();
    await V.Logger.post({ sheet: 'Từ vựng', event: 'completed', attemptId: 'test-' + t, 'Thời gian bắt đầu': U.fmtVN(t), 'Thời gian kết thúc': U.fmtVN(t),
      'Tên học sinh': '[TEST] kiểm tra kết nối', 'Mã lớp': App.user.classCode, 'Tên bài': 'Kiểm tra kết nối', 'Loại bộ từ': '-', 'Cấp': '-', 'Phạm vi': '-' }).catch(function () {});
    await U.sleep(2500);
    try {
      var r2 = await fetch(url + sep + 'action=ping&t=' + Date.now()), j2 = await r2.json();
      out.textContent = j2.tuVungRows > before
        ? '✔ Kết nối tốt. Đã ghi 1 dòng "[TEST] kiểm tra kết nối" vào trang "Từ vựng" của Google Sheet "' + j2.sheet + '".'
        : '✗ Apps Script kết nối được (Sheet "' + j2.sheet + '") nhưng chưa nhận được dòng thử. Hãy dán lại code mới, Triển khai → Phiên bản mới, rồi thử lại.';
    } catch (e) { out.textContent = '✗ Gửi xong nhưng không đọc lại được kết quả: ' + e.message; }
  }

  /* ---------------- điều hướng ---------------- */
  // So sánh dạng đã mã hoá: mã bộ có dấu cách (vd "CW test8") bị trình duyệt đổi thành %20,
  // nên so chuỗi thô sẽ không khớp, gán hash lại giống hệt thì KHÔNG có hashchange => màn hình đứng im.
  function normHash(h) { try { return encodeURI(decodeURI(h)); } catch (e) { return h; } }
  function go(h) { if (normHash(location.hash) === normHash(h)) route(); else location.hash = h; }
  function route() {
    if (!App.user) { viewLogin(); return; }
    var h = (location.hash || '#/').replace(/^#/, ''), q = '', qi = h.indexOf('?');
    if (qi >= 0) { q = h.slice(qi); h = h.slice(0, qi); }
    var m;
    backLink.hidden = true;
    if ((m = /^\/run\/(.+)$/.exec(h))) viewRun(decodeURIComponent(m[1]));
    else if (h === '/core') viewCore();
    else if (h === '/review') viewReview(/early=1/.test(q));
    else if (h === '/teacher') viewTeacher();
    else viewHome();
  }

  /* ---------------- khởi động ---------------- */
  function boot() {
    appEl = U.$('#app'); whoEl = U.$('#who'); homeBtn = U.$('#btnHome'); backLink = U.$('#backLink');
    homeBtn.addEventListener('click', function () { if (App.user) { stopCurrent(); go('#/'); } });
    window.addEventListener('hashchange', function () { if (App.user) { stopCurrent(); route(); } });
    document.title = CFG().appName;
    U.$('#appName').textContent = CFG().appName;
    // chặn chuột phải / copy trên khu vực làm bài cho học sinh (giáo viên được bỏ qua)
    document.addEventListener('contextmenu', function (e) { if (App.user && !App.user.teacher && e.target.closest && !e.target.closest('input,textarea')) e.preventDefault(); });
    appEl.innerHTML = '<div class="panel msg"><p>Đang tải bảng từ…</p></div>';
    D.load().then(function () {
      var saved = null;
      try { saved = JSON.parse(sessionStorage.getItem('vocab.session') || 'null'); } catch (e) { /* bỏ qua */ }
      // liên kết từ bài Reading: ?set=<mã bài>  |  ?set=core  |  ?mode=review
      var m = /[?&]set=([^&]+)/.exec(location.search), md = /[?&]mode=review/.test(location.search);
      if (!location.hash || location.hash === '#/' || location.hash === '#') {
        if (m) location.hash = m[1] === 'core' ? '#/core' : '#/run/' + decodeURIComponent(m[1]);
        else if (md) location.hash = '#/review';
      }
      if (saved && saved.name) start(saved); else viewLogin();
    }).catch(function (err) {
      appEl.innerHTML = '';
      appEl.appendChild(el('div', { class: 'panel msg' }, [el('h3', { text: 'Không tải được bảng từ' }), el('p', { text: String(err && err.message || err) }),
        el('p', { class: 'dim', text: 'Kiểm tra đường dẫn trong vocab-config.js và các file trong thư mục vocab-data/.' })]));
    });
  }
  App.boot = boot; App.go = go; App.playLevel = playLevel; App.idsFor = idsFor; App.getRun = getRun; App.pickCore = pickCore; App.avail = avail;
  document.addEventListener('DOMContentLoaded', boot);
})(window);
