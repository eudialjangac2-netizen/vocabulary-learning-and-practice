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
  function stopCurrent() { if (App.current) { App.current.aborted = true; App.current = null; } V.Audio.stop(); document.body.classList.remove('focus'); }

  /* ---------------- dựng "bài" (run) ---------------- */
  function readingRun(rd) {
    var ws = D.wordsOfReading(rd.id);
    return { id: rd.id, kind: 'reading', title: rd.title, sub: rd.topic || '', theme: rd.theme || 'spring', readingId: rd.id, reading: rd, words: ws, hasApply: (rd.apply || []).length > 0 };
  }
  /* ============ CHIA PHẦN (2026-12-26) ============ */
  function partsOf(rd) { return D.splitParts(rd); }
  function isSplit(rd) { return !!rd && partsOf(rd).length > 1; }
  // Tiến độ cũ (làm cả bộ) được ghi nhận cho mọi phần: sao chép các cấp đã có sang phần chưa có bản ghi cấp đó (không bao giờ xoá/đè tiến độ).
  function creditLegacy(parentId, pid) {
    var par = S.d.runs[parentId]; if (!par || !par.levels) return;
    var own = S.run(pid), changed = false;
    Object.keys(par.levels).forEach(function (k) {
      var lv = par.levels[k]; if (!lv || own.levels[k]) return;
      if (!(lv.passed || lv.doneAt || (lv.scopes && Object.keys(lv.scopes).length))) return;
      own.levels[k] = JSON.parse(JSON.stringify(lv)); own.levels[k].legacy = true; changed = true;
    });
    if (changed) S.save();
  }
  var partCache = { w: null, m: {} };
  function partRun(rd, k) {
    if (partCache.w !== D.words) partCache = { w: D.words, m: {} };
    var id = D.partId(rd.id, k), r = partCache.m[id];
    if (!r) {
      var ps = partsOf(rd); r = readingRun(rd);
      r.id = id; r.title = rd.title + ' · Phần ' + k; r.words = ps[k - 1]; r.hasApply = false;   // đoạn vận dụng viết cho cả bộ nên không dùng khi chia phần
      r.parent = rd.id; r.partNo = k; r.partCount = ps.length;
      partCache.m[id] = r;
    }
    creditLegacy(rd.id, id);
    return r;
  }
  function partRuns(rd) { return isSplit(rd) ? partsOf(rd).map(function (_, i) { return partRun(rd, i + 1); }) : [readingRun(rd)]; }
  /* Ngày theo giờ Việt Nam (đồng hồ máy: không chống gian lận giờ) */
  function vnDay(ts) { return Math.floor((ts + ((CFG().parts && CFG().parts.tzHours) || 7) * 3600e3) / 864e5); }
  function fmtDayNum(day) { var d = new Date(day * 864e5); return ('0' + d.getUTCDate()).slice(-2) + '/' + ('0' + (d.getUTCMonth() + 1)).slice(-2); }
  function groupKeys(run, g) {
    return levelList(run).filter(function (k) { var L = Act.LEVELS[k]; return L.group === g && !L.optional && avail(run, k).ok; });
  }
  function groupDone(run, g) { return groupKeys(run, g).every(function (k) { return lvDone(run, k); }); }
  function b1DoneAt(run) {
    var t = 0; groupKeys(run, 1).forEach(function (k) { var lv = S.d.runs[run.id] && S.d.runs[run.id].levels[k]; t = Math.max(t, (lv && lv.doneAt) || 0); });
    return t;
  }
  /* Trạng thái mở của một phần cho học sinh. Trả { split, open, why, waitB2, b2why, mode } */
  function partState(run) {
    if (!run.partNo) return { split: false, open: true, waitB2: false };
    var rd = run.reading, k = run.partNo, op = V.Assign && V.Assign.loaded ? V.Assign.openOf(rd.id, k) : null, today = vnDay(Date.now());
    var st = { split: true, open: true, waitB2: false, mode: op ? op.mode : 'auto', why: '', b2why: '' };
    if (op && op.mode === 'date' && today < op.day) { st.open = false; st.why = 'Cô mở phần này từ ngày ' + fmtDayNum(op.day); return st; }
    if (op && op.mode === 'now') return st;                               // cô cho học liền: không chờ phần trước, không chờ qua ngày
    if (k > 1) {
      var prev = partRun(rd, k - 1);
      if (!groupDone(prev, 2)) { st.open = false; st.why = 'Mở khi xong Buổi 2 của Phần ' + (k - 1); return st; }
    }
    if (groupDone(run, 1) && vnDay(b1DoneAt(run)) >= today) { st.waitB2 = true; st.b2why = 'Buổi 2 mở từ ngày mai (0h)'; }
    return st;
  }
  // phần có được ôn trong "Ôn cả Test" không: đã mở hoặc đã xong Buổi 1 (kể cả tiến độ cũ)
  function partReviewable(run) {
    if (App.user.teacher) return true;
    return partState(run).open || groupDone(run, 1);
  }
  function partStatus(run) {
    var st = partState(run), all = groupKeys(run, 1).concat(groupKeys(run, 2));
    if (all.every(function (k) { return lvDone(run, k); })) return { code: 'done', label: 'Đã xong' };
    if (!st.open) return { code: 'locked', label: st.why };
    var b1 = groupDone(run, 1);
    if (b1 && st.waitB2) return { code: 'wait', label: st.b2why };
    return { code: 'open', label: b1 ? 'Đang học · Buổi 2' : 'Đang học · Buổi 1' };
  }
  function setProgress(rd) {
    var d = 0, t = 0; partRuns(rd).forEach(function (r) { var p = runProgress(r); d += p.done; t += p.total; });
    return { done: d, total: t };
  }
  // dòng "Hôm nay:" trên thẻ bộ từ đã chia phần
  function todayLine(rd) {
    var rs = partRuns(rd), todo = [], closed = null, left = 0;
    rs.forEach(function (r) {
      var st = partState(r), b1 = groupDone(r, 1), b2 = groupDone(r, 2);
      if (b1 && b2) return; left++;
      if (!st.open) { if (!closed) closed = st.why; return; }
      if (!b1) todo.push('Phần ' + r.partNo + ' Buổi 1');
      else if (!st.waitB2) todo.push('Phần ' + r.partNo + ' Buổi 2');
    });
    if (!left) return 'Đã xong cả bộ';
    if (todo.length) return 'Hôm nay: ' + todo.join(' · ');
    return 'Hôm nay đã xong · mai học tiếp' + (closed ? ' (' + closed.charAt(0).toLowerCase() + closed.slice(1) + ')' : '');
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
    var m = /^(test:[^~]+)(?:~(r|u(\d+)))?$/.exec(rid); if (!m) return null;
    var base = m[1], parts = testParts(base); if (!parts.length) return null;
    var rd0 = parts[0], units = testUnits(base), ws = [], seen = {}, title = 'Ôn cả ' + rd0.unit, sub = parts.length + ' Part · ôn và luyện (không khoá theo thứ tự)';
    function add(list) { list.forEach(function (w) { if (!seen[w.id]) { seen[w.id] = 1; ws.push(w); } }); }
    if (!m[2]) units.forEach(function (u) { add(u.words); });
    else if (m[2] === 'r') {
      var ids = App.testPick[rid]; if (!ids) return null;
      add(ids.map(function (id) { return D.byId[id]; }).filter(Boolean)); title = 'Ôn nhanh · ' + rd0.unit; sub = ws.length + ' từ ngẫu nhiên';
    } else {
      var u = units[+m[3] - 1]; if (!u) return null;
      add(u.words); title = u.label; sub = 'Ôn lại cả phần · không khoá theo thứ tự';
    }
    ws.sort(function (a, b) { return a.type === b.type ? 0 : a.type === 'core' ? -1 : 1; });
    return { id: rid, kind: 'test', title: title, sub: sub, theme: 'core', words: ws, hasApply: false, parts: parts, program: rd0.program, testBase: base, units: units.length };
  }
  function getRun(rid) {
    if (rid === 'review') return reviewRun();
    if (rid.indexOf('test:') === 0) { var tr = testRun(rid); if (!tr || !tr.words.length) { App.flash = 'Chưa có từ nào để ôn trong Test này. Vào "Ôn cả Test" để chọn lại nhé.'; return null; } return tr; }
    if (rid.indexOf('core:') === 0) { var a = S.d.core.active; return a && ('core:' + a.created) === rid ? coreRun(a) : null; }
    rid = D.canonId(rid);
    var pp = D.parsePartId(rid);
    if (pp) {
      var prd = D.readingsById[pp.set];
      if (!prd || !isSplit(prd) || pp.k < 1 || pp.k > partsOf(prd).length) return prd ? getRun(prd.id) : null;
      if (!inScope(prd) && !(App.user.teacher && (App.user.programs || D.PROGRAMS).indexOf(prd.program) >= 0)) return null;
      if (!partOpenForUser(prd)) { App.flash = 'Cô chưa giao bộ từ này cho lớp của em.'; return null; }
      return partRun(prd, pp.k);
    }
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
  function backTo(run) { return run.kind === 'review' ? '#/' : '#/run/' + encodeURIComponent(run.parent || run.id); }
  function levelList(run) { return Act.LEVEL_ORDER[run.kind === 'test' ? 'test' : run.kind === 'core' ? 'core' : 'reading']; }
  function isUnlocked(run, key) {
    if (App.user.teacher && App.opts.unlockAll) return true;
    if (run.kind === 'test') return true;   // thẻ Ôn cả Test không khoá theo thứ tự
    if (run.partNo) { var ps = partState(run); if (!ps.open || (ps.waitB2 && Act.LEVELS[key].group === 2)) return false; }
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
      'Chương trình': progLabel(run), 'Mã học sinh': App.user.studentCode || '-'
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
    App.current = ctx; document.body.classList.add('focus');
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
    App.current = null; V.Audio.stop(); document.body.classList.remove('focus');
    showResult(run, key, scope, { words: words, first: first, firstOk: firstOk, passed: passed, wrongWords: wrongWords, seconds: Math.round((t1 - d.t0) / 1000), valve: valve, isRetry: opt.isRetry });
  }
  function showResult(run, key, scope, r) {
    var order = levelList(run), i = order.indexOf(key), nextKey = null, j;
    if (run.kind !== 'review') for (j = i + 1; j < order.length; j++) if (!(Act.LEVELS[order[j]].optional && run.kind !== 'test') && avail(run, order[j]).ok && !(order[j] === 'rev' && !idsFor(run, 'rev').length)) { nextKey = order[j]; break; }
    var acc = pct(r.firstOk, r.words.length);
    var rIco = r.valve ? 'sprout' : acc >= 90 ? 'star' : acc >= 80 ? 'okc' : 'thumb';
    var box = el('div', { class: 'panel result' }, [
      el('div', { class: 'big-ico ' + (r.valve ? 'warn' : 'ok'), 'aria-hidden': 'true' }, [ico(rIco)]),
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
  /* ---------- Đăng nhập (2026-12-27): học sinh chỉ nhập MÃ HỌC SINH; giáo viên có lối riêng (mã + mật khẩu) ---------- */
  // mode: 'student' (mặc định) | 'teacher' | 'old' (họ tên + mã lớp: chỉ khi trang tính/Apps Script chưa sẵn sàng)
  App.viewLogin = function (msg, mode) { viewLogin(msg, mode); };
  function viewLogin(msg, mode) {
    theme('core'); stopCurrent();
    whoEl.textContent = ''; homeBtn.hidden = true; renderSide();
    if (!mode) mode = App.loginMode || 'student';
    if (mode === 'student' && (!CFG().webhookUrl || CFG().loginFromSheet === false)) mode = 'old';
    App.loginMode = mode;
    var err = el('div', { class: 'err', role: 'alert', text: msg || '' }), btn = el('button', { class: 'btn primary big', type: 'submit', id: 'login-btn', text: 'Vào học' });
    var head = [el('div', { class: 'login-ico', text: 'R' }), el('h1', { text: CFG().appName }), el('p', { class: 'dim', text: 'Học từ vựng theo từng bước' })];
    var form;
    if (mode === 'student') {
      var cd = el('input', { type: 'text', id: 'login-student', placeholder: 'Mã học sinh', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', 'aria-describedby': 'login-hint' });
      var cl = el('input', { type: 'text', id: 'login-class', placeholder: 'Mã lớp', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false' });
      if (msg) cd.className = 'bad';
      form = el('form', { class: 'panel login', onsubmit: function (e) { e.preventDefault(); loginStudent(cd.value, cl.value, err, btn, cd, cl); } }, head.concat([
        el('label', {}, ['Mã học sinh', cd, el('span', { class: 'hint', id: 'login-hint', text: 'Mã gồm C260, 3 số và 2 chữ cái viết tắt tên.' })]),
        el('label', {}, ['Mã lớp', cl, el('span', { class: 'hint', text: 'Mã lớp do giáo viên đưa.' })]), err, btn,
        el('div', { class: 'login-foot' }, ['Quên mã? Hỏi giáo viên của em. · ', el('button', { class: 'linkish', type: 'button', id: 'to-teacher', text: 'Giáo viên đăng nhập', onclick: function () { viewLogin('', 'teacher'); } })])]));
      mount(form); cd.focus();
    } else {
      var teacher = mode === 'teacher';
      var nm = el('input', { type: 'text', id: 'login-name', placeholder: teacher ? 'Mã giáo viên' : 'Họ và tên', autocomplete: teacher ? 'username' : 'name', value: teacher ? '' : (U.lsGet('vocab.lastName') || '') });
      var cd2 = el('input', { type: teacher ? 'password' : 'text', id: 'login-code', placeholder: teacher ? 'Mật khẩu' : 'Mã lớp', autocomplete: teacher ? 'current-password' : 'off', autocapitalize: teacher ? 'none' : 'characters' });
      form = el('form', { class: 'panel login', onsubmit: function (e) { e.preventDefault(); login(nm.value, cd2.value, err, btn, mode); } }, head.concat([
        el('label', {}, [teacher ? 'Mã giáo viên' : 'Họ và tên', nm]), el('label', {}, [teacher ? 'Mật khẩu' : 'Mã lớp', cd2]), err, btn,
        teacher ? el('div', { class: 'login-foot' }, [el('button', { class: 'linkish', type: 'button', id: 'to-student', text: 'Quay lại đăng nhập học sinh', onclick: function () { viewLogin('', 'student'); } })]) : null]));
      mount(form); (nm.value ? cd2 : nm).focus();
    }
  }
  function webhookJson(query) {
    var u = CFG().webhookUrl;
    if (!u || CFG().loginFromSheet === false) return Promise.resolve({ state: 'off' });
    var url = u + (u.indexOf('?') >= 0 ? '&' : '?') + query + '&t=' + Date.now();
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null, to = ctl && setTimeout(function () { ctl.abort(); }, 9000);
    return fetch(url, ctl ? { signal: ctl.signal } : {}).then(function (r) { return r.json(); }).then(function (j) { clearTimeout(to); return { state: 'json', j: j }; })
      .catch(function () { clearTimeout(to); return { state: 'net' }; });
  }
  // Hỏi Apps Script (trang "Giáo viên" + "Lớp"). state: 'ok' | 'bad' (sai mã) | 'off' (chưa cài trang / chưa triển khai bản mới) | 'net' (mất mạng)
  function lookupLogin(name, code) {
    return webhookJson('action=login&name=' + encodeURIComponent(name) + '&code=' + encodeURIComponent(code)).then(function (r) {
      if (r.state !== 'json') return r;
      var j = r.j;
      if (j && j.ok && (j.role === 'teacher' || j.role === 'student')) return { state: 'ok', j: j };
      if (j && j.reason === 'no_match') return { state: 'bad' };
      return { state: 'off' };
    });
  }
  // Tra MÃ HỌC SINH + MÃ LỚP (Apps Script bản mới trả v:2; bản cũ không có v → coi là 'off' để quay về form cũ, tránh báo sai mã oan)
  function lookupStudent(code, cls) {
    return webhookJson('action=login&student=' + encodeURIComponent(code) + '&class=' + encodeURIComponent(cls)).then(function (r) {
      if (r.state !== 'json') return r;
      var j = r.j;
      if (j && j.ok && j.role === 'student') return { state: 'ok', j: j };
      if (j && j.v >= 2) return { state: j.reason === 'no_class' ? 'noclass' : j.reason === 'not_configured' ? 'off' : 'bad' };
      return { state: 'off' };
    });
  }
  function legacyLogin(nm, cd) {          // dự phòng khi trang "Giáo viên"/"Lớp" chưa có: dùng mã trong vocab-config.js
    var t = CFG().teacher;
    if (t && nm.toLowerCase() === t.name.toLowerCase() && cd.toLowerCase() === t.code.toLowerCase()) return { name: t.name, classCode: 'GV', teacher: true, programs: D.PROGRAMS.slice() };
    if (CFG().studentCode && cd.toLowerCase() === CFG().studentCode.toLowerCase()) return { name: nm, classCode: CFG().studentCode.toUpperCase(), teacher: false, program: CFG().studentProgram || 'IELTS' };
    return null;
  }
  // Tiến độ lưu trong trình duyệt theo "mã lớp + tên". Học sinh trước đây tự gõ tên; nay tên lấy từ Sheet nên có thể khác chút
  // (thiếu tên đệm, đổi dấu…). Nếu chưa có dữ liệu ở khoá mới thì SAO CHÉP từ khoá cũ gần nhất cùng lớp (không xoá khoá cũ).
  function migrateLegacyKey(user) {
    try {
      var nk = S.keyOf(user); if (localStorage.getItem(nk)) return;
      var prefix = S.keyOf({ classCode: user.classCode, name: '' }), toks = U.norm(user.name).split(' ').filter(String), best = null, bestScore = 0;
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k.indexOf(prefix) !== 0 || k === nk || /\.T$/.test(k)) continue;
        var ot = k.slice(prefix.length).split(' ').filter(String), inter = ot.filter(function (t) { return toks.indexOf(t) >= 0; }).length, uni = ot.length + toks.length - inter, sc = uni ? inter / uni : 0;
        if (user.studentCode && ot.join(' ') === U.norm(user.studentCode)) sc = 2;   // trước đây học sinh có thể đã gõ chính mã học sinh vào ô tên
        if (sc > bestScore) { bestScore = sc; best = k; }
      }
      if (best && bestScore >= 0.5) localStorage.setItem(nk, localStorage.getItem(best));
    } catch (e) { /* bỏ qua */ }
  }
  function enter(user) {
    U.lsSet('vocab.lastName', user.teacher ? '' : user.name);
    try { sessionStorage.setItem('vocab.session', JSON.stringify(user)); } catch (e) { /* bỏ qua */ }
    start(user);
  }
  async function loginStudent(code, cls, errEl, btn, inp, inp2) {
    var cd = String(code || '').trim().replace(/\s+/g, ''), cc = String(cls || '').trim().replace(/\s+/g, '');
    if (!cd || !cc) { errEl.textContent = !cd ? 'Nhập mã học sinh nhé.' : 'Nhập mã lớp nhé.'; inp.className = cd ? '' : 'bad'; inp2.className = cc ? '' : 'bad'; return; }
    errEl.textContent = ''; inp.className = ''; inp2.className = ''; btn.disabled = true; btn.textContent = 'Đang kiểm tra…';
    var r = await lookupStudent(cd, cc);
    btn.disabled = false; btn.textContent = 'Vào học';
    if (r.state === 'ok') {
      var j = r.j, user = { name: j.name || cd.toUpperCase(), studentCode: String(j.studentCode || cd).toUpperCase(), classCode: String(j.classCode || '').toUpperCase(), teacher: false, program: j.program || 'IELTS' };
      migrateLegacyKey(user); enter(user); return;
    }
    if (r.state === 'off') { viewLogin('Hệ thống đăng nhập đang được cập nhật. Em nhập họ tên và mã lớp nhé.', 'old'); return; }
    if (r.state !== 'net') { inp.className = 'bad'; inp2.className = 'bad'; }
    errEl.textContent = r.state === 'net' ? 'Chưa kiểm tra được mã (mạng yếu?). Thử lại sau vài giây nhé.'
      : r.state === 'noclass' ? 'Mã này chưa được gán lớp. Hỏi giáo viên nhé.' : 'Mã học sinh hoặc mã lớp chưa khớp. Em kiểm tra lại chữ và số, hoặc hỏi giáo viên nhé.';
  }
  async function login(name, code, errEl, btn, mode) {
    var teacherMode = mode === 'teacher';
    var nm = String(name || '').trim().replace(/\s+/g, ' '), cd = String(code || '').trim();
    if (!nm || !cd) { errEl.textContent = teacherMode ? 'Nhập đủ mã giáo viên và mật khẩu nhé.' : 'Nhập đủ họ tên và mã lớp nhé.'; return; }
    errEl.textContent = ''; if (btn) { btn.disabled = true; btn.textContent = 'Đang kiểm tra…'; }
    var r = await lookupLogin(nm, cd), user = null;
    if (btn) { btn.disabled = false; btn.textContent = 'Vào học'; }
    var badMsg = teacherMode ? 'Mã giáo viên hoặc mật khẩu chưa đúng.' : 'Mã lớp chưa đúng. Hỏi giáo viên nhé.';
    if (r.state === 'ok') {
      var j = r.j;
      if (teacherMode && j.role !== 'teacher') { errEl.textContent = badMsg; return; }
      user = j.role === 'teacher'
        ? { name: j.name || nm, classCode: 'GV', teacher: true, programs: j.programs && j.programs.length ? j.programs : D.PROGRAMS.slice(), classes: j.classes || [], auth: { teacher: nm, password: cd } }
        : { name: nm, classCode: String(j.classCode || cd).toUpperCase(), teacher: false, program: j.program || 'IELTS' };
    } else if (r.state === 'bad') { errEl.textContent = badMsg; return; }
    else {
      user = legacyLogin(nm, cd);
      if (user && teacherMode && !user.teacher) user = null;
      if (!user) { errEl.textContent = r.state === 'net' ? 'Chưa kiểm tra được (mạng yếu?). Thử lại sau vài giây nhé.' : badMsg; return; }
    }
    enter(user);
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
    whoEl.textContent = user.name + (user.teacher ? ' (giáo viên)' : '');
    homeBtn.hidden = false;
    V.Logger.flush();
    Promise.all([S.pull(), assignP]).then(function () { if (user.teacher && !/^#\/./.test(location.hash || '')) location.hash = '#/teacher?sec=progress'; else route(); });
  }
  function logout() { stopCurrent(); try { sessionStorage.removeItem('vocab.session'); } catch (e) { /* bỏ qua */ } App.user = null; App.loginMode = 'student'; App.filter = { unit: '', kinds: {}, status: 'all', q: '' }; if (App.searchEl) App.searchEl.value = ''; location.hash = ''; renderSide(); viewLogin(); }

  function viewHome() {
    theme('core'); stopCurrent();
    var wrap = el('div', { class: 'home' }), u = App.user;
    wrap.appendChild(el('div', { class: 'hello' }, [el('h1', { text: 'Bộ từ của lớp' }),
      el('p', { class: 'dim', text: 'Chào ' + u.name + '. ' + (u.teacher ? 'Danh sách bộ từ theo chương trình bạn phụ trách.' : 'Đây là các bộ từ cô đã giao cho lớp' + (u.classCode ? ' ' + u.classCode : '') + '. Mỗi bộ gồm 2 buổi: buổi 1 làm quen từ, buổi 2 vận dụng và ôn lại.') })]));
    if (App.flash) { wrap.appendChild(el('div', { class: 'panel msg warn', role: 'alert', text: App.flash })); App.flash = ''; }
    if (u.teacher && (u.programs || D.PROGRAMS).length > 1) {
      var all = u.programs || D.PROGRAMS;
      wrap.appendChild(el('div', { class: 'seg prog-pick' }, [['', 'Tất cả chương trình']].concat(all.map(function (p) { return [p, p]; })).map(function (o) {
        return el('button', { class: 'seg-b' + ((App.progPick || '') === o[0] ? ' on' : ''), type: 'button', text: o[1], onclick: function () { App.progPick = o[0]; viewHome(); } });
      })));
    }
    // khối "Hôm nay": ôn cách quãng + các phần/buổi đang mở
    var act = S.activeRevIds().length, due = S.dueIds().length, items = todayItems(), fil = filterActive(), rows = [];
    if (act && !u.teacher) {   // giáo viên: không nhắc ôn (tiến độ chỉ sinh ra từ lần dùng thử)
      var nd = S.nextDue(), dc = S.dueIds().filter(function (id) { return D.byId[id] && D.byId[id].type === 'core'; }).length;
      rows.push(el('div', { class: 'today-row review-card ' + (due ? 'due' : '') }, [ico('review'),
        el('div', { class: 'today-main' }, [el('div', { class: 'today-t', text: 'Ôn cách quãng' }),
          el('div', { class: 'dim', text: due ? due + ' từ đến hạn ôn lại (core ' + dc + ' · topic ' + (due - dc) + '), khoảng 5 phút' : 'Chưa có từ đến hạn.' + (nd ? ' Từ tiếp theo đến hạn ngày ' + U.fmtDay(nd) + '.' : '') })]),
        due ? el('button', { class: 'btn primary', type: 'button', text: 'Ôn ngay', onclick: function () { go('#/review'); } })
          : el('button', { class: 'btn ghost', type: 'button', text: 'Ôn sớm', onclick: function () { go('#/review?early=1'); } })]));
    }
    items.slice(0, 5).forEach(function (it) {
      rows.push(el('div', { class: 'today-row' }, [ico('sets'), el('div', { class: 'today-main' }, [el('div', { class: 'today-t', text: it.text }), it.sub ? el('div', { class: 'dim', text: it.sub }) : null]),
        it.href ? el('a', { class: 'btn primary', href: it.href, text: 'Học tiếp' }) : null]));
    });
    if (rows.length && !fil) wrap.appendChild(el('section', { class: 'panel today-box', 'aria-label': 'Việc hôm nay' }, [el('div', { class: 'today-h', text: 'Hôm nay' })].concat(rows,
      items.length > 5 ? [el('div', { class: 'dim today-more', text: 'và ' + (items.length - 5) + ' việc khác trong danh sách bên dưới' })] : [])));
    var grid = el('div', { class: 'cards' }), allSets = visibleSets(), sets = allSets.filter(function (rd) { return passesFilter(rd); }), unitN = {};
    if (allSets.length >= FILTER_MIN) wrap.appendChild(el('details', { class: 'inline-filter', open: fil ? true : null }, [el('summary', { text: 'Lọc bộ từ' + (fil ? ' (đang lọc)' : '') }), filterBox('')]));
    sets.forEach(function (rd) { if (rd.unit) unitN[rd.unit] = (unitN[rd.unit] || 0) + 1; });
    if (fil && allSets.length) wrap.appendChild(el('p', { class: 'dim filter-note', text: 'Đang hiển thị ' + sets.length + '/' + allSets.length + ' bộ theo bộ lọc.' }));
    if (!allSets.length) wrap.appendChild(el('div', { class: 'panel msg' }, [el('p', { text: D.readings.some(inScope)
      ? 'Lớp của em chưa được cô giao bộ từ nào. Khi cô giao, các bộ từ sẽ hiện ở đây nhé.'
      : 'Chưa có bộ từ nào cho chương trình ' + userPrograms().join(' / ') + '. Giáo viên nhập bài ở trang "Bài đọc" trong Google Sheet nhé.' })]));
    var lastUnit = null, STL = { khoa: 'Chưa mở', moi: 'Chưa bắt đầu', dang: 'Đang học', xong: 'Đã xong' };
    sets.forEach(function (rd) {
      if (rd.unit && rd.unit !== lastUnit && unitN[rd.unit] > 1) grid.appendChild(el('h2', { class: 'grp unit-h', text: rd.unit }));
      lastUnit = rd.unit;
      var run = readingRun(rd), split = isSplit(rd), p = split ? setProgress(rd) : runProgress(run), nc = run.words.filter(function (w) { return w.type === 'core'; }).length, sc = setStatusCode(rd);
      var btn = sc === 'khoa' ? el('button', { class: 'btn ghost', type: 'button', text: 'Xem lịch mở', onclick: function () { go('#/run/' + rd.id); } })
        : el('button', { class: 'btn ' + (sc === 'xong' ? 'ghost' : 'primary'), type: 'button', text: sc === 'xong' ? 'Ôn lại' : p.done ? 'Học tiếp' : 'Bắt đầu', onclick: function () { go('#/run/' + rd.id); } });
      grid.appendChild(el('div', { class: 'card set-card' }, [
        el('div', { class: 'card-body' }, [el('div', { class: 'card-top' }, [el('h3', { text: rd.title }), el('span', { class: 'st st-' + sc, text: STL[sc] })]),
          el('div', { class: 'dim', text: (rd.topic || '') + (split ? (rd.topic ? ' · ' : '') + partsOf(rd).length + ' phần' : '') + (rd.topic || split ? ' · ' : '') + run.words.length + ' từ' }),
          el('div', { class: 'chips' }, [chip('core', nc), chip('topic', run.words.length - nc)]),
          el('div', { class: 'prog' }, [el('i', { style: 'width:' + pct(p.done, p.total) + '%' })]),
          el('div', { class: 'dim', text: 'Đã xong ' + p.done + '/' + p.total + ' cấp' }),
          split ? el('div', { class: 'today-line', text: todayLine(rd) }) : null]),
        el('div', { class: 'card-act' }, [btn])]));
    });
    if (fil && allSets.length && !sets.length) wrap.appendChild(el('div', { class: 'panel msg' }, [el('p', { text: 'Không có bộ nào khớp bộ lọc.' })]));
    wrap.appendChild(grid);
    var foot = el('div', { class: 'foot-row mobile-only' }, [el('button', { class: 'btn ghost small', type: 'button', text: 'Đăng xuất', onclick: logout })]);
    if (u.teacher) foot.insertBefore(el('button', { class: 'btn small', type: 'button', text: 'Công cụ giáo viên', onclick: function () { go('#/teacher'); } }), foot.firstChild);
    wrap.appendChild(foot);
    mount(wrap);
  }

  function viewRun(rid) {
    stopCurrent();
    var pp = D.parsePartId(D.canonId(rid)); if (pp) rid = D.canonId(pp.set);   // mã phần → trang của cả bộ
    if (/^test:[^~]+$/.test(rid)) { viewTestMenu(rid); return; }
    var run = getRun(rid);
    if (!run) { go('#/'); return; }
    if (run.kind === 'reading' && isSplit(run.reading)) { viewSplitSet(run.reading); return; }
    theme(run.theme);
    var nc = run.words.filter(function (w) { return w.type === 'core'; }).length, nt = run.words.length - nc;
    var wrap = el('div', { class: 'run' });
    if (run.kind === 'test' && run.testBase) wrap.appendChild(el('p', {}, [el('button', { class: 'btn ghost small', type: 'button', text: '← Chọn cách ôn khác', onclick: function () { go('#/run/' + encodeURIComponent(run.testBase)); } })]));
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
      wrap.appendChild(grpHead(g, keys, run));
      wrap.appendChild(el('p', { class: 'dim grp-note', text: g === 1 ? 'Làm lần lượt từ trên xuống. Xong cấp nào thì mở cấp kế tiếp.' : 'Nên học buổi 2 sau buổi 1 vài giờ hoặc vào hôm sau để nhớ lâu hơn.' }));
      wrap.appendChild(lvList(run, keys));
    });
    if (CFG().readingUrl && run.kind === 'reading') wrap.appendChild(el('p', {}, [el('a', { class: 'btn ghost small', href: CFG().readingUrl.replace('{id}', run.id), text: 'Về bài đọc →' })]));
    mount(wrap);
  }
  /* Trang của bộ đã chia phần: các thẻ phần, mỗi thẻ có Buổi 1 và Buổi 2 */
  App.partOpenCards = App.partOpenCards || {};
  function viewSplitSet(rd) {
    var runs = partRuns(rd), prog = setProgress(rd), wrap = el('div', { class: 'run' }), nAll = D.wordsOfReading(rd.id);
    theme(rd.theme || 'spring');
    var nc = nAll.filter(function (w) { return w.type === 'core'; }).length;
    wrap.appendChild(el('div', { class: 'run-head' }, [el('h1', { text: rd.title }), el('div', { class: 'dim', text: (rd.topic ? rd.topic + ' · ' : '') + nAll.length + ' từ chia thành ' + runs.length + ' phần (mỗi phần tối đa ' + ((CFG().parts && CFG().parts.maxWords) || 20) + ' từ)' }),
      el('div', { class: 'chips' }, [chip('core', nc), chip('topic', nAll.length - nc)]),
      el('div', { class: 'prog' }, [el('i', { style: 'width:' + pct(prog.done, prog.total) + '%' })]),
      el('div', { class: 'dim', text: 'Đã xong ' + prog.done + '/' + prog.total + ' cấp · ' + todayLine(rd) })]));
    wrap.appendChild(el('p', { class: 'dim grp-note', text: 'Học lần lượt từng phần: xong Buổi 1 hôm nay thì Buổi 2 mở từ ngày mai. Phần sau mở khi xong Buổi 2 của phần trước.' }));
    var firstOpen = null;
    runs.forEach(function (r) { var c = partStatus(r).code; if (!firstOpen && (c === 'open' || c === 'wait')) firstOpen = r.id; });
    runs.forEach(function (r) {
      var stt = partStatus(r), p = runProgress(r), nc2 = r.words.filter(function (w) { return w.type === 'core'; }).length;
      var isOpen = App.partOpenCards[r.id] != null ? App.partOpenCards[r.id] : r.id === firstOpen;
      var det = el('details', { class: 'panel part-card part-' + stt.code, data: { part: String(r.partNo) } });
      if (isOpen) det.open = true;
      det.addEventListener('toggle', function () { App.partOpenCards[r.id] = det.open; });
      det.appendChild(el('summary', {}, [el('b', { text: 'Phần ' + r.partNo + ' · ' + r.words.length + ' từ' }), el('span', { class: 'chips' }, [chip('core', nc2), chip('topic', r.words.length - nc2)]),
        el('span', { class: 'part-st', text: stt.label }), el('span', { class: 'dim', text: ' ' + p.done + '/' + p.total + ' cấp' })]));
      var tb = el('table', { class: 'tbl wl' }, [el('tr', {}, [el('th', { text: 'Từ' }), el('th', { text: 'Loại từ' }), el('th', { text: 'Nghĩa' }), el('th', { text: '' })])]);
      r.words.forEach(function (w) {
        tb.appendChild(el('tr', {}, [el('td', {}, [el('b', { text: w.word }), el('div', { class: 'dim', text: w.ipa || '' })]), el('td', { text: w.pos || '' }), el('td', { text: w.vi }), el('td', {}, [chip(w.type)])]));
      });
      det.appendChild(el('details', { class: 'wl-box' }, [el('summary', { text: 'Xem danh sách ' + r.words.length + ' từ của phần này' }), tb]));
      var st = partState(r);
      [1, 2].forEach(function (g) {
        var gk = groupKeys(r, g);
        det.appendChild(grpHead(g, gk, r));
        det.appendChild(el('p', { class: 'dim grp-note', text: g === 1 ? 'Làm lần lượt từ trên xuống. Xong cấp nào thì mở cấp kế tiếp.' : st.waitB2 ? st.b2why + ' để nhớ lâu hơn.' : 'Học buổi 2 vào hôm sau để nhớ lâu hơn.' }));
        det.appendChild(lvList(r, gk));
      });
      wrap.appendChild(det);
    });
    mount(wrap);
  }

  /* ---------- Ôn cả Test: chọn cách ôn ---------- */
  function testUnits(base) {
    var units = [], seen = {};
    testParts(base).forEach(function (rd) {
      var rs = partRuns(rd);
      rs.forEach(function (r) {
        if (r.partNo && !partReviewable(r)) return;
        var ws = r.words;
        if (!App.user.teacher && V.Assign) ws = V.Assign.filter(ws, userPrograms());
        if (!ws.length) return;
        units.push({ label: r.title, words: ws });
      });
    });
    return units;
  }
  App.testPick = App.testPick || {};
  function viewTestMenu(base) {
    var parts = testParts(base); if (!parts.length) { go('#/'); return; }
    theme('core');
    var units = testUnits(base), pool = [], seen = {};
    units.forEach(function (u) { u.words.forEach(function (w) { if (!seen[w.id]) { seen[w.id] = 1; pool.push(w); } }); });
    var wrap = el('div', { class: 'run test-menu' });
    wrap.appendChild(el('div', { class: 'run-head' }, [el('h1', { text: 'Ôn cả ' + parts[0].unit }), el('div', { class: 'dim', text: 'Chỉ gồm từ của các phần em đã được mở. Không khoá thứ tự, làm lúc nào cũng được.' })]));
    if (!pool.length) { wrap.appendChild(el('div', { class: 'panel msg' }, [el('p', { text: 'Chưa có phần nào được mở để ôn. Học xong Buổi 1 của phần đầu tiên rồi quay lại nhé.' })])); mount(wrap); return; }
    var n = Math.min(12, pool.length);
    wrap.appendChild(el('div', { class: 'panel' }, [el('h3', {}, [ico('dice'), ' Ôn nhanh ' + n + ' từ ngẫu nhiên']),
      el('p', { class: 'dim', text: 'Mỗi lần bấm là một bộ ' + n + ' từ khác nhau, lấy từ các phần đã mở. Hợp để ôn nhanh ~5 phút.' }),
      el('button', { class: 'btn primary', type: 'button', id: 'btn-rand', text: 'Bắt đầu ôn nhanh', onclick: function () {
        var id = base + '~r', ids = U.shuffle(pool.slice()).slice(0, n).map(function (w) { return w.id; });
        App.testPick[id] = ids; delete S.d.runs[id]; S.save(); go('#/run/' + encodeURIComponent(id));
      } })]));
    var box = el('div', { class: 'panel' }, [el('h3', { text: 'Ôn theo phần' }), el('p', { class: 'dim', text: 'Chọn một phần để ôn lại toàn bộ từ của phần đó.' })]);
    var ulist = el('div', { class: 'lv-list' }); box.appendChild(ulist);
    units.forEach(function (u, i) {
      ulist.appendChild(el('div', { class: 'lv-row open' }, [el('div', { class: 'lv-ico' }, [ico('play')]), el('div', { class: 'lv-main' }, [el('b', { text: u.label }), el('div', { class: 'dim', text: u.words.length + ' từ' })]),
        el('div', { class: 'lv-act' }, [el('button', { class: 'btn ghost', type: 'button', text: 'Ôn phần này', onclick: function () { go('#/run/' + encodeURIComponent(base + '~u' + (i + 1))); } })])]));
    });
    wrap.appendChild(box);
    wrap.appendChild(el('p', {}, [el('button', { class: 'btn ghost small', type: 'button', text: '← Về trang chủ', onclick: function () { go('#/'); } })]));
    mount(wrap);
  }
  // Tiêu đề nhóm (Buổi 1/Buổi 2) + số cấp đã xong; các dòng cấp nằm chung MỘT khung trắng, ngăn bằng đường kẻ mảnh
  function grpHead(g, keys, run) {
    var n = 0, tot = 0;
    keys.forEach(function (k) { if (avail(run, k).ok && !(k === 'rev' && !idsFor(run, 'rev').length)) { tot++; if (lvDone(run, k)) n++; } });
    return el('div', { class: 'grp-head' }, [el('h2', { class: 'grp', text: g === 1 ? 'Buổi 1 · Làm quen từ' : 'Buổi 2 · Ôn lại và vận dụng' }), el('span', { class: 'grp-count', text: n + ' / ' + tot + ' cấp' })]);
  }
  function lvList(run, keys) {
    var box = el('div', { class: 'lv-list' });
    keys.forEach(function (k) { box.appendChild(levelRow(run, k)); });
    return box;
  }
  function levelRow(run, key) {
    var L = Act.LEVELS[key], av = avail(run, key), done = lvDone(run, key), lv = S.run(run.id).levels[key];
    var emptyRev = key === 'rev' && !idsFor(run, 'rev').length;
    var unlocked = isUnlocked(run, key), cls = 'lv-row ' + (!av.ok || emptyRev ? 'na' : done ? 'done' : unlocked ? 'open' : 'locked');
    var icon = !av.ok || emptyRev ? '—' : ico(done ? 'tick' : unlocked ? 'play' : 'lock');
    var info = [];
    if (!av.ok) info.push(av.reason + ' — bỏ qua');
    else if (emptyRev) info.push('Không có từ nào cần ôn lại — bỏ qua');
    else {
      info.push(L.desc);
      if (L.optional && run.kind !== 'test') info.push('Tuỳ chọn — không bắt buộc để mở cấp sau');
      if (lv && lv.attempts) info.push('Lần đầu tốt nhất: ' + lv.bestAcc + '% · ' + lv.attempts + ' lượt');
      if (lv && lv.valve && !lv.passed) info.push('Đã tạm dừng — cần đạt mức đạt mới mở cấp sau');
      if (!unlocked) {
        var pst = run.partNo ? partState(run) : null;
        var wait = pst && !pst.open ? pst.why : pst && pst.waitB2 && L.group === 2 ? pst.b2why : '';
        if (wait) info.push(wait);
      }
    }
    var row = el('div', { class: cls }, [el('div', { class: 'lv-ico' }, [typeof icon === 'string' ? document.createTextNode(icon) : icon]), el('div', { class: 'lv-main' }, [el('b', { text: levelLabel(run, key) }), el('div', { class: 'dim', text: info.join(' · ') })])]);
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
      mount(el('div', { class: 'panel msg' }, [el('h3', { text: 'Chưa có từ nào cần ôn' }), el('p', { text: 'Khi học xong thông hiểu hoặc làm sai từ nào, hệ thống sẽ hẹn ngày ôn lại.' }),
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
    mount(el('div', { class: 'panel msg' }, [el('h3', { text: 'Ôn lại ' + run.words.length + ' từ' + (early ? ' (ôn sớm)' : '') }),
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
    var core = scopedCore(), wrap = el('div', { class: 'core' }), n = CFG().core.sessionSize;
    wrap.appendChild(el('div', { class: 'run-head' }, [el('h1', { text: 'Kho từ core' }),
      el('p', { class: 'dim', text: 'Mọi từ core của các bộ ' + (App.user.teacher ? 'trong chương trình' : 'em đã được giao') + ', gom một chỗ để ôn lâu dài.' })]));
    var cs = { new: 0, learning: 0, solid: 0 }; core.forEach(function (w) { cs[S.wordStatus(w.id)]++; });
    var tot = core.length || 1, act = S.d.core.active;
    // buổi đang học
    if (act) {
      var arun = coreRun(act), ap = runProgress(arun);
      wrap.appendChild(el('div', { class: 'panel core-active' }, [el('div', { class: 'today-h', text: 'Buổi đang học: ' + arun.title }), el('div', { class: 'dim', text: arun.words.length + ' từ · xong ' + ap.done + '/' + ap.total + ' cấp' }),
        el('p', { class: 'words', text: arun.words.map(function (w) { return w.word; }).join(' · ') }),
        el('div', { class: 'card-act' }, [el('button', { class: 'btn primary', type: 'button', text: 'Tiếp tục', onclick: function () { go('#/run/' + arun.id); } }),
          ap.done >= ap.total ? el('button', { class: 'btn ghost', type: 'button', text: 'Kết thúc buổi này', onclick: function () { S.d.core.history.push({ created: act.created, no: act.no, ids: act.wordIds }); S.d.core.active = null; S.save(); viewCore(); } }) : null])]));
    }
    // mức nhớ + bắt đầu buổi mới
    var units = [], sel = {}, sets = visibleSets();
    sets.forEach(function (rd) { var u = rd.unit || rd.title; if (units.indexOf(u) < 0) units.push(u); });
    units.forEach(function (u) { sel[u] = true; });
    var chipBox = el('div', { class: 'f-chips' });
    function drawChips() {
      chipBox.innerHTML = '';
      var allOn = units.every(function (u) { return sel[u]; });
      chipBox.appendChild(el('button', { class: 'f-chip' + (allOn ? ' on' : ''), type: 'button', 'aria-pressed': allOn ? 'true' : 'false', text: 'Tất cả', onclick: function () { units.forEach(function (u) { sel[u] = true; }); drawChips(); } }));
      units.forEach(function (u) { chipBox.appendChild(el('button', { class: 'f-chip' + (sel[u] && !allOn ? ' on' : ''), type: 'button', 'aria-pressed': sel[u] && !allOn ? 'true' : 'false', text: u, onclick: function () {
        if (allOn) { units.forEach(function (x) { sel[x] = false; }); }
        sel[u] = !sel[u]; if (!units.some(function (x) { return sel[x]; })) units.forEach(function (x) { sel[x] = true; }); drawChips(); } })); });
    }
    drawChips();
    function startNew() {
      if (act && !confirm('Buổi đang học sẽ được đóng lại. Bắt đầu buổi mới?')) return;
      var f = units.every(function (u) { return sel[u]; }) ? [] : sets.filter(function (rd) { return sel[rd.unit || rd.title]; }).map(function (rd) { return rd.id; });
      var ws = pickCore(n, f);
      if (!ws.length) { alert('Không còn từ core nào để chọn.'); return; }
      if (act) S.d.core.history.push({ created: act.created, no: act.no, ids: act.wordIds });
      S.d.core.active = { created: Date.now(), no: S.d.core.history.length + 1, wordIds: ws.map(function (w) { return w.id; }) };
      S.save(); go('#/run/core:' + S.d.core.active.created);
    }
    var pctOf = function (x) { return Math.round(x / tot * 1000) / 10 + '%'; };
    wrap.appendChild(el('section', { class: 'panel core-top' }, [
      el('div', { class: 'core-top-row' }, [
        el('div', { class: 'core-mem' }, [el('div', { class: 'dim', text: 'Mức nhớ của ' + core.length + ' từ core' }),
          el('div', { class: 'mem-bar', role: 'img', 'aria-label': cs.solid + ' chắc, ' + cs.learning + ' đang học, ' + cs.new + ' mới' }, [el('i', { class: 'm-solid', style: 'width:' + pctOf(cs.solid) }), el('i', { class: 'm-learn', style: 'width:' + pctOf(cs.learning) }), el('i', { class: 'm-new', style: 'width:' + pctOf(cs.new) })]),
          el('div', { class: 'mem-legend' }, [el('span', {}, [el('b', { text: String(cs.solid) }), ' chắc']), el('span', {}, [el('b', { text: String(cs.learning) }), ' đang học']), el('span', {}, [el('b', { text: String(cs.new) }), ' mới'])])]),
        el('div', { class: 'core-start' }, [el('button', { class: 'btn primary big', type: 'button', text: act ? 'Bắt đầu buổi mới (' + n + ' từ)' : 'Bắt đầu buổi ' + n + ' từ', onclick: startNew }),
          el('span', { class: 'dim', text: 'Ưu tiên từ đến hạn, chưa học, hay sai, lâu chưa gặp' })])]),
      units.length > 1 ? el('details', { class: 'core-units' }, [el('summary', { text: 'Chỉ lấy từ trong một số bài' }), chipBox]) : null]));
    // sổ từ
    var stF = 'all', qF = '', lab = { new: 'Mới', learning: 'Đang học', solid: 'Chắc' };
    var tb = el('table', { class: 'tbl wl' }), bodyHost = el('div', { class: 'tbl-wrap' }, [tb]), segBox = el('div', { class: 'f-chips' });
    var inp = el('input', { type: 'search', placeholder: 'Tìm từ hoặc nghĩa', 'aria-label': 'Tìm trong sổ từ', class: 'wl-search' });
    function drawRows() {
      var rows = core.filter(function (w) { return (stF === 'all' || S.wordStatus(w.id) === stF) && (!qF || lc(w.word).indexOf(qF) >= 0 || lc(w.vi).indexOf(qF) >= 0); }).sort(function (a, b) {
        var o = { learning: 0, new: 1, solid: 2 }, sa = o[S.wordStatus(a.id)], sb = o[S.wordStatus(b.id)];
        if (sa !== sb) return sa - sb;
        return ((S.peek(b.id) || {}).wrongTotal || 0) - ((S.peek(a.id) || {}).wrongTotal || 0);
      });
      tb.innerHTML = '';
      tb.appendChild(el('tr', {}, [el('th', { text: 'Từ' }), el('th', { text: 'Nghĩa' }), el('th', { text: 'Số bài' }), el('th', { text: 'Lần sai' }), el('th', { text: 'Mức nhớ' })]));
      rows.forEach(function (w) {
        var st = S.wordStatus(w.id), p = S.peek(w.id);
        tb.appendChild(el('tr', {}, [el('td', {}, [el('b', { text: w.word }), el('div', { class: 'dim', text: w.pos || '' })]), el('td', { text: w.vi }), el('td', { text: String(w.readings.length) }),
          el('td', { text: String(p ? p.wrongTotal : 0) }), el('td', {}, [el('span', { class: 'st st-' + st, text: lab[st] })])]));
      });
      if (!rows.length) tb.appendChild(el('tr', {}, [el('td', { colspan: '5', class: 'dim', text: 'Không có từ nào khớp.' })]));
      segBox.innerHTML = '';
      [['all', 'Tất cả', core.length], ['learning', 'Đang học', cs.learning], ['new', 'Mới', cs.new], ['solid', 'Chắc', cs.solid]].forEach(function (o) {
        if (o[0] !== 'all' && !o[2] && stF !== o[0]) return;
        segBox.appendChild(el('button', { class: 'f-chip' + (stF === o[0] ? ' on' : ''), type: 'button', 'aria-pressed': stF === o[0] ? 'true' : 'false', onclick: function () { stF = o[0]; drawRows(); } }, [o[1] + ' ', el('span', { class: 'f-n', text: String(o[2]) })]));
      });
    }
    inp.addEventListener('input', function () { qF = lc(inp.value.trim()); drawRows(); });
    drawRows();
    wrap.appendChild(el('section', { class: 'panel wl-panel' }, [el('div', { class: 'wl-head' }, [el('h2', { text: 'Sổ từ core' }), inp, segBox]), bodyHost]));
    mount(wrap);
  }

  /* ---------- Công cụ giáo viên ---------- */
  function wordsToCSV(words) {
    var cols = ['word', 'ipa', 'pos', 'type', 'en', 'vi', 'ex_reading', 'ex_new', 'synonyms', 'distractors', 'family', 'readings', 'topic', 'audio', 'variants', 'ex_new2', 'ex_new3', 'chunk', 'chunk2', 'contrast', 'contrast_note'];
    function q(s) { s = String(s == null ? '' : s); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
    var lines = [cols.join(',')];
    words.forEach(function (w) {
      var exr = w.exReading && typeof w.exReading === 'object' ? Object.keys(w.exReading).map(function (k) { return k + '::' + w.exReading[k]; }).join(' || ') : (w.exReading || '');
      lines.push([w.word, w.ipa, w.pos, w.type, w.en, w.vi, exr, w.exNew || '', (w.synonyms || []).join(';'), (w.distractors || []).join(';'), (w.family || []).join(';'),
        (w.readings || []).join(';'), w.topic === 'general' ? 'general' : w.topic, w.audio || '', (w.variants || []).join(';'), w.exNew2 || '', w.exNew3 || '', w.chunk || '', w.chunk2 || '', (w.contrast || []).join(';'), w.contrastNote || ''].map(q).join(','));
    });
    return '﻿' + lines.join('\n');
  }
  function download(name, text, mime) {
    var a = el('a', { href: URL.createObjectURL(new Blob([text], { type: mime })), download: name });
    document.body.appendChild(a); a.click(); setTimeout(function () { a.remove(); }, 500);
  }
  var TSEC = { assign: ['Giao từ · ngày mở', 'Chọn từ, giao cho lớp và đặt ngày mở từng phần.'], data: ['Kiểm tra dữ liệu', 'Soát lỗi bảng từ, công cụ CSV dự phòng và kết nối với Google Sheet.'],
    'try': ['Tuỳ chọn dùng thử', 'Dành cho giáo viên khi thử bài như học sinh. Không ảnh hưởng tiến độ học sinh.'] };
  function viewTeacher(sec) {
    if (!App.user.teacher) { go('#/'); return; }
    sec = sec === 'qa' ? 'try' : (TSEC[sec] ? sec : 'assign');
    stopCurrent(); theme('core');
    var wrap = el('div', { class: 'teacher' });
    wrap.appendChild(el('div', { class: 'run-head' }, [el('h1', { text: TSEC[sec][0] })]));
    wrap.appendChild(el('p', { class: 'dim', text: TSEC[sec][1] }));
    // chế độ thử
    var cb1 = el('input', { type: 'checkbox', checked: App.opts.unlockAll, onchange: function () { App.opts.unlockAll = this.checked; } });
    var cb2 = el('input', { type: 'checkbox', checked: V.state.showAnswers, onchange: function () { V.state.showAnswers = this.checked; } });
    if (sec === 'try') wrap.appendChild(el('div', { class: 'panel', id: 'sec-try' }, [el('h3', { text: 'Khi làm bài thử' }),
      el('label', { class: 'fchk' }, [cb1, ' Mở khoá mọi cấp (bỏ khoá tuần tự)']), el('label', { class: 'fchk' }, [cb2, ' Hiện đáp án đúng (gợi ý màu / chữ mờ)']),
      el('p', { class: 'dim', text: 'Kết quả làm bằng tài khoản giáo viên được ghi vào Sheet với tiền tố [TEST] và không ảnh hưởng tiến độ học sinh.' })]));
    if (sec === 'try') wrap.appendChild(el('div', { class: 'panel' }, [el('h3', { text: 'Dọn dẹp' }), el('p', { text: 'Xoá toàn bộ tiến độ thử và lịch ôn cách quãng của tài khoản giáo viên trên trình duyệt này.' }),
      el('button', { class: 'btn warn small', type: 'button', id: 'btn-reset-try', text: 'Xoá tiến độ thử', onclick: function () { if (confirm('Xoá toàn bộ tiến độ thử?')) { S.reset(); alert('Đã xoá.'); } } })]));
    // chọn từ / giao từ / xuất Word
    var asg = sec !== 'assign' ? null : V.Assign.panel({ programs: userPrograms(), auth: App.user.auth, classes: (App.user.classes || []).filter(function (c) { return userPrograms().indexOf(c.program) >= 0; }),
      exportFn: V.TestExport ? function () { go('#/teacher?sec=export'); } : null });
    if (sec === 'assign') wrap.appendChild(el('div', { id: 'sec-assign' }, [asg]));
    // kiểm tra dữ liệu
    var W = D.warnings, ne = W.filter(function (x) { return x.level === 'error'; }).length, nw = W.length - ne;
    var list = el('ul', { class: 'warn-list' });
    W.forEach(function (x) { list.appendChild(el('li', { class: x.level }, [el('b', {}, [ico(x.level === 'error' ? 'xc' : 'qa'), ' ' + x.id + ': ']), x.msg])); });
    if (sec === 'data') wrap.appendChild(el('div', { class: 'panel', id: 'sec-data' }, [el('h3', { text: 'Kiểm tra dữ liệu: ' + D.words.length + ' từ, ' + D.readings.length + ' bài — ' + ne + ' lỗi, ' + nw + ' cảnh báo' }),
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
        out.appendChild(el('button', { class: 'btn primary', type: 'button', text: 'Tải words.json', onclick: function () {
          var clean = ws.map(function (w) { var c = Object.assign({}, w); delete c.posKey; delete c._all; return c; });
          download('words.json', JSON.stringify({ words: clean }, null, 1), 'application/json');
        } }));
      };
      rd.readAsText(f, 'utf-8');
    });
    if (sec === 'data') wrap.appendChild(el('div', { class: 'panel', id: 'sec-csv' }, [el('h3', { text: 'Bảng từ' }),
      el('p', { text: D.source === 'sheet' ? '✔ Đang đọc bảng từ trực tiếp từ trang "Bảng từ" trong Google Sheet (' + D.words.length + ' từ). Sửa trên Sheet, tải lại trang này là thấy.' : 'Đang dùng file words.json (' + D.words.length + ' từ).' }),
      D.sourceNote ? el('p', { class: 'warn', text: 'Lưu ý: ' + D.sourceNote }) : null,
      el('p', { text: D.readingsSource === 'sheet' ? '✔ Bài đọc và đoạn vận dụng đang đọc từ trang "Bài đọc" / "Đoạn vận dụng" trong Google Sheet (' + D.readings.length + ' bài).' : 'Bài đọc đang dùng readings.json trên GitHub (chưa có bài nào ở trang "Bài đọc" của Sheet).' }),
      D.readingsNote ? el('p', { class: 'warn', text: 'Lưu ý: ' + D.readingsNote }) : null,
      el('p', { class: 'dim', text: 'Công cụ dự phòng: chọn file CSV UTF-8 để kiểm tra lỗi và tải words.json, hoặc tải bảng từ hiện tại về để sửa trong Excel.' }),
      el('div', { class: 'row' }, [file, el('button', { class: 'btn ghost small', type: 'button', text: 'Tải bảng từ hiện tại (CSV)', onclick: function () { download('bang-tu.csv', wordsToCSV(D.words), 'text/csv'); } })]), out]));
    // webhook
    var whOut = el('div', { class: 'dim', role: 'status' });
    if (sec === 'data') wrap.appendChild(el('div', { class: 'panel', id: 'sec-sheet' }, [el('h3', { text: 'Ghi Google Sheet' }),
      el('p', { text: V.Logger.enabled() ? '✔ Đã cấu hình webhook. Kết quả ghi vào các trang: "Từ vựng", "Từ vựng - chi tiết" (và "Từ khó" sau khi chạy tổng hợp).' : 'Lưu ý: chưa dán địa chỉ Apps Script vào vocab-config.js (webhookUrl) — kết quả chưa được ghi lên Sheet.' }),
      el('div', { class: 'row' }, [el('button', { class: 'btn ghost small', type: 'button', text: 'Kiểm tra kết nối Google Sheet', onclick: function () { testWebhook(whOut); } })]),
      whOut,
      el('p', { class: 'dim', text: 'Lưu tiến độ ôn cách quãng: ' + (CFG().syncProgress ? 'đồng bộ qua Google Sheet' : 'chỉ trên trình duyệt của học sinh') + ' · Âm thanh: ' + CFG().audio.mode })]));
    mount(wrap);
  }

  // Gửi thử 1 dòng [TEST] lên Sheet rồi hỏi lại Apps Script xem đã nhận chưa (giúp tìm lỗi cài đặt)
  async function testWebhook(out) {
    var url = CFG().webhookUrl;
    if (!url) { out.textContent = 'Chưa có webhookUrl trong vocab-config.js (file đang chạy trên web có thể là bản cũ — hãy kiểm tra lại file đã đẩy lên GitHub).'; return; }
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

  /* ============================================================
     THANH CÔNG CỤ BÊN TRÁI (2026-12-26): điều hướng + tìm + lọc, thu gọn được,
     ẩn khi đang làm bài (focus), điện thoại: thanh tab ở dưới
     ============================================================ */
  var sideEl, FILTER_MIN = 5;
  App.filter = { unit: '', kinds: {}, status: 'all', q: '' };
  var ICO = {
    home: '<path d="M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
    sets: '<path d="M4 4h6a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4z"/><path d="M20 4h-6a3 3 0 0 0-3 3v13a2 2 0 0 1 2-2h7z"/>',
    review: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    core: '<path d="M12 2l10 5-10 5L2 7z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/>',
    test: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/>',
    me: '<path d="M5 21V10M12 21V4M19 21v-7"/>',
    assign: '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
    tick: '<path d="M5 12l5 5 9-10"/>', play: '<path d="M7 4l13 8-13 8z"/>', lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    check: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h8"/>',
    qa: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
    out: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>',
    left: '<path d="M15 6l-6 6 6 6"/>', right: '<path d="M9 6l6 6-6 6"/>',
    sound: '<path d="M11 5L6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>',
    mute: '<path d="M11 5L6 9H3v6h3l5 4z"/><path d="M22 9l-6 6M16 9l6 6"/>',
    bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z"/>',
    star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
    thumb: '<path d="M7 11v9H4v-9z"/><path d="M7 11l4-8a2 2 0 0 1 2 2v4h6a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 17.8 20H7"/>',
    sprout: '<path d="M12 21v-8"/><path d="M12 13c0-4-3-6-7-6 0 4 3 6 7 6z"/><path d="M12 15c0-3 2-5 6-5 0 3-2 5-6 5z"/>',
    okc: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/>',
    xc: '<circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/>',
    dice: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9 9h.01M15 9h.01M9 15h.01M15 15h.01M12 12h.01"/>',
    down: '<path d="M12 4v11"/><path d="M7 11l5 5 5-5"/><path d="M5 20h14"/>',
    scale: '<path d="M12 3v18M7 21h10M5 7h14"/><path d="M5 7l-3 7a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0z"/>',
    doc: '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4M10 12h5M10 16h5"/>', sliders: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>', chev: '<path d="M9 6l6 6-6 6"/>', chevd: '<path d="M6 9l6 6 6-6"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>', loop: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>'
  };
  V.ico = ico;
  function ico(n) { return el('span', { class: 'ico', html: '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICO[n] + '</svg>' }); }
  function setKind(rd) { return /listening/i.test(rd.id) ? 'listening' : /^sw-/i.test(rd.id) ? 'sw' : 'reading'; }
  // trạng thái một bộ: khoa (chưa phần nào mở) | moi | dang | xong
  function setStatusCode(rd) {
    var rs = partRuns(rd), p = setProgress(rd);
    if (!App.user.teacher && rs.length > 1 && rs.every(function (r) { return !partState(r).open && !groupDone(r, 1); })) return 'khoa';
    if (!p.done) return 'moi';
    return p.total && p.done >= p.total ? 'xong' : 'dang';
  }
  function visibleSets() { return D.readings.filter(inScope).filter(partOpenForUser); }
  function lc(s) { return String(s || '').toLowerCase(); }
  function passesFilter(rd, skipStatus) {
    var f = App.filter, ks = Object.keys(f.kinds).filter(function (k) { return f.kinds[k]; });
    if (f.unit && rd.unit !== f.unit) return false;
    if (ks.length && ks.indexOf(setKind(rd)) < 0) return false;
    if (!skipStatus && f.status !== 'all' && setStatusCode(rd) !== f.status) return false;
    if (f.q) {
      var q = lc(f.q.trim());
      if (q && lc((rd.title || '') + ' ' + (rd.topic || '') + ' ' + (rd.unit || '')).indexOf(q) < 0 &&
        !D.wordsOfReading(rd.id).some(function (w) { return lc(w.word).indexOf(q) >= 0 || lc(w.vi).indexOf(q) >= 0; })) return false;
    }
    return true;
  }
  function filterActive() { var f = App.filter; return !!(f.unit || f.status !== 'all' || (f.q && f.q.trim()) || Object.keys(f.kinds).some(function (k) { return f.kinds[k]; })); }
  function setFocus(on) { document.body.classList.toggle('focus', !!on); }
  function afterFilter() { if (App.routeKey === 'sets') viewHome(); else go('#/'); renderSide(); }
  // khối bộ lọc: dùng ở thanh bên (máy tính) và ngay trên danh sách (điện thoại)
  function filterBox(cls) {
    var f = App.filter, sets = visibleSets(), box = el('div', { class: 'filter-box ' + (cls || '') });
    var units = []; sets.forEach(function (rd) { if (rd.unit && units.indexOf(rd.unit) < 0) units.push(rd.unit); });
    var sel = el('select', { 'aria-label': 'Lọc theo Test', onchange: function () { f.unit = this.value; afterFilter(); } }, [el('option', { value: '', text: 'Tất cả Test' })].concat(units.map(function (u) { return el('option', { value: u, text: u, selected: f.unit === u ? true : null }); })));
    box.appendChild(el('div', { class: 'f-label', text: 'Test' })); box.appendChild(sel);
    var kinds = [['reading', 'Reading'], ['listening', 'Listening'], ['sw', 'Speaking-Writing']].filter(function (k) { return sets.some(function (rd) { return setKind(rd) === k[0]; }); });
    if (kinds.length > 1) {
      box.appendChild(el('div', { class: 'f-label', text: 'Loại' }));
      box.appendChild(el('div', { class: 'f-chips' }, kinds.map(function (k) {
        return el('button', { class: 'f-chip' + (f.kinds[k[0]] ? ' on' : ''), type: 'button', 'aria-pressed': f.kinds[k[0]] ? 'true' : 'false', text: k[1], onclick: function () { f.kinds[k[0]] = !f.kinds[k[0]]; afterFilter(); } });
      })));
    }
    box.appendChild(el('div', { class: 'f-label', text: 'Trạng thái' }));
    var lab = [['all', 'Tất cả'], ['dang', 'Đang học'], ['moi', 'Chưa bắt đầu'], ['xong', 'Đã xong'], ['khoa', 'Chưa mở']], cnt = {};
    sets.filter(function (rd) { return passesFilter(rd, true); }).forEach(function (rd) { var c = setStatusCode(rd); cnt[c] = (cnt[c] || 0) + 1; cnt.all = (cnt.all || 0) + 1; });
    box.appendChild(el('div', { class: 'f-status' }, lab.filter(function (o) { return o[0] === 'all' || cnt[o[0]] || f.status === o[0]; }).map(function (o) {
      return el('button', { class: 'f-st' + (f.status === o[0] ? ' on' : ''), type: 'button', 'aria-pressed': f.status === o[0] ? 'true' : 'false', onclick: function () { f.status = o[0]; afterFilter(); } },
        [el('span', { text: o[1] }), el('span', { class: 'f-n', text: String(cnt[o[0]] || 0) })]);
    })));
    if (filterActive()) box.appendChild(el('button', { class: 'btn ghost small f-clear', type: 'button', text: 'Xoá bộ lọc', onclick: function () { App.filter = { unit: '', kinds: {}, status: 'all', q: '' }; if (App.searchEl) App.searchEl.value = ''; afterFilter(); } }));
    return box;
  }
  function renderSide() {
    if (!sideEl) return;
    if (!App.user) { sideEl.hidden = true; document.body.classList.remove('has-side'); return; }
    document.body.classList.add('has-side'); sideEl.hidden = false;
    var u = App.user, key = App.routeKey, due = S.dueIds().length, act = S.activeRevIds().length;
    var hadFocus = App.searchEl && document.activeElement === App.searchEl;
    if (!App.searchEl) {
      App.searchEl = el('input', { type: 'search', id: 'side-search', placeholder: 'Tìm bộ từ hoặc từ vựng', autocomplete: 'off', 'aria-label': 'Tìm bộ từ hoặc từ vựng' });
      var tm = null;
      App.searchEl.addEventListener('input', function () { var v = this.value; clearTimeout(tm); tm = setTimeout(function () { App.filter.q = v; if (App.routeKey === 'sets') viewHome(); else go('#/'); }, 180); });
    }
    sideEl.innerHTML = '';
    var collapsed = document.body.classList.contains('side-collapsed');
    sideEl.appendChild(el('div', { class: 'side-top' }, [
      el('div', { class: 'side-brand' }, [el('div', { class: 'side-logo', text: 'R' }), el('div', { class: 'lbl' }, [el('b', { text: CFG().appName }), el('div', { class: 'dim', text: (u.teacher ? 'Giáo viên · ' : '') + u.name + (!u.teacher && u.classCode ? ' · ' + u.classCode : '') })])]),
      el('button', { class: 'side-toggle', type: 'button', id: 'side-toggle', 'aria-label': collapsed ? 'Mở rộng thanh công cụ' : 'Thu gọn thanh công cụ', title: collapsed ? 'Mở rộng' : 'Thu gọn',
        html: '<svg viewBox="0 0 24 24" aria-hidden="true">' + (collapsed ? ICO.right : ICO.left) + '</svg>',
        onclick: function () { var c = document.body.classList.toggle('side-collapsed'); U.lsSet('vocab.sideCollapsed', c ? '1' : '0'); renderSide(); } })]));
    if (!u.teacher && due) {
      sideEl.appendChild(el('a', { class: 'side-cta due', href: '#/review', title: collapsed ? 'Ôn hôm nay' : null }, [ico('loop'), el('span', { class: 'lbl', text: 'Ôn hôm nay · ' + due + ' từ' })]));
    }
    var sw = el('label', { class: 'side-search lbl-only' }, [el('span', { class: 'sr-only', text: 'Tìm bộ từ' }), ico('search'), App.searchEl]);
    sideEl.appendChild(sw);
    function nav(k, href, icon, label, badge) {
      var on = key === k;
      return el('a', { class: 'nav' + (on ? ' on' : ''), href: href, title: collapsed ? label : null, 'aria-current': on ? 'page' : null }, [ico(icon), el('span', { class: 'lbl', text: label }), badge ? el('span', { class: 'badge lbl', text: String(badge) }) : null]);
    }
    var items = [nav('sets', '#/', 'sets', 'Bộ từ của lớp'), nav('review', '#/review', 'review', 'Ôn cách quãng', u.teacher ? null : (due || null)), nav('core', '#/core', 'core', 'Kho từ core'), nav('tests', '#/tests', 'test', 'Ôn cả Test')];
    if (!u.teacher) items.push(nav('me', '#/me', 'me', 'Tiến độ của em'));   // giáo viên không có "tiến độ của em": xem tiến độ HỌC SINH ở mục bên dưới
    if (u.teacher) {
      sideEl.appendChild(el('nav', { class: 'side-nav side-teacher', 'aria-label': 'Công cụ giáo viên' }, [el('div', { class: 'f-label lbl', text: 'GIÁO VIÊN' }),
        nav('teacher-progress', '#/teacher?sec=progress', 'me', 'Học sinh & tiến độ'), nav('teacher-assign', '#/teacher?sec=assign', 'assign', 'Giao từ · ngày mở'),
        nav('teacher-export', '#/teacher?sec=export', 'doc', 'Xuất đề kiểm tra'), nav('teacher-data', '#/teacher?sec=data', 'check', 'Kiểm tra dữ liệu')]));
      // nhóm "Dùng thử như học sinh": thu gọn sẵn; tự mở khi đang ở một mục trong nhóm; nhớ lựa chọn trên trình duyệt
      var inTry = ['sets', 'review', 'core', 'tests', 'teacher-try'].indexOf(key) >= 0;
      if (App.tryOpen == null) App.tryOpen = U.lsGet('vocab.tryOpen') === '1';
      if (inTry && !App.tryOpen) { App.tryOpen = true; U.lsSet('vocab.tryOpen', '1'); }
      var tryItems = items.concat([nav('teacher-try', '#/teacher?sec=try', 'sliders', 'Tuỳ chọn dùng thử')]);
      sideEl.appendChild(el('nav', { class: 'side-nav side-try' + (App.tryOpen ? ' open' : ''), 'aria-label': 'Dùng thử như học sinh' }, [
        el('button', { class: 'side-grp-h', type: 'button', id: 'side-try-toggle', 'aria-expanded': App.tryOpen ? 'true' : 'false', title: 'Dùng thử như học sinh',
          onclick: function () { App.tryOpen = !App.tryOpen; U.lsSet('vocab.tryOpen', App.tryOpen ? '1' : '0'); renderSide(); } },
          [el('span', { class: 'lbl', text: 'DÙNG THỬ NHƯ HỌC SINH' }), ico(App.tryOpen ? 'chevd' : 'chev')])].concat(App.tryOpen ? tryItems : [])));
    } else sideEl.appendChild(el('nav', { class: 'side-nav', 'aria-label': 'Menu chính' }, items));
    if (key === 'sets' && (visibleSets().length >= FILTER_MIN || filterActive())) sideEl.appendChild(filterBox('lbl-only'));
    sideEl.appendChild(el('div', { class: 'side-fill' }));
    sideEl.appendChild(el('button', { class: 'nav side-out', type: 'button', onclick: logout, title: collapsed ? 'Đăng xuất' : null }, [ico('out'), el('span', { class: 'lbl', text: 'Đăng xuất' })]));
    if (hadFocus) { App.searchEl.focus(); }
  }
  function routeKeyOf(h, q) {
    var m = /^\/run\/(.+)$/.exec(h);
    if (m) { var r = decodeURIComponent(m[1]); return /^test:/.test(r) ? 'tests' : /^core:/.test(r) ? 'core' : 'sets'; }
    if (h === '/core') return 'core'; if (h === '/review') return 'review'; if (h === '/tests') return 'tests'; if (h === '/me') return 'me';
    if (h === '/teacher') { var s = /sec=(\w+)/.exec(q || ''), sk = s ? s[1] : 'assign'; return 'teacher-' + (sk === 'qa' ? 'try' : sk); }
    return 'sets';
  }
  // thẻ "Ôn cả Test" (dùng ở trang chủ và trang "Ôn cả Test")
  function buildTestCard(rd0) {
    var base = testKey(rd0), nUnits = 0; testParts(base).forEach(function (rd) { nUnits += partRuns(rd).length; });
    if (nUnits < 2) return null;
    var tr = testRun(base), nw = tr ? tr.words.length : 0, tnc = tr ? tr.words.filter(function (w) { return w.type === 'core'; }).length : 0;
    return el('div', { class: 'card set-card test-card' }, [
      el('div', { class: 'card-body' }, [el('h3', { text: 'Ôn cả ' + rd0.unit }), el('div', { class: 'dim', text: 'Ôn nhanh ~12 từ ngẫu nhiên hoặc ôn theo từng phần · không khoá thứ tự' }),
        el('div', { class: 'chips' }, [chip('core', tnc), chip('topic', nw - tnc)]),
        el('div', { class: 'dim', text: nw ? 'Có ' + nw + ' từ của các phần đã mở' : 'Chưa có phần nào mở để ôn' })]),
      el('div', { class: 'card-act' }, [el('button', { class: 'btn primary', type: 'button', text: 'Chọn cách ôn', disabled: !nw, onclick: function () { go('#/run/' + encodeURIComponent(base)); } })])]);
  }
  function viewTests() {
    stopCurrent(); theme('core');
    var wrap = el('div', { class: 'home' }), grid = el('div', { class: 'cards' }), seen = {}, n = 0;
    wrap.appendChild(el('div', { class: 'hello' }, [el('h1', { text: 'Ôn cả Test' }), el('p', { class: 'dim', text: 'Ôn lại toàn bộ từ của một Test, chỉ gồm các phần em đã được mở. Không khoá thứ tự.' })]));
    visibleSets().forEach(function (rd) { if (!rd.unit || seen[rd.unit]) return; seen[rd.unit] = 1; var c = buildTestCard(rd); if (c) { grid.appendChild(c); n++; } });
    if (!n) wrap.appendChild(el('div', { class: 'panel msg' }, [el('p', { text: 'Chưa có Test nào đủ điều kiện để ôn cả bài. Khi có từ của từ 2 phần trở lên, thẻ sẽ hiện ở đây.' })]));
    wrap.appendChild(grid); mount(wrap);
  }
  function viewMe() {
    stopCurrent(); theme('core');
    var wrap = el('div', { class: 'home me' }), core = scopedCore(), cs = { new: 0, learning: 0, solid: 0 };
    core.forEach(function (w) { cs[S.wordStatus(w.id)]++; });
    wrap.appendChild(el('div', { class: 'hello' }, [el('h1', { text: 'Tiến độ của em' }), el('p', { class: 'dim', text: 'Tổng hợp các bộ từ em đã được mở và số từ core theo mức nhớ.' })]));
    wrap.appendChild(el('div', { class: 'panel stats-row' }, [
      el('div', { class: 'stat' }, [el('b', { text: String(cs.solid) }), el('span', { text: 'từ core đã chắc' })]),
      el('div', { class: 'stat' }, [el('b', { text: String(cs.learning) }), el('span', { text: 'đang học' })]),
      el('div', { class: 'stat' }, [el('b', { text: String(cs.new) }), el('span', { text: 'chưa học' })]),
      el('div', { class: 'stat' }, [el('b', { text: String(S.dueIds().length) }), el('span', { text: 'từ đến hạn ôn hôm nay' })])]));
    var lab = { khoa: 'Chưa mở', moi: 'Chưa bắt đầu', dang: 'Đang học', xong: 'Đã xong' }, tb = el('table', { class: 'tbl' }, [el('tr', {}, [el('th', { text: 'Bộ từ' }), el('th', { text: 'Trạng thái' }), el('th', { text: 'Cấp đã xong' }), el('th', { text: 'Hôm nay' })])]);
    visibleSets().forEach(function (rd) {
      var p = setProgress(rd), sc = setStatusCode(rd), split = isSplit(rd);
      tb.appendChild(el('tr', {}, [el('td', {}, [el('a', { href: '#/run/' + encodeURIComponent(rd.id), text: rd.title })]), el('td', {}, [el('span', { class: 'st st-' + sc, text: lab[sc] })]),
        el('td', { text: p.done + '/' + p.total + ' (' + pct(p.done, p.total) + '%)' }), el('td', { class: 'dim', text: split ? todayLine(rd) : '' })]));
    });
    wrap.appendChild(el('div', { class: 'panel' }, [el('div', { class: 'tbl-wrap' }, [tb])]));
    mount(wrap);
  }
  // việc hôm nay (danh sách chip) cho trang chủ
  function todayItems() {
    var out = [];
    visibleSets().forEach(function (rd) {
      if (!isSplit(rd)) return;
      partRuns(rd).forEach(function (r) {
        var st = partState(r), b1 = groupDone(r, 1), b2 = groupDone(r, 2), t = rd.title + ' · Phần ' + r.partNo;
        if (b2 || !st.open) return;
        if (!b1) out.push({ text: t + ' · Buổi 1', href: '#/run/' + encodeURIComponent(rd.id) });
        else if (!st.waitB2) out.push({ text: t + ' · Buổi 2', href: '#/run/' + encodeURIComponent(rd.id) });
        else out.push({ text: t + ' · Buổi 2', sub: st.b2why, href: null });
      });
    });
    return out;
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
    App.routeKey = routeKeyOf(h, q); renderSide();
    if ((m = /^\/run\/(.+)$/.exec(h))) viewRun(decodeURIComponent(m[1]));
    else if (h === '/core') viewCore();
    else if (h === '/review') viewReview(/early=1/.test(q));
    else if (h === '/tests') viewTests();
    else if (h === '/me') { if (App.user.teacher) go('#/teacher?sec=progress'); else viewMe(); }
    else if (h === '/teacher' && /sec=progress/.test(q)) { if (!App.user.teacher) go('#/'); else V.Progress.view(); }
    else if (h === '/teacher' && /sec=export/.test(q)) { if (!App.user.teacher) go('#/'); else V.TestExport.view(); }
    else if (h === '/teacher') { var sec = /sec=(\w+)/.exec(q); viewTeacher(sec && sec[1]); }
    else viewHome();
    if (V.Tour && App.user.teacher) V.Tour.onRoute();
  }

  /* ---------------- khởi động ---------------- */
  function boot() {
    sideEl = U.$('#side'); if (U.lsGet('vocab.sideCollapsed') === '1') document.body.classList.add('side-collapsed');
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
  App.i = { user: function () { return App.user; }, stopCurrent: stopCurrent, theme: theme, mount: mount, partRuns: partRuns, levelList: levelList, avail: avail, levelLabel: levelLabel, typesIn: typesIn, webhookJson: webhookJson, userPrograms: userPrograms };
  App.boot = boot; App.go = go; App.playLevel = playLevel; App.idsFor = idsFor; App.getRun = getRun; App.pickCore = pickCore; App.avail = avail;
  document.addEventListener('DOMContentLoaded', boot);
})(window);
