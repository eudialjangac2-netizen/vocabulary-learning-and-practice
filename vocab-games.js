/* ============================================================
   vocab-games.js — Hai trò chơi luyện nghe – chính tả:
   • Bóng bay (bub): audio đọc lặp một từ, bấm đúng bóng chứa từ đó
   • Chép từ (copyA / copyB): audio đọc lặp, học sinh gõ lại. Mức A: luôn thấy mẫu. Mức B: nhìn – nhớ – gõ (mẫu ẩn sau vài giây)
   Quy tắc chung: phải bấm "Sẵn sàng" trước mỗi mục · audio lặp đến khi nộp / bấm đúng · mục sai không làm lại ngay mà xếp lại sau 3–4 mục
   (tối đa 2 lần, rồi hiện đáp án) · điểm tính theo ĐÚNG NGAY LẦN ĐẦU (mức đạt 80%, chỉ làm lại từ sai — do vòng chạy chung xử lý).
   ============================================================ */
(function (global) {
  'use strict';
  var V = global.VOCAB, U = V.U, D = V.Data, Act = V.Act, el = U.el, esc = U.esc;
  function CFG() { return V.CONFIG; }
  function G() {
    var g = CFG().games || {};
    return { gapMs: g.gapMs || 1400, loopCap: g.loopCap || 8, hideWord: g.hideWord || [3000, 5000], bubbles: g.bubbles || 9, requeueMax: g.requeueMax == null ? 2 : g.requeueMax, sentences: g.sentences !== false };
  }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function clear(n) { n.innerHTML = ''; }
  function head(label, i, n) { return el('div', { class: 'qhead' }, [el('span', { text: label + ' · Mục ' + Math.min(i + 1, n) + '/' + n }), el('div', { class: 'bar' }, [el('i', { style: 'width:' + Math.round(i / n * 100) + '%' })])]); }

  /* ---------- vòng phát lặp ---------- */
  // play: () => Promise<bool>. Dừng bằng stop(); sau `loopCap` lần thì tạm dừng, hiện nút "Nghe tiếp" trong holder.
  function startLoop(ctx, play, holder) {
    var alive = true, n = 0, fails = 0, resume = null, g = G(), btn = null;
    var st = { stop: function () { alive = false; if (resume) resume(); V.Audio.stop(); }, silent: false };
    (async function () {
      while (alive && !ctx.aborted) {
        var ok = await play();
        if (!alive || ctx.aborted) break;
        if (ok) { fails = 0; n++; } else if (++fails >= ((CFG().listen && CFG().listen.failLimit) || 2)) { st.silent = true; if (holder) holder.appendChild(el('div', { class: 'dim small', text: '🔇 Máy không phát được âm thanh — hãy xem gợi ý trên màn hình.' })); break; }
        if (n >= g.loopCap) {
          await new Promise(function (r) {
            resume = r;
            btn = el('button', { class: 'btn ghost small', type: 'button', text: '▶ Nghe tiếp', onclick: function () { r(); } });
            if (holder) holder.appendChild(btn);
          });
          if (btn) { btn.remove(); btn = null; } resume = null; n = 0;
          if (!alive) break;
        }
        await sleep(g.gapMs);
      }
    })();
    return st;
  }

  /* ---------- hàng đợi: sai thì xếp lại sau 3–4 mục ---------- */
  async function runQueue(ctx, items, label, runItem) {
    var per = {}, queue = U.shuffle(items), total = items.length, done = 0, g = G();
    items.forEach(function (it) { if (!per[it.w.id]) per[it.w.id] = { wrong: 0, ok: true }; it.fails = 0; it.requeues = 0; });
    var first = true;
    while (queue.length && !ctx.aborted) {
      var it = queue.shift();
      await ready(ctx, label, done, total, first, it); first = false;
      if (ctx.aborted) break;
      var r = await runItem(it, done, total);
      if (ctx.aborted) break;
      if (r.ok) { done++; if (it.fails === 0) { /* đúng ngay lần đầu */ } else done += 0; continue; }
      per[it.w.id].wrong++; if (it.fails === 0) per[it.w.id].ok = false;
      it.fails++;
      if (it.requeues < g.requeueMax) {
        it.requeues++;
        var pos = queue.length >= 4 ? 3 + (U.rand() < 0.5 ? 1 : 0) : queue.length;
        queue.splice(pos, 0, it); total++;
      } else done++;
    }
    return per;
  }
  function ready(ctx, label, i, n, firstEver, it) {
    return new Promise(function (resolve) {
      clear(ctx.stage);
      var b = el('button', { class: 'btn primary big', type: 'button', id: 'game-ready', text: '▶ Sẵn sàng', onclick: function () { document.removeEventListener('keydown', onKey); resolve(); } });
      function onKey(e) { if (e.key === 'Enter') b.click(); }
      document.addEventListener('keydown', onKey);
      ctx.stage.appendChild(el('div', { class: 'q-card game-ready' }, [head(label, i, n),
        el('div', { class: 'qprompt' }, [
          el('p', { text: it && it.kind === 'sent' ? 'Mục tiếp theo là một CÂU.' : 'Chuẩn bị nghe và làm mục tiếp theo.' }),
          el('p', { class: 'dim small', text: 'Âm thanh sẽ tự đọc lặp lại cho đến khi bạn làm xong. Hãy đeo tai nghe hoặc tìm chỗ yên tĩnh trước khi bấm.' }),
          firstEver ? el('p', { class: 'dim small', text: 'Từ nào làm sai sẽ quay lại sau vài mục nữa — không phải làm lại ngay.' }) : null]), b]));
      b.focus();
    });
  }
  function playerFor(it) {
    return function () { return it.kind === 'sent' ? V.Audio.speak(it.text, { rate: CFG().audio.dictationRate }) : V.Audio.play(it.w, { rate: CFG().audio.dictationRate }); };
  }

  /* ============ Chép từ ============ */
  function stripMarks(s) { return String(s || '').replace(/\[\[([^\]@]+)(?:@[^\]]*)?\]\]/g, '$1'); }
  function norm(s) { return U.cleanAns ? U.cleanAns(s) : String(s).toLowerCase().trim(); }
  function normSent(s) { return String(s || '').toLowerCase().replace(/[’‘`]/g, "'").replace(/[“”]/g, '"').replace(/[.,!?;:"()]/g, ' ').replace(/\s+/g, ' ').trim(); }
  function copyItems(ctx) {
    var items = [];
    ctx.words.forEach(function (w) {
      items.push({ w: w, kind: 'word', text: w.word });
      if (G().sentences && w.type === 'core') { var ex = U.exList(w); if (ex.length) items.push({ w: w, kind: 'sent', text: stripMarks(ex[Math.floor(U.rand() * ex.length)]) }); }
    });
    return items;
  }
  function check(it, typed) {
    if (it.kind === 'sent') return normSent(typed) === normSent(it.text);
    return U.checkAnswer(typed, it.text, it.w) === 'ok';
  }
  function copyOne(ctx, it, i, n, hide) {
    return new Promise(function (resolve) {
      clear(ctx.stage);
      var sentence = it.kind === 'sent', g = G();
      var sample = el('div', { class: 'copy-sample' + (sentence ? ' sent' : ''), id: 'copy-sample', text: it.text });
      var note = el('div', { class: 'dim small', id: 'copy-note' });
      var input = sentence ? el('textarea', { rows: 3, class: 'dict-in copy-in' }) : el('input', { type: 'text', class: 'dict-in copy-in' });
      [['autocomplete', 'off'], ['autocapitalize', 'none'], ['autocorrect', 'off'], ['spellcheck', 'false'], ['aria-label', sentence ? 'Gõ lại câu' : 'Gõ lại từ']].forEach(function (a) { input.setAttribute(a[0], a[1]); });
      var submit = el('button', { class: 'btn primary', type: 'button', id: 'copy-submit', text: 'Nộp' });
      var fb = el('div', { class: 'fb', role: 'status' }), next = el('button', { class: 'btn primary', type: 'button', text: 'Tiếp tục →', hidden: true });
      var holder = el('div', { class: 'loop-holder' }), locked = false, timer = null;
      var loop = startLoop(ctx, playerFor(it), holder);
      function end(ok) { clearTimeout(timer); document.removeEventListener('keydown', onKey); loop.stop(); resolve({ ok: ok }); }
      function doSubmit() {
        if (locked) return; var v = input.value.trim(); if (!v || input.disabled) return;
        locked = true; loop.stop(); input.disabled = true; submit.hidden = true; sample.style.visibility = 'visible'; note.textContent = '';
        if (check(it, v)) { fb.className = 'fb good'; fb.textContent = '✓ Chính xác!'; setTimeout(function () { end(true); }, CFG().ui.advanceMs); return; }
        fb.className = 'fb bad';
        fb.innerHTML = '✗ Chưa đúng.<div class="explain">Đáp án: <b>' + esc(it.text) + '</b><br>Bạn gõ: ' + esc(v) + (it.w.vi ? '<br><span class="vi">' + esc(it.w.vi) + '</span>' : '') + '</div>';
        next.hidden = false; next.focus(); next.onclick = function () { end(false); };
      }
      function onKey(e) { if (e.key === 'Enter' && !(sentence && e.shiftKey)) { e.preventDefault(); if (!locked) doSubmit(); else if (!next.hidden) next.click(); } }
      submit.onclick = doSubmit; document.addEventListener('keydown', onKey);
      var prompt = el('div', { class: 'qprompt' }, [
        el('div', { class: 'small', text: hide ? 'Nhìn kỹ rồi ghi nhớ — mẫu sẽ ẩn đi. Sau đó gõ lại.' : 'Nghe và gõ lại đúng như mẫu.' }),
        el('div', { class: 'dim small', text: sentence ? 'Không phân biệt chữ hoa/thường và dấu câu.' : 'Không phân biệt chữ hoa/thường; chấp nhận chính tả Anh/Mỹ.' }), sample, note, holder]);
      ctx.stage.appendChild(el('div', { class: 'q-card dict copy' }, [head(hide ? 'Chép từ · Mức B' : 'Chép từ · Mức A', i, n), prompt, input, submit, fb, next]));
      if (hide) {
        input.disabled = true; var ms = sentence ? Math.min(14000, Math.max(5000, 2500 + 700 * it.text.split(/\s+/).length)) : Math.min(g.hideWord[1], Math.max(g.hideWord[0], 2000 + 150 * it.text.length));
        var t0 = Date.now();
        (function tick() {
          if (locked) return;
          var rest = ms - (Date.now() - t0);
          if (rest > 0) { note.textContent = 'Mẫu ẩn sau ' + Math.ceil(rest / 1000) + ' giây…'; timer = setTimeout(tick, Math.min(250, rest)); }
          else { sample.style.visibility = 'hidden'; note.textContent = 'Mẫu đã ẩn — gõ lại từ trí nhớ.'; input.disabled = false; input.focus(); }
        })();
      } else input.focus();
    });
  }
  function copyLevel(hide) {
    return async function (ctx) {
      var items = copyItems(ctx);
      return runQueue(ctx, items, hide ? 'Chép từ · Mức B' : 'Chép từ · Mức A', function (it, i, n) { return copyOne(ctx, it, i, n, hide); });
    };
  }

  /* ============ Bóng bay ============ */
  function similar(a, b) {     // càng nhỏ càng giống
    var x = String(a).toLowerCase(), y = String(b).toLowerCase(), d = U.lev ? U.lev(x, y) : Math.abs(x.length - y.length);
    var pre = 0; while (pre < x.length && pre < y.length && x[pre] === y[pre]) pre++;
    return d - pre * 0.5 + Math.abs(x.length - y.length) * 0.3;
  }
  function pickBubbles(w, listWords, pool) {
    var n = G().bubbles, seen = {}; seen[w.word.toLowerCase()] = 1;
    var cand = [], mine = [], extra = [];
    listWords.forEach(function (o) { var k = o.word.toLowerCase(); if (!seen[k]) { seen[k] = 1; mine.push(o); } });
    function best(arr, m) { return U.shuffle(arr).sort(function (x, y) { return similar(w.word, x.word) - similar(w.word, y.word); }).slice(0, m); }
    cand = best(mine, Math.max(5, n - 1));
    if (cand.length < Math.max(5, n - 1)) {       // danh sách ngắn: bổ sung từ khác cùng chương trình
      pool.forEach(function (o) { var k = o.word.toLowerCase(); if (!seen[k] && (!o.readings || !w.readings || o.readings.some(function (r) { var a = D.readingsById[r], b = D.readingsById[w.readings[0]]; return a && b && a.program === b.program; }))) { seen[k] = 1; extra.push(o); } });
      cand = cand.concat(best(extra, Math.max(5, n - 1) - cand.length));
    }
    return U.shuffle([w].concat(cand));
  }
  function bubbleOne(ctx, it, i, n, listWords) {
    return new Promise(function (resolve) {
      clear(ctx.stage);
      var w = it.w, bubbles = pickBubbles(w, listWords, ctx.pool || D.words), wrongSet = {}, nWrong = 0, finished = false, still = !!ctx.stillBubbles;
      var holder = el('div', { class: 'loop-holder' }), loop = startLoop(ctx, playerFor(it), holder);
      var hint = el('div', { class: 'bubble-hint dim', id: 'bubble-hint' });
      var field = el('div', { class: 'bubble-field' + (still ? ' still' : ''), id: 'bubble-field' });
      var stillBtn = el('button', { class: 'btn ghost small', type: 'button', text: still ? '🌊 Cho bóng trôi' : '⏸ Bóng đứng yên', onclick: function () { still = !still; ctx.stillBubbles = still; field.classList.toggle('still', still); this.textContent = still ? '🌊 Cho bóng trôi' : '⏸ Bóng đứng yên'; } });
      function showHint() { hint.textContent = (loop.silent || nWrong >= 3) ? 'Gợi ý: nghĩa tiếng Việt — ' + (w.vi || '') : ''; }
      bubbles.forEach(function (b, k) {
        var node = el('button', { type: 'button', class: 'bubble', 'data-word': b.word, text: b.word, style: 'animation-delay:' + ((k * 0.37) % 2.4).toFixed(2) + 's;animation-duration:' + (3 + (k % 4) * 0.6).toFixed(1) + 's' });
        node.addEventListener('click', function () {
          if (finished) return;
          if (b.id === w.id) {
            finished = true; node.classList.add('pop'); loop.stop();
            hint.className = 'fb good'; hint.textContent = '✓ ' + w.word + ' — ' + (w.vi || '');
            setTimeout(function () { resolve({ ok: nWrong === 0 }); }, CFG().ui.advanceMs + 500);
          } else {
            node.classList.remove('wobble'); void node.offsetWidth; node.classList.add('wobble', 'bad');
            if (!wrongSet[b.id]) { wrongSet[b.id] = 1; nWrong++; }
            if (nWrong >= 2) { var c = field.querySelector('[data-word="' + w.word.replace(/"/g, '\\"') + '"]'); if (c) c.classList.add('glow'); }
            showHint();
          }
        });
        field.appendChild(node);
      });
      ctx.stage.appendChild(el('div', { class: 'q-card bubble-card' }, [head('Game bóng bay', i, n),
        el('div', { class: 'qprompt' }, [el('div', { class: 'small', text: 'Nghe từ được đọc, rồi bấm đúng bóng chứa từ đó.' }), holder, hint]),
        field, el('div', { class: 'row' }, [stillBtn])]));
      setTimeout(showHint, 2500);
    });
  }
  Act.bubble = async function (ctx) {
    var listWords = ctx.words0 || ctx.words;
    var items = ctx.words.map(function (w) { return { w: w, kind: 'word', text: w.word }; });
    return runQueue(ctx, items, 'Game bóng bay', function (it, i, n) { return bubbleOne(ctx, it, i, n, listWords); });
  };
  Act.copyA = copyLevel(false);
  Act.copyB = copyLevel(true);

  /* ---------- đăng ký cấp ---------- */
  Act.LEVELS.bub = { label: 'Nhận biết 3 · Game bóng bay: nghe và bấm đúng từ', short: 'Bóng bay', group: 1, fn: Act.bubble, optional: true, desc: 'Luyện nghe: từ được đọc lặp lại, bấm đúng bóng chứa từ đó. (Luyện thêm)' };
  Act.LEVELS.copyA = { label: 'Chép từ · Mức A: nghe và chép theo mẫu', short: 'Chép A', group: 1, fn: Act.copyA, optional: true, desc: 'Mẫu luôn hiện; nghe đọc lặp lại và gõ lại từ / câu mẫu. (Luyện thêm)' };
  Act.LEVELS.copyB = { label: 'Chép từ · Mức B: nhìn – nhớ – gõ', short: 'Chép B', group: 1, fn: Act.copyB, optional: true, desc: 'Mẫu hiện vài giây rồi ẩn; nghe và gõ lại từ trí nhớ. (Luyện thêm)' };
  ['reading', 'core', 'test'].forEach(function (k) {
    var o = Act.LEVEL_ORDER[k], i = o.indexOf('rec2');
    if (i >= 0 && o.indexOf('bub') < 0) o.splice(i + 1, 0, 'bub', 'copyA', 'copyB');
  });
})(window);
