/* ============================================================
   vocab-tour.js — Hướng dẫn từng bước (walkthrough) cho GIÁO VIÊN (29/12/2026)
   - Nút "Hướng dẫn" (có dấu ?) ở góc phải tiêu đề mọi màn giáo viên: mở menu chủ đề; chọn chủ đề ở màn khác thì tự chuyển màn.
   - Mỗi bước tối nền, sáng đúng phần cần chỉ, kèm hộp giải thích (Trước / Tiếp / Bỏ qua, phím Esc, mũi tên).
   - Tự chạy MỘT lần: bản "Tổng quan" ở lần đăng nhập đầu của giáo viên trên mỗi trình duyệt. Địa chỉ có debug=1 hoặc notour=1 thì không tự chạy (dùng khi kiểm thử).
   - Không cần Apps Script: trạng thái "đã xem" nhớ trong trình duyệt (localStorage).
   - Nội dung hướng dẫn chỉ nói cách dùng; KHÔNG ghi mã lớp, mã giáo viên, mật khẩu hay tên sách.
   ============================================================ */
(function (global) {
  'use strict';
  var V = global.VOCAB, U = V.U, el = U.el;
  var T = V.Tour = {};

  /* ---------- nội dung ----------
     sel: một selector, hoặc danh sách selector (lấy cái đầu tiên đang hiện). Không có/không thấy → hộp nằm giữa màn hình.
     wait: chờ tối đa ~2,5 giây cho phần tử xuất hiện (màn tải dữ liệu từ Sheet). */
  var NAV = function (sec) { return '.side-teacher a.nav[href="#/teacher?sec=' + sec + '"]'; };
  var TOPICS = [
    { id: 'overview', title: 'Tổng quan trang giáo viên', screen: null, steps: [
      { center: true, welcome: true, title: 'Chào mừng đến trang giáo viên', text: 'Hướng dẫn nhanh khoảng 1 phút. Sau này bấm nút “Hướng dẫn” ở góc phải mỗi màn để xem lại hoặc chọn chủ đề khác.' },
      { sel: NAV('progress'), title: 'Học sinh & tiến độ', text: 'Xem từng lớp, từng học sinh đang học đến đâu, ai chưa bắt đầu và mỗi em hay sai từ nào. Số liệu lấy từ Google Sheet mỗi khi mở trang.' },
      { sel: NAV('assign'), title: 'Giao từ · ngày mở', text: 'Chọn từ giao cho lớp và đặt ngày mở từng phần cho cả lớp.' },
      { sel: NAV('export'), title: 'Xuất đề kiểm tra', text: 'Tạo đề kiểm tra từ vựng theo bộ, phần và loại từ, sửa ngay trên trang rồi tải file Word.' },
      { sel: NAV('data'), title: 'Kiểm tra dữ liệu và dùng thử', text: '“Kiểm tra dữ liệu” soát lỗi bảng từ và kiểm tra kết nối Google Sheet. Phía dưới là nhóm “Dùng thử như học sinh” (đang thu gọn, bấm tiêu đề để mở) để làm bài thử như học sinh.' },
      { sel: '.tour-hbtn', title: 'Cần giúp thì bấm “Hướng dẫn”', text: 'Nút này có ở mọi màn giáo viên. Bấm để xem hướng dẫn của màn đang mở, hoặc chọn chủ đề khác trong danh sách.' }] },
    { id: 'progress', title: 'Xem tiến độ học sinh', screen: 'progress', steps: [
      { sel: '.tp-ctl', wait: true, title: 'Chọn lớp và bộ từ', text: 'Chọn lớp rồi chọn bộ từ cần xem. Web tự chọn bộ lớp vừa học gần đây nhất. Nút “Làm mới” tải lại kết quả mới nhất từ Sheet.' },
      { sel: '.tp-tiles', wait: true, title: 'Bốn ô tổng', text: 'Số học sinh trong lớp, số em đã bắt đầu bộ này, số em chưa bắt đầu và số em có học hôm nay.' },
      { sel: '.tp-filters', wait: true, title: 'Lọc học sinh', text: 'Chọn “Chưa bắt đầu” để thấy ngay ai cần nhắc. “Đang học” và “Đã xong cả bộ” giúp theo dõi từng nhóm.' },
      { sel: '.tp-tbl', wait: true, title: 'Cách đọc bảng', text: 'Mỗi hàng là một học sinh. Cột Phần cho biết số cấp đã đạt (ví dụ 7/12) hoặc Xong; đầu cột cho biết cả lớp có bao nhiêu em đã xong. “Học gần nhất” màu đỏ nếu chưa học hoặc đã từ 3 ngày. “Chuyển tab” là số lần học sinh rời trang bài khi làm, nhãn đỏ từ 10 lần trở lên.' },
      { sel: '.tp-row', wait: true, title: 'Xem chi tiết một học sinh', text: 'Bấm vào một hàng để xem kết quả từng cấp, số lượt làm, thời gian và danh sách từ bạn đó hay sai.' }] },
    { id: 'assign', title: 'Giao từ và ngày mở phần', screen: 'assign', steps: [
      { sel: '.picker .pk-bar', title: 'Chọn lớp, Test và phần', text: 'Chọn lớp trước, rồi chọn Test, Part và loại từ. Cột “Giao” cho biết từ nào đã giao cho lớp đó.' },
      { sel: '.picker .pk-list', title: 'Tích các từ cần giao', text: 'Tích từng từ, hoặc dùng “Tích tất cả đang hiện” sau khi lọc. Danh sách chỉ hiện các bộ thuộc chương trình của thầy cô.' },
      { sel: '#btn-assign', title: 'Giao hoặc bỏ giao', text: '“Giao các từ đã tích” lưu vào trang “Giao từ” của Google Sheet. “Bỏ giao” gỡ các từ đã tích khỏi lớp.' },
      { sel: '#open-box', title: 'Ngày mở theo phần', text: 'Với bộ lớn đã chia phần, đặt ngày mở cho cả lớp: tự động theo từng em, mở ngay (học liền trong buổi trên lớp) hoặc chọn một ngày. Khung này chỉ hiện sau khi chọn lớp và một bộ có nhiều phần.' },
      { sel: '#btn-export', title: 'Xuất đề kiểm tra', text: 'Nút này chuyển sang màn “Xuất đề kiểm tra” để tạo file Word từ các bộ và phần.' }] },
    { id: 'export', title: 'Xuất đề kiểm tra', screen: 'export', steps: [
      { sel: '.tex-left .tex-card', title: 'Chọn nguồn từ', text: 'Theo bộ và phần: chọn bộ rồi tích một hoặc nhiều phần. Từ đã giao cho lớp: chọn lớp, đề chỉ lấy các từ đã giao.' },
      { sel: ['.tex-kind', '.tex-left .tex-card'], title: 'Core, Topic hoặc cả hai', text: 'Chọn loại từ cần kiểm tra. “Cả hai” giữ đúng tỉ lệ core/topic của phần. Chọn Topic thì Dịch nghĩa và Điền từ tự về 0.' },
      { sel: ['#tex-meter', '.tex-left .tex-card'], title: 'Số câu và số từ cần dùng', text: 'Web gợi ý sẵn số câu theo số từ. Dòng “Cần x / có y từ” cho biết đủ từ chưa. Dịch nghĩa, Sắp xếp và Nối mỗi dạng dùng từ riêng nên đề cần nhiều từ hơn trước.' },
      { sel: ['#tex-sheet', '#tex-empty'], title: 'Xem trước và sửa', text: 'Bấm vào chữ để gõ sửa. Rê chuột vào một câu để “Đổi từ khác” hoặc “Xoá câu”; có thêm “Xoá phần”. Câu đã sửa có nhãn và đáp án nhắc kiểm tra lại. Xem gì, file Word có đúng như vậy.' },
      { sel: '.tex-act', title: 'Tải file và đặt lại', text: '“Tải file Word” tạo đúng đề đang xem. “Xáo lại đề” giữ cài đặt, chỉ đổi từ. “Đặt lại mặc định” đưa cài đặt về như ban đầu, vẫn giữ bộ và phần đã chọn.' }] },
    { id: 'data', title: 'Kiểm tra dữ liệu', screen: 'data', steps: [
      { sel: '#sec-data', title: 'Kết quả soát dữ liệu', text: 'Soát lỗi bảng từ và bài đọc. Lỗi cần sửa trước khi giao bài; cảnh báo thì xem xét. Sửa trên Google Sheet rồi tải lại trang.' },
      { sel: '#sec-csv', title: 'Bảng từ và công cụ CSV', text: 'Kiểm tra thử một file CSV trước khi dán lên Sheet, hoặc tải bảng từ hiện tại về để sửa trong Excel.' },
      { sel: '#sec-sheet', title: 'Kết nối Google Sheet', text: 'Bấm “Kiểm tra kết nối Google Sheet” để chắc chắn kết quả học sinh đang được ghi về Sheet.' }] },
    { id: 'try', title: 'Dùng thử như học sinh', screen: 'try', steps: [
      { sel: '#sec-try', title: 'Mở khoá và hiện đáp án', text: '“Mở khoá mọi cấp” cho thử cấp bất kỳ, không phải học tuần tự. “Hiện đáp án đúng” gợi ý bằng màu hoặc chữ mờ khi làm bài. Muốn làm bài thử, mở nhóm “Dùng thử như học sinh” ở thanh bên.' },
      { sel: '#sec-try .dim', title: 'Kết quả thử không lẫn vào lớp', text: 'Bài làm bằng tài khoản giáo viên được ghi vào Sheet với tiền tố [TEST] và không ảnh hưởng tiến độ học sinh.' },
      { sel: '#btn-reset-try', title: 'Xoá tiến độ thử', text: 'Xoá toàn bộ tiến độ thử và lịch ôn cách quãng của tài khoản giáo viên trên trình duyệt này.' }] }
  ];
  var KEY2TOPIC = { 'teacher-progress': 'progress', 'teacher-assign': 'assign', 'teacher-export': 'export', 'teacher-data': 'data', 'teacher-try': 'try' };
  T.topics = TOPICS;
  function topic(id) { return TOPICS.filter(function (t) { return t.id === id; })[0]; }
  T.topicOfKey = function (k) { return KEY2TOPIC[k] || 'overview'; };

  /* ---------- trạng thái đã xem (theo tên giáo viên, trên trình duyệt này) ---------- */
  function sKey() { var u = V.App && V.App.user; return 'vocab.tour.v1.' + String(u && u.name || '').toLowerCase().replace(/\s+/g, '-'); }
  function load() { try { var j = JSON.parse(U.lsGet(sKey()) || '{}'); return { auto: !!j.auto, seen: j.seen || {} }; } catch (e) { return { auto: false, seen: {} }; } }
  function save(s) { U.lsSet(sKey(), JSON.stringify(s)); }
  T.seen = function (id) { return !!load().seen[id]; };
  function markSeen(id) { var s = load(); if (!s.seen[id]) { s.seen[id] = 1; save(s); refreshUi(); } }
  T.reset = function () { U.lsSet(sKey(), '{}'); refreshUi(); };

  /* ---------- tìm phần tử đích ---------- */
  function visible(n) { if (!n || !n.getBoundingClientRect) return false; var r = n.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return false; var cs = global.getComputedStyle(n); return cs.visibility !== 'hidden' && cs.display !== 'none'; }
  function find(step) {
    var list = step.sel ? (Array.isArray(step.sel) ? step.sel : [step.sel]) : [];
    for (var i = 0; i < list.length; i++) { var n = document.querySelector(list[i]); if (visible(n)) return n; }
    return null;
  }
  T._find = find;

  /* ---------- hộp hướng dẫn ---------- */
  var act = null;   // { t: topic, i, nodes, timer, prevFocus }
  function mobile() { return global.innerWidth <= 860; }
  function close() {
    if (!act) return;
    clearTimeout(act.timer);
    ['shield', 'hole', 'pop'].forEach(function (k) { if (act[k] && act[k].parentNode) act[k].parentNode.removeChild(act[k]); });
    document.removeEventListener('keydown', onKey, true); global.removeEventListener('resize', onMove); global.removeEventListener('scroll', onMove, true);
    var pf = act.prevFocus; act = null; try { if (pf && pf.isConnected && pf.focus) pf.focus(); } catch (e) { /* bỏ qua */ }
  }
  T.close = close;
  T.active = function () { return act ? { id: act.t.id, step: act.i, total: act.t.steps.length } : null; };
  function onKey(e) {
    if (!act) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); go(act.i + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(act.i - 1); }
    else if (e.key === 'Tab') {
      var bs = [].slice.call(act.pop.querySelectorAll('button:not([disabled])')); if (!bs.length) return;
      var k = bs.indexOf(document.activeElement);
      if (e.shiftKey && k <= 0) { e.preventDefault(); bs[bs.length - 1].focus(); } else if (!e.shiftKey && (k === bs.length - 1 || k < 0)) { e.preventDefault(); bs[0].focus(); }
    }
  }
  var raf = 0;
  function onMove() { if (!act || raf) return; raf = global.requestAnimationFrame(function () { raf = 0; if (act) place(); }); }

  T.start = function (id, opts) {
    var t = topic(id); if (!t || !V.App.user || !V.App.user.teacher) return;
    opts = opts || {};
    var cur = T.topicOfKey(V.App.routeKey);
    if (act) close();
    if (t.screen && t.screen !== cur) {   // chuyển sang màn tương ứng rồi chạy
      var h = '#/teacher?sec=' + t.screen;
      if (location.hash === h) V.App.go(h); else location.hash = h;
      global.setTimeout(function () { begin(t, opts); }, 80);
    } else begin(t, opts);
  };
  function begin(t, opts) {
    act = { t: t, i: 0, auto: !!opts.auto, prevFocus: document.activeElement, tries: 0 };
    act.shield = el('div', { class: 'tour-shield', 'aria-hidden': 'true' });
    act.hole = el('div', { class: 'tour-hole', 'aria-hidden': 'true' });
    act.pop = el('div', { class: 'tour-pop', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'tour-title', tabindex: '-1' });
    document.body.appendChild(act.shield); document.body.appendChild(act.hole); document.body.appendChild(act.pop);
    document.addEventListener('keydown', onKey, true); global.addEventListener('resize', onMove); global.addEventListener('scroll', onMove, true);
    act.shield.addEventListener('click', function (e) { e.stopPropagation(); });
    show(0);
  }
  function go(i) { if (!act) return; if (i < 0) return; if (i >= act.t.steps.length) { markSeen(act.t.id); close(); return; } show(i); }
  function show(i) {
    clearTimeout(act.timer); act.i = i; act.tries = 0;
    var step = act.t.steps[i];
    if (i === act.t.steps.length - 1) markSeen(act.t.id);
    if (step.sel && step.wait && !find(step)) { waitFor(step); return; }
    draw();
  }
  function waitFor(step) {   // màn đang tải dữ liệu từ Sheet: chờ phần tử xuất hiện (tối đa ~2,5 giây)
    var a = act; a.pop.classList.add('wait'); a.pop.innerHTML = ''; a.pop.appendChild(el('p', { class: 'tour-wait', text: 'Đang tải…' })); place(true);
    (function poll() {
      if (act !== a) return;
      if (find(step) || ++a.tries > 25) { a.pop.classList.remove('wait'); draw(); return; }
      a.timer = global.setTimeout(poll, 100);
    })();
  }
  function draw() {
    var a = act, t = a.t, i = a.i, n = t.steps.length, step = t.steps[i], first = i === 0, last = i === n - 1;
    var dots = el('div', { class: 'tour-dots', 'aria-hidden': 'true' });
    for (var k = 0; k < n; k++) dots.appendChild(el('span', { class: k === i ? 'on' : (k < i ? 'done' : '') }));
    var back = el('button', { class: 'btn ghost small', type: 'button', id: 'tour-back', text: step.welcome && a.auto ? 'Để sau' : 'Trước', disabled: first && !(step.welcome && a.auto) ? true : null,
      onclick: function () { if (first) { close(); } else go(i - 1); } });
    var next = el('button', { class: 'btn primary small', type: 'button', id: 'tour-next', text: step.welcome ? 'Bắt đầu' : (last ? 'Xong' : 'Tiếp'), onclick: function () { go(i + 1); } });
    a.pop.innerHTML = '';
    a.pop.appendChild(el('div', { class: 'tour-top' }, [el('span', { class: 'tour-count', text: 'Bước ' + (i + 1) + ' / ' + n }),
      el('button', { class: 'tour-x', type: 'button', id: 'tour-skip', 'aria-label': 'Đóng hướng dẫn', text: 'Bỏ qua ✕', onclick: close })]));
    a.pop.appendChild(el('h2', { id: 'tour-title', text: step.title }));
    a.pop.appendChild(el('p', { class: 'tour-text', text: step.text }));
    a.pop.appendChild(dots);
    a.pop.appendChild(el('div', { class: 'tour-btns' }, [back, next]));
    place();
    try { next.focus({ preventScroll: true }); } catch (e) { next.focus(); }
  }
  function place(noTarget) {
    var a = act; if (!a) return;
    var step = a.t.steps[a.i], tg = noTarget ? null : find(step), pop = a.pop, hole = a.hole, vw = global.innerWidth, vh = global.innerHeight, PAD = 8, GAP = 16;
    if (tg) {
      var r0 = tg.getBoundingClientRect();
      if (r0.top < 8 || r0.bottom > vh - 8) { try { tg.scrollIntoView({ block: r0.height > vh * 0.7 ? 'start' : 'center', inline: 'nearest' }); } catch (e) { tg.scrollIntoView(); } }
    }
    var r = tg ? tg.getBoundingClientRect() : null;
    a.shield.classList.toggle('dim', !tg);
    if (r) {
      var L = Math.max(4, r.left - PAD), Tp = Math.max(4, r.top - PAD), W = Math.min(vw - 8, r.right + PAD) - L, H = Math.min(vh - 4, r.bottom + PAD) - Tp;
      hole.style.cssText = 'display:block;left:' + L + 'px;top:' + Tp + 'px;width:' + W + 'px;height:' + H + 'px';
    } else hole.style.display = 'none';
    pop.removeAttribute('data-side'); pop.style.removeProperty('--ay');
    if (mobile()) { pop.style.cssText = 'left:10px;right:10px;bottom:76px;top:auto;width:auto'; return; }
    var pw = Math.min(360, vw - 24); pop.style.cssText = 'width:' + pw + 'px;left:0;top:0;visibility:hidden';
    var ph = pop.offsetHeight, x, y, side = '';
    if (!r) { x = (vw - pw) / 2; y = Math.max(12, (vh - ph) / 2); }
    else if (vw - r.right - PAD - GAP - 12 >= pw) { side = 'right'; x = r.right + PAD + GAP; y = r.top + r.height / 2 - 60; }
    else if (r.left - PAD - GAP - 12 >= pw) { side = 'left'; x = r.left - PAD - GAP - pw; y = r.top + r.height / 2 - 60; }
    else if (vh - r.bottom - PAD - GAP - 12 >= ph) { side = 'below'; x = r.left + r.width / 2 - pw / 2; y = r.bottom + PAD + GAP; }
    else if (r.top - PAD - GAP - 12 >= ph) { side = 'above'; x = r.left + r.width / 2 - pw / 2; y = r.top - PAD - GAP - ph; }
    else { x = (vw - pw) / 2; y = Math.max(12, vh - ph - 16); }   // đích quá lớn: hộp nằm sát đáy, đè lên đích
    x = Math.max(12, Math.min(vw - pw - 12, x)); y = Math.max(12, Math.min(vh - ph - 12, y));
    pop.style.cssText = 'width:' + pw + 'px;left:' + Math.round(x) + 'px;top:' + Math.round(y) + 'px';
    if (side === 'right' || side === 'left') { pop.setAttribute('data-side', side); pop.style.setProperty('--ay', Math.round(Math.max(26, Math.min(ph - 26, r.top + r.height / 2 - y))) + 'px'); }
  }

  /* ---------- nút "Hướng dẫn" + menu chủ đề ---------- */
  var menuEl = null;
  function closeMenu() { if (!menuEl) return; menuEl.remove(); menuEl = null; document.removeEventListener('mousedown', outside, true); document.removeEventListener('keydown', menuKey, true); var b = document.querySelector('.tour-hbtn'); if (b) { b.setAttribute('aria-expanded', 'false'); } }
  function outside(e) { if (menuEl && !menuEl.contains(e.target) && !(e.target.closest && e.target.closest('.tour-hbtn'))) closeMenu(); }
  function menuKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); var b = document.querySelector('.tour-hbtn'); closeMenu(); if (b) b.focus(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      var its = [].slice.call(menuEl.querySelectorAll('button')), k = its.indexOf(document.activeElement); e.preventDefault();
      its[(k + (e.key === 'ArrowDown' ? 1 : -1) + its.length) % its.length].focus();
    }
  }
  function openMenu(btn) {
    if (menuEl) { closeMenu(); return; }
    var cur = T.topicOfKey(V.App.routeKey), curT = topic(cur) || topic('overview');
    function item(t, isCur) {
      var isNew = !T.seen(t.id);
      return el('button', { class: 'tour-mi' + (isCur ? ' cur' : ''), type: 'button', role: 'menuitem', 'data-topic': t.id, onclick: function () { closeMenu(); T.start(t.id); } }, [
        el('span', { class: 'tour-mt' }, [el('b', { text: isCur ? 'Hướng dẫn màn này' : t.title }), el('small', { text: (isCur ? t.title + ' · ' : '') + t.steps.length + ' bước' })]),
        isNew && !isCur ? el('span', { class: 'tour-new', text: 'mới' }) : null]);
    }
    menuEl = el('div', { class: 'tour-menu', role: 'menu', 'aria-label': 'Cần hướng dẫn gì?' }, [el('div', { class: 'tour-mh', text: 'Cần hướng dẫn gì?' }), item(curT, true), el('div', { class: 'tour-sep' })]
      .concat(TOPICS.filter(function (t) { return t.id !== curT.id; }).map(function (t) { return item(t, false); }))
      .concat([el('p', { class: 'tour-mnote', text: 'Chọn chủ đề ở màn khác, hệ thống tự chuyển sang màn đó rồi chạy hướng dẫn.' })]));
    (btn.parentNode || document.body).appendChild(menuEl);
    btn.setAttribute('aria-expanded', 'true');
    document.addEventListener('mousedown', outside, true); document.addEventListener('keydown', menuKey, true);
    var f = menuEl.querySelector('button'); if (f) f.focus();
  }
  var ICON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.2 1-1.2 1.8M12 17h.01"/></svg>';
  function buildBtn() {
    var cur = T.topicOfKey(V.App.routeKey), fresh = !T.seen(cur);
    var b = el('button', { class: 'tour-hbtn', type: 'button', id: 'tour-btn', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-label': 'Hướng dẫn' + (fresh ? ' (chưa xem hướng dẫn màn này)' : ''), onclick: function () { openMenu(b); } });
    b.innerHTML = ICON + '<span class="tour-hl">Hướng dẫn</span>';
    if (fresh) b.appendChild(el('span', { class: 'tour-dot', 'aria-hidden': 'true' }));
    return b;
  }
  function refreshUi() { var old = document.querySelector('.tour-hbtn'); if (old && old.parentNode) { var nb = buildBtn(); old.parentNode.replaceChild(nb, old); } }

  /* gắn nút vào tiêu đề của màn giáo viên đang mở (màn có thể vẽ lại, nên có bộ theo dõi) */
  T.attach = function () {
    var u = V.App.user; if (!u || !u.teacher || !/^teacher-/.test(V.App.routeKey || '')) return;
    var appEl = document.querySelector('#app'), h1 = appEl && appEl.querySelector('h1'); if (!h1) return;
    var host = h1.parentNode; if (host.querySelector('.tour-hbtn')) return;
    host.classList.add('tour-host'); host.appendChild(buildBtn());
  };
  var obs = null;
  T.onRoute = function () {
    var u = V.App.user; if (!u || !u.teacher) return;
    closeMenu();
    if (!obs && global.MutationObserver) { obs = new MutationObserver(function () { T.attach(); }); obs.observe(document.querySelector('#app'), { childList: true }); }
    T.attach();
    // tự chạy bản tổng quan đúng một lần cho mỗi giáo viên trên mỗi trình duyệt
    var s = load();
    if (!s.auto && /^teacher-/.test(V.App.routeKey || '') && !/[?&](debug|notour)=1/.test(location.search) && !act) {
      s.auto = true; save(s);
      global.setTimeout(function () { if (!act && V.App.user === u) T.start('overview', { auto: true }); }, 500);
    }
  };
})(window);
