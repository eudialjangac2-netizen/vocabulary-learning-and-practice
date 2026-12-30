/* ============================================================
   vocab-games.js — Các cấp nghe – chép – gõ (cơ chế "chơi"):
   • Chép cụm và câu (copy, buổi 1, core): chép cụm đáng học rồi câu chứa cụm; mẫu luôn hiện, âm thanh đọc MỘT lần
   • Nhận biết 2 · Nghe và viết (rec2, buổi 1): audio đọc lặp đến khi nộp; phải bấm "Sẵn sàng" trước mỗi mục;
     mục sai xếp lại sau 3–4 mục (tối đa 2 lần, rồi hiện đáp án)
   • Game bóng bay (bub, buổi 2, bắt buộc): audio đọc lặp, bóng chứa từ bay lên từng 1–2 quả, bấm đúng quả
   • Thông hiểu 3 · Nhìn nghĩa gõ từ (cmp3, buổi 2): từ core gõ từ nghĩa; từ topic sắp xếp lại chữ cái (có nghĩa Việt – Anh)
   Điểm tính theo ĐÚNG NGAY LẦN ĐẦU (mức đạt 80%, chỉ làm lại từ sai — do vòng chạy chung xử lý).
   ============================================================ */
(function (global) {
  'use strict';
  var V = global.VOCAB, U = V.U, D = V.Data, Act = V.Act, el = U.el, esc = U.esc;
  function CFG() { return V.CONFIG; }
  function G() {
    var g = CFG().games || {};
    return { gapMs: g.gapMs || 1400, loopCap: g.loopCap || 8, bubbles: g.bubbles || 8, requeueMax: g.requeueMax == null ? 2 : g.requeueMax,
      rise: g.rise || 3.6, spawnMs: g.spawnMs || 0, copyGiveUp: g.copyGiveUp || 3 };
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
        if (ok) { fails = 0; n++; } else if (++fails >= ((CFG().listen && CFG().listen.failLimit) || 2)) { st.silent = true; if (holder) holder.appendChild(el('div', { class: 'dim small' }, [V.ico('mute'), ' Máy không phát được âm thanh — hãy xem gợi ý trên màn hình.'])); break; }
        if (n >= g.loopCap) {
          await new Promise(function (r) {
            resume = r;
            btn = el('button', { class: 'btn ghost small', type: 'button', onclick: function () { r(); } }, [V.ico('play'), ' Nghe tiếp']);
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
  // o.readyEach === false: chỉ hỏi "Sẵn sàng" ở mục đầu tiên. ok của từ = cuối cùng làm đúng (đúng ngay lần đầu do vòng chạy chung tính qua wrong).
  async function runQueue(ctx, items, label, runItem, o) {
    o = o || {};
    var per = {}, queue = U.shuffle(items), total = items.length, done = 0, g = G();
    items.forEach(function (it) { if (!per[it.w.id]) per[it.w.id] = { wrong: 0, ok: true }; it.fails = 0; it.requeues = 0; });
    var first = true;
    while (queue.length && !ctx.aborted) {
      var it = queue.shift();
      if (o.readyEach !== false || first) await ready(ctx, label, done, total, first, it, o);
      first = false;
      if (ctx.aborted) break;
      var r = await runItem(it, done, total);
      if (ctx.aborted) break;
      if (r.ok) { done++; continue; }
      per[it.w.id].wrong++;
      it.fails++;
      if (it.requeues < g.requeueMax) {
        it.requeues++;
        var pos = queue.length >= 4 ? 3 + (U.rand() < 0.5 ? 1 : 0) : queue.length;
        queue.splice(pos, 0, it); total++;
      } else { per[it.w.id].ok = false; done++; }
    }
    return per;
  }
  function ready(ctx, label, i, n, firstEver, it, o) {
    return new Promise(function (resolve) {
      clear(ctx.stage);
      var b = el('button', { class: 'btn primary big', type: 'button', id: 'game-ready', onclick: function () { document.removeEventListener('keydown', onKey); resolve(); } }, [V.ico('play'), ' Sẵn sàng']);
      function onKey(e) { if (e.key === 'Enter') { e.preventDefault(); b.click(); } }
      document.addEventListener('keydown', onKey);
      ctx.stage.appendChild(el('div', { class: 'q-card game-ready' }, [head(label, i, n),
        el('div', { class: 'qprompt' }, [
          el('p', { text: (o && o.readyText) || 'Chuẩn bị nghe và làm mục tiếp theo.' }),
          el('p', { class: 'dim small', text: 'Âm thanh sẽ tự đọc lặp lại cho đến khi bạn làm xong. Hãy đeo tai nghe hoặc tìm chỗ yên tĩnh trước khi bấm.' }),
          firstEver ? el('p', { class: 'dim small', text: 'Từ nào làm sai sẽ quay lại sau vài mục nữa — không phải làm lại ngay.' }) : null]), b]));
      b.focus();
    });
  }
  function playerFor(it) {
    return function () { return it.kind === 'word' ? V.Audio.play(it.w, { rate: CFG().audio.dictationRate }) : V.Audio.speak(it.text, { rate: CFG().audio.dictationRate }); };
  }
  function silentHint(loop, holderEl, w) {
    setTimeout(function () { if (loop.silent && holderEl && holderEl.isConnected) holderEl.textContent = 'Gợi ý: nghĩa tiếng Việt — ' + (w.vi || ''); }, 2500);
  }

  /* ============ Nhận biết 2 · Nghe và viết (đọc lặp) ============ */
  function dictLoopOne(ctx, it, i, n) {
    return new Promise(function (resolve) {
      clear(ctx.stage);
      var w = it.w;
      if (V.debug) V.debug.dict = w;
      var input = el('input', { type: 'text', class: 'dict-in', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', 'aria-label': 'Gõ từ bạn nghe được', placeholder: V.state.showAnswers ? w.word : 'Gõ từ/cụm bạn nghe được' });
      var fb = el('div', { class: 'fb', role: 'status' }), hintEl = el('div', { class: 'dim small', id: 'silent-hint' });
      var check = el('button', { class: 'btn primary', type: 'button', text: 'Kiểm tra' });
      var next = el('button', { class: 'btn primary', type: 'button', text: 'Tiếp tục →', hidden: true });
      var holder = el('div', { class: 'loop-holder' }), loop = startLoop(ctx, playerFor(it), holder), locked = false;
      function end(ok) { document.removeEventListener('keydown', onKey); loop.stop(); resolve({ ok: ok }); }
      function submit() {
        if (locked) return;
        var v = input.value.trim(); if (!v) return;
        locked = true; loop.stop(); input.disabled = true; check.hidden = true;
        var r = U.checkAnswer(v, w.word, w);
        if (r === 'ok') { fb.className = 'fb good'; fb.textContent = '✓ Chính xác!'; setTimeout(function () { end(true); }, CFG().ui.advanceMs); return; }
        fb.className = 'fb bad';
        var msg = r === 'near' ? '≈ Gần đúng! Bạn sai 1 chữ cái.' : r === 'form' ? '≈ Đúng từ nhưng sai dạng từ.' : '✗ Chưa đúng.';
        fb.innerHTML = msg + '<div class="explain">Đáp án: <b>' + esc(w.word) + '</b> ' + esc(w.ipa || '') + '<br><span class="vi">' + esc(w.vi) + '</span><br><span class="dim small">Từ này sẽ quay lại sau vài mục nữa.</span></div>';
        next.hidden = false; next.focus(); next.onclick = function () { end(false); };
      }
      function onKey(e) { if (e.key === 'Enter') { e.preventDefault(); if (!locked) submit(); else if (!next.hidden) next.click(); } }   // preventDefault: không để cùng cú Enter đó kích hoạt luôn nút "Tiếp tục" vừa được focus
      check.onclick = submit; document.addEventListener('keydown', onKey);
      ctx.stage.appendChild(el('div', { class: 'q-card dict' }, [head('Nhận biết 2 · Nghe và viết', i, n),
        el('div', { class: 'qprompt' }, [el('div', { class: 'small', text: 'Nghe và gõ lại từ hoặc cụm từ bạn nghe được. Âm thanh tự đọc lặp lại cho đến khi bạn bấm Kiểm tra.' }),
          el('div', { class: 'small dim', text: 'Chấp nhận chính tả Anh/Mỹ; không phân biệt chữ hoa/thường.' }), holder, hintEl]),
        input, check, fb, next]));
      input.focus(); silentHint(loop, hintEl, w);
    });
  }
  Act.dictation = async function (ctx) {
    var items = ctx.words.map(function (w) { return { w: w, kind: 'word', text: w.word }; });
    return runQueue(ctx, items, 'Nhận biết 2 · Nghe và viết', function (it, i, n) { return dictLoopOne(ctx, it, i, n); }, { readyText: 'Chuẩn bị nghe và viết từ tiếp theo.' });
  };

  /* ============ Chép cụm và câu ============ */
  function marksHtml(s) {       // [[form]] → <b>form</b>
    var out = '', pos = 0, re = /\[\[([^\]@]+)(?:@[^\]]*)?\]\]/g, m;
    while ((m = re.exec(s))) { out += esc(s.slice(pos, m.index)) + '<b>' + esc(m[1]) + '</b>'; pos = m.index + m[0].length; }
    return out + esc(s.slice(pos));
  }
  function stripMarks(s) { return String(s || '').replace(/\[\[([^\]@]+)(?:@[^\]]*)?\]\]/g, '$1'); }
  function normSent(s) { return String(s || '').toLowerCase().replace(/[’‘`]/g, "'").replace(/[“”]/g, '"').replace(/[.,!?;:"()]/g, ' ').replace(/\s+/g, ' ').trim(); }
  // Kế hoạch chép của một từ: [cụm 1, (cụm 2,) câu …]. Câu của cụm 1 = ex_new; cụm 2 dùng chung câu đó nếu câu đã chứa cụm 2, ngược lại dùng ex_new2.
  U.copyPlan = function (w) {
    var out = [], s1 = w.exNew || '', s2 = w.exNew2 || '', c1 = (w.chunk || '').trim(), c2 = (w.chunk2 || '').trim();
    if (!s1) return out;
    function chunk(c, tag) { return { w: w, kind: 'chunk', text: c, html: esc(c), tag: tag }; }
    function sent(s) { return { w: w, kind: 'sent', text: stripMarks(s), html: marksHtml(s), tag: 'Câu' }; }
    if (!c1 && c2) { c1 = c2; c2 = ''; }
    if (c1) out.push(chunk(c1, c2 ? 'Cụm 1' : 'Cụm'));
    if (c1 && c2 && U.chunkHolds(s1, c2)) { out.push(chunk(c2, 'Cụm 2')); out.push(sent(s1)); }
    else {
      out.push(sent(s1));
      if (c2) { out.push(chunk(c2, 'Cụm 2')); if (s2) out.push(sent(s2)); }
    }
    return out;
  };
  // so sánh từng từ (giữ nguyên chữ hoa/thường và dấu câu để hiển thị); trả về HTML tô màu chỗ khác nhau
  function words(s) { return String(s || '').trim().split(/\s+/).filter(Boolean); }
  function key(t) { return normSent(t); }
  function diffHtml(typed, expected) {
    var T = words(typed), E = words(expected), tbl = [], i, j;
    for (i = 0; i <= T.length; i++) { tbl.push([]); for (j = 0; j <= E.length; j++) tbl[i].push(0); }
    for (i = T.length - 1; i >= 0; i--) for (j = E.length - 1; j >= 0; j--)
      tbl[i][j] = key(T[i]) === key(E[j]) ? tbl[i + 1][j + 1] + 1 : Math.max(tbl[i + 1][j], tbl[i][j + 1]);
    var tOut = [], eOut = [];
    i = 0; j = 0;
    while (i < T.length && j < E.length) {
      if (key(T[i]) === key(E[j])) { tOut.push(esc(T[i])); eOut.push(esc(E[j])); i++; j++; }
      else if (tbl[i + 1][j] >= tbl[i][j + 1]) { tOut.push('<s>' + esc(T[i]) + '</s>'); i++; }
      else { eOut.push('<mark>' + esc(E[j]) + '</mark>'); j++; }
    }
    while (i < T.length) { tOut.push('<s>' + esc(T[i++]) + '</s>'); }
    while (j < E.length) { eOut.push('<mark>' + esc(E[j++]) + '</mark>'); }
    return '<div class="diff">Mẫu: ' + eOut.join(' ') + '</div><div class="diff">Bạn gõ: ' + (tOut.join(' ') || '<i>(trống)</i>') + '</div>';
  }
  U.diffHtml = diffHtml;
  function copyOne(ctx, it, i, n) {
    return new Promise(function (resolve) {
      clear(ctx.stage);
      var w = it.w, sentence = it.kind === 'sent', wrong = 0, locked = false, g = G();
      var sample = el('div', { class: 'copy-sample' + (sentence ? ' sent' : ''), id: 'copy-sample', html: it.html });
      var input = sentence ? el('textarea', { rows: 2, class: 'dict-in copy-in' }) : el('input', { type: 'text', class: 'dict-in copy-in' });
      [['autocomplete', 'off'], ['autocapitalize', 'none'], ['autocorrect', 'off'], ['spellcheck', 'false'], ['aria-label', sentence ? 'Gõ lại câu' : 'Gõ lại cụm']].forEach(function (a) { input.setAttribute(a[0], a[1]); });
      var submit = el('button', { class: 'btn primary', type: 'button', id: 'copy-submit', text: 'Nộp' });
      var replay = el('button', { class: 'btn ghost small', type: 'button', id: 'copy-replay', onclick: function () { V.Audio.speak(it.text, { rate: CFG().audio.dictationRate }); input.focus(); } }, [V.ico('sound'), ' Nghe lại']);
      var fb = el('div', { class: 'fb', role: 'status' }), skip = el('button', { class: 'btn ghost small', type: 'button', id: 'copy-skip', text: 'Bỏ qua mục này →', hidden: true });
      function end(skipped) { document.removeEventListener('keydown', onKey); V.Audio.stop(); resolve({ wrong: wrong, skipped: !!skipped }); }
      function doSubmit() {
        if (locked) return; var v = input.value.trim(); if (!v) return;
        if (normSent(v) === normSent(it.text)) {
          locked = true; input.disabled = true; submit.hidden = true; replay.hidden = true;
          fb.className = 'fb good'; fb.textContent = '✓ Chính xác!'; setTimeout(function () { end(false); }, CFG().ui.advanceMs); return;
        }
        wrong++;
        fb.className = 'fb bad';
        fb.innerHTML = '✗ Chưa đúng — chỗ khác nhau được tô màu. Gõ lại nhé.<div class="explain">' + diffHtml(v, it.text) + '</div>';
        input.value = ''; input.focus();
        if (wrong >= g.copyGiveUp) skip.hidden = false;
      }
      function onKey(e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); doSubmit(); } }
      submit.onclick = doSubmit; skip.onclick = function () { locked = true; end(true); }; document.addEventListener('keydown', onKey);
      var prompt = el('div', { class: 'qprompt' }, [
        el('div', { class: 'copy-tag' }, [el('span', { class: 'chip chip-core', text: it.tag }), ' ', el('span', { class: 'dim small', text: w.word + (w.pos ? ' (' + w.pos + ')' : '') + ' — ' + (w.vi || '') })]),
        el('div', { class: 'small', text: sentence ? 'Chép lại cả câu (không phân biệt chữ hoa/thường và dấu câu):' : 'Chép lại cụm từ:' }), sample, el('div', { class: 'row' }, [replay])]);
      ctx.stage.appendChild(el('div', { class: 'q-card dict copy' }, [head('Chép cụm và câu', i, n), prompt, input, submit, fb, skip]));
      input.focus();
      V.Audio.speak(it.text, { rate: CFG().audio.dictationRate });      // đọc MỘT lần (có nút nghe lại)
    });
  }
  Act.copy = async function (ctx) {
    var per = {}, items = [];
    U.shuffle(ctx.words).forEach(function (w) { per[w.id] = { wrong: 0, ok: true }; U.copyPlan(w).forEach(function (it) { items.push(it); }); });
    for (var i = 0; i < items.length; i++) {
      if (ctx.aborted) break;
      var r = await copyOne(ctx, items[i], i, items.length), p = per[items[i].w.id];
      p.wrong += r.wrong; if (r.skipped) p.ok = false;
    }
    return per;
  };

  /* ============ Thông hiểu 3 · Nhìn nghĩa gõ từ (core) / sắp xếp chữ cái (topic) ============ */
  function scrambleWord(word) {
    return String(word).split(/(\s+|-)/).map(function (tok) {
      if (!/^[A-Za-z]{3,}$/.test(tok)) return tok;
      var a = tok.toLowerCase().split(''), out, tries = 0, uniq = {}; a.forEach(function (c) { uniq[c] = 1; });
      do { out = U.shuffle(a.slice()).join(''); tries++; } while (out === tok.toLowerCase() && tries < 40 && Object.keys(uniq).length > 1);
      return out;
    }).join('');
  }
  U.scramble = scrambleWord;
  function typeOne(ctx, w, i, n) {
    return new Promise(function (resolve) {
      clear(ctx.stage);
      var topic = w.type === 'topic';
      if (V.debug) V.debug.recall = w;
      var input = el('input', { type: 'text', class: 'dict-in', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', 'aria-label': 'Gõ từ tiếng Anh', placeholder: V.state.showAnswers ? w.word : 'Gõ từ/cụm tiếng Anh' });
      var fb = el('div', { class: 'fb', role: 'status' }), check = el('button', { class: 'btn primary', type: 'button', text: 'Kiểm tra' });
      var next = el('button', { class: 'btn primary', type: 'button', text: 'Tiếp tục →', hidden: true }), locked = false;
      function end(ok) { document.removeEventListener('keydown', onKey); resolve({ ok: ok }); }
      function submit() {
        if (locked) return; var v = input.value.trim(); if (!v) return;
        locked = true; input.disabled = true; check.hidden = true;
        var r = U.checkAnswer(v, w.word, w);
        if (r === 'ok') { fb.className = 'fb good'; fb.textContent = '✓ Chính xác!'; setTimeout(function () { end(true); }, CFG().ui.advanceMs); return; }
        var vk = Act.util.viKey;
        if (!topic && vk(w)) {   // từ khác trong bảng từ có CÙNG nghĩa Việt và loại từ cũng được chấp nhận
          var alt = D.words.filter(function (x) { return x.id !== w.id && vk(x) === vk(w) && (x.pos || '') === (w.pos || '') && U.checkAnswer(v, x.word, x) === 'ok'; })[0];
          if (alt) { fb.className = 'fb good'; fb.innerHTML = '✓ Đúng nghĩa! Từ cần nhớ ở bài này là <b>' + esc(w.word) + '</b> (<b>' + esc(alt.word) + '</b> cũng có cùng nghĩa trong bảng từ).'; setTimeout(function () { end(true); }, Math.max(CFG().ui.advanceMs, 1800)); return; }
        }
        fb.className = 'fb bad';
        var msg = r === 'near' ? '≈ Gần đúng! Bạn sai 1 chữ cái.' : r === 'form' ? '≈ Đúng từ nhưng sai dạng từ.' : '✗ Chưa đúng.';
        fb.innerHTML = msg + '<div class="explain">Đáp án: <b>' + esc(w.word) + '</b> ' + esc(w.ipa || '') + '<br><span class="vi">' + esc(w.vi) + '</span></div>';
        next.hidden = false; next.focus(); next.onclick = function () { end(false); };
      }
      function onKey(e) { if (e.key === 'Enter') { e.preventDefault(); if (!locked) submit(); else if (!next.hidden) next.click(); } }   // preventDefault: không để cùng cú Enter đó kích hoạt luôn nút "Tiếp tục" vừa được focus
      check.onclick = submit; document.addEventListener('keydown', onKey);
      var meaning = el('div', { class: 'recall-vi' }, [el('span', { class: 'vi', text: w.vi }), w.pos ? el('span', { class: 'pos', text: w.pos }) : null]);
      var enLine = w.en ? el('div', { class: 'small dim recall-en', text: 'Nghĩa tiếng Anh: ' + w.en }) : null;
      var prompt;
      if (topic) {
        var tiles = el('div', { class: 'scr-tiles', id: 'scr-tiles', 'aria-label': 'Các chữ cái bị xáo trộn' });
        scrambleWord(w.word).toUpperCase().split('').forEach(function (c) { tiles.appendChild(el('span', { class: /[A-Z]/.test(c) ? 'scr-l' : 'scr-gap', text: /\s/.test(c) ? '' : c })); });
        prompt = el('div', { class: 'qprompt' }, [el('div', { class: 'small', text: 'Sắp xếp các chữ cái thành từ đúng, rồi gõ từ đó:' }), tiles, meaning, enLine,
          el('div', { class: 'small dim', text: 'Không phân biệt chữ hoa/thường.' })]);
      } else {
        prompt = el('div', { class: 'qprompt' }, [el('div', { class: 'small', text: 'Nhìn nghĩa, gõ lại từ tiếng Anh:' }), meaning, enLine,
          el('div', { class: 'small dim', text: 'Không phân biệt chữ hoa/thường; chấp nhận chính tả Anh/Mỹ.' })]);
      }
      ctx.stage.appendChild(el('div', { class: 'q-card dict recall' }, [el('div', { class: 'qhead' }, [el('span', { text: (topic ? 'Sắp xếp chữ cái' : 'Nhìn nghĩa, gõ từ') + ' · Câu ' + (i + 1) + '/' + n }),
        el('div', { class: 'bar' }, [el('i', { style: 'width:' + Math.round(i / n * 100) + '%' })])]), prompt, input, check, fb, next]));
      input.focus();
    });
  }
  Act.cmp3 = async function (ctx) {
    var ws = U.shuffle(ctx.words), per = {};
    for (var i = 0; i < ws.length; i++) {
      if (ctx.aborted) break;
      var w = ws[i]; per[w.id] = { wrong: 0, ok: true };
      var r = await typeOne(ctx, w, i, ws.length);
      if (!r.ok) { per[w.id].wrong++; per[w.id].ok = false; }
    }
    return per;
  };

  /* ============ Bóng bay (Wordwall kiểu "quả bay") ============ */
  // Phía trên: âm thanh đọc lặp từ cần tìm. Bóng bay lên từng 1–2 quả, mỗi quả chứa một từ của bộ; bấm đúng quả chứa từ được đọc.
  // Bỏ lỡ bóng không phải lỗi (quả đúng sẽ bay lại); bấm sai = 1 lỗi và từ quay lại sau vài mục. Không có tim / game over.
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
    return [w].concat(cand);
  }
  var SPEEDS = { slow: ['Chậm', 1.35], mid: ['Vừa', 1], fast: ['Nhanh', 0.75] };
  /* Xếp bóng theo "túi": mỗi lượt gồm quả đúng + các từ nhiễu cố định của từ đó, xáo thành một lượt rồi bay lần lượt.
     Mọi từ xuất hiện số lần bằng nhau (không lộ đáp án qua tần suất), vị trí quả đúng ngẫu nhiên, cách nhau 2–7 quả,
     không có hai quả giống nhau liền kề. fixed = các từ nhiễu cố định của từ này. */
  function makeBag(target, fixed, rnd) {
    rnd = rnd || U.rand;
    var M = fixed.length + 1, bag = [], prev = -1, last = null;
    function ri(n) { return Math.floor(rnd() * n); }
    function shuf(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = ri(i + 1), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
    function refill() {
      var hi = prev < 0 ? Math.min(3, M - 1) : Math.min(M - 1, 2 + prev), lo = Math.min(prev === M - 1 ? 1 : 0, hi);
      var pn = lo + ri(hi - lo + 1), ds = shuf(fixed), j, t;
      if (last && ds.length > 1 && ds[0] === last && last !== target) { j = ds.findIndex(function (x) { return x !== last; }); t = ds[0]; ds[0] = ds[j]; ds[j] = t; }
      var r = ds.slice(); r.splice(pn, 0, target);
      if (pn !== 0 && last && r[0] === last) {
        j = r.findIndex(function (x, i) { return i > 0 && x !== last && x !== target; });
        if (j > 0) { t = r[0]; r[0] = r[j]; r[j] = t; }
      }
      prev = r.indexOf(target); bag = r;
    }
    return { next: function () { if (!bag.length) refill(); last = bag.shift(); return last; } };
  }
  Act.bubbleBag = makeBag;      // để kiểm thử
  function bubbleOne(ctx, it, i, n, listWords) {
    return new Promise(function (resolve) {
      clear(ctx.stage);
      var w = it.w, g = G(), cands = pickBubbles(w, listWords, ctx.pool || D.words), distract = cands.slice(1);
      var fixed = U.shuffle(distract).slice(0, 4), bag = makeBag(w, fixed);      // 4 từ nhiễu cố định, chọn ngẫu nhiên trong các từ giống nhất
      var wrongSet = {}, nWrong = 0, finished = false, lastLane = -1, timer = null;
      if (ctx.stillBubbles == null) ctx.stillBubbles = !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
      ctx.bubbleSpeed = ctx.bubbleSpeed || 'mid';
      var holder = el('div', { class: 'loop-holder' }), loop = startLoop(ctx, playerFor(it), holder);
      var hint = el('div', { class: 'bubble-hint dim', id: 'bubble-hint' });
      var field = el('div', { class: 'bubble-field', id: 'bubble-field' });
      var controls = el('div', { class: 'row bubble-ctl' });
      function dur() { return g.rise * SPEEDS[ctx.bubbleSpeed][1]; }
      function showHint() { hint.textContent = (loop.silent || nWrong >= 3) ? 'Gợi ý: nghĩa tiếng Việt — ' + (w.vi || '') : ''; }
      function clickBubble(b, node) {
        if (finished) return;
        if (b.id === w.id) {
          finished = true; clearTimeout(timer); node.classList.add('pop'); loop.stop();
          Array.prototype.forEach.call(field.querySelectorAll('.bubble'), function (x) { if (x !== node) x.disabled = true; });
          hint.className = 'fb good'; hint.textContent = '✓ Chính xác! ' + w.word + ' — ' + (w.vi || '');
          setTimeout(function () { resolve({ ok: nWrong === 0 }); }, CFG().ui.advanceMs + 500);
        } else {
          node.classList.remove('wobble'); void node.offsetWidth; node.classList.add('wobble', 'bad');
          if (!wrongSet[b.id]) { wrongSet[b.id] = 1; nWrong++; }
          showHint();
        }
      }
      function makeBubble(b) {
        var node = el('button', { type: 'button', class: 'bubble', 'data-word': b.word, 'data-id': b.id, text: b.word });
        node.addEventListener('click', function () { clickBubble(b, node); });
        return node;
      }
      function nextBubble() { return bag.next(); }
      function spawn() {
        if (finished || ctx.aborted || !field.isConnected) return;
        var b = nextBubble(), node = makeBubble(b), lane = Math.floor(U.rand() * 4);
        if (lane === lastLane) lane = (lane + 1 + Math.floor(U.rand() * 3)) % 4; lastLane = lane;
        var wrap = el('div', { class: 'bub-wrap', style: 'left:' + (6 + lane * 23) + '%;animation-duration:' + dur().toFixed(2) + 's' }, [node]);
        field.appendChild(wrap);
        setTimeout(function () { if (wrap.parentNode && !node.classList.contains('pop')) wrap.remove(); }, dur() * 1000 + 200);
        timer = setTimeout(spawn, g.spawnMs || Math.round(dur() * 1000 / 3));
      }
      function startField() {
        clearTimeout(timer); clear(field); bag = makeBag(w, fixed);
        field.className = 'bubble-field' + (ctx.stillBubbles ? ' still' : ' rising');
        if (ctx.stillBubbles) U.shuffle(cands).forEach(function (b) { field.appendChild(makeBubble(b)); });     // chế độ đứng yên: tất cả bóng nằm sẵn
        else timer = setTimeout(spawn, 250);
      }
      function drawControls() {
        clear(controls);
        controls.appendChild(el('button', { class: 'btn ghost small', type: 'button', id: 'bub-still', text: ctx.stillBubbles ? 'Cho bóng bay' : 'Bóng đứng yên', onclick: function () { ctx.stillBubbles = !ctx.stillBubbles; drawControls(); startField(); } }));
        if (!ctx.stillBubbles) Object.keys(SPEEDS).forEach(function (k) {
          controls.appendChild(el('button', { class: 'btn small ' + (ctx.bubbleSpeed === k ? 'primary' : 'ghost'), type: 'button', 'data-speed': k, text: SPEEDS[k][0], onclick: function () { ctx.bubbleSpeed = k; drawControls(); startField(); } }));
        });
      }
      ctx.stage.appendChild(el('div', { class: 'q-card bubble-card' }, [head('Game bóng bay', i, n),
        el('div', { class: 'qprompt' }, [el('div', { class: 'small', text: 'Nghe từ được đọc, rồi bấm đúng quả bóng chứa từ đó khi nó bay qua.' }), holder, hint]),
        field, controls]));
      drawControls(); startField();
      setTimeout(showHint, 2500);
    });
  }
  Act.bubble = async function (ctx) {
    var listWords = ctx.words0 || ctx.words;
    var items = ctx.words.map(function (w) { return { w: w, kind: 'word', text: w.word }; });
    return runQueue(ctx, items, 'Game bóng bay', function (it, i, n) { return bubbleOne(ctx, it, i, n, listWords); }, { readyEach: false, readyText: 'Bóng sẽ bay lên từng quả. Nghe từ được đọc và bấm đúng quả bóng chứa từ đó.' });
  };

  /* ---------- đăng ký cấp ---------- */
  Act.LEVELS.copy = { label: 'Chép cụm và câu · nghe và chép theo mẫu', short: 'Chép cụm/câu', group: 1, fn: Act.copy, coreOnly: true, desc: 'Chép lại cụm từ đáng học rồi câu chứa cụm (mẫu luôn hiện, âm thanh đọc một lần). Chú ý từ đi cùng từ nào.' };
  Act.LEVELS.rec2.fn = Act.dictation;
  Act.LEVELS.rec2.desc = 'Nghe từ/cụm (âm thanh đọc lặp lại cho đến khi bạn nộp) rồi viết lại. Từ sai quay lại sau vài mục.';
  Act.LEVELS.bub = { label: 'Nhận biết 3 · Game bóng bay: nghe và bấm đúng từ', short: 'Bóng bay', group: 2, fn: Act.bubble, desc: 'Ôn lại tất cả các từ: nghe từ được đọc, bấm đúng quả bóng chứa từ đó khi nó bay lên.' };
  Act.LEVELS.cmp3 = { label: 'Thông hiểu 3 · Nhìn nghĩa, gõ từ', short: 'Thông hiểu 3', group: 2, fn: Act.cmp3, desc: 'Từ core: nhìn nghĩa rồi gõ lại từ. Từ topic: sắp xếp các chữ cái bị xáo (có nghĩa Việt – Anh) rồi gõ từ.' };
  Act.util.scrambleWord = scrambleWord;
})(window);
