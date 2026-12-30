/* ============================================================
   vocab-activities.js — Các hoạt động học (đúng quy trình trong đặc tả)
   1 Flashcard (+ kiểm tra nhanh)   2 Nhận biết (dò từ / nghe viết)
   3 Thông hiểu (trắc nghiệm 2 chiều / ghép cuốn chiếu)
   4 Vận dụng (điền câu / đoạn MCQ / chọn từ cho sẵn / cloze)   5 Ôn cách quãng
   Mỗi hoạt động nhận ctx và trả về { [mãTừ]: {wrong, ok} }
   ============================================================ */
(function (global) {
  'use strict';
  var V = global.VOCAB, U = V.U, D = V.Data, S = V.Store;
  var el = U.el, esc = U.esc;
  function CFG() { return V.CONFIG; }
  var Act = V.Act = {};
  V.state = V.state || { showAnswers: false };

  /* ---------------- phần dùng chung ---------------- */
  function clear(n) { n.innerHTML = ''; }
  function chipOf(w) { return el('span', { class: 'chip ' + (w.type === 'core' ? 'chip-core' : 'chip-topic'), text: w.type === 'core' ? '● Core' : '◆ Topic' }); }
  function bolden(sentence, w) {
    var ms = U.findMatches(sentence, w), out = '', pos = 0;
    ms.forEach(function (m) { out += esc(sentence.slice(pos, m.start)) + '<b>' + esc(sentence.slice(m.start, m.end)) + '</b>'; pos = m.end; });
    return out + esc(sentence.slice(pos));
  }
  function message(ctx, html, btn) {
    return new Promise(function (res) {
      clear(ctx.stage);
      var b = el('button', { class: 'btn primary', type: 'button', text: btn || 'Tiếp tục', onclick: function () { res(); } });
      ctx.stage.appendChild(el('div', { class: 'panel msg' }, [el('div', { html: html }), b]));
      b.focus();
    });
  }
  function blankSpan() { return '<span class="blank-line">&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;</span>'; }
  function relScore(a, b) {
    var s = 0;
    if (a.posKey === b.posKey) s += 4;
    if (a.type === b.type) s += 1;
    if (a.topic === b.topic && a.topic !== 'general') s += 2;
    if (a.readings.some(function (r) { return b.readings.indexOf(r) >= 0; })) s += 2;
    return s + U.rand() * 1.5;
  }
  // xếp để không có 2 câu liền nhau cùng một từ
  function spreadOut(qs) {
    for (var i = 1; i < qs.length; i++) {
      if (qs[i].wid === qs[i - 1].wid) {
        for (var j = i + 1; j < qs.length; j++) if (qs[j].wid !== qs[i - 1].wid && (j + 1 >= qs.length || qs[j].wid !== qs[i].wid)) { var t = qs[i]; qs[i] = qs[j]; qs[j] = t; break; }
      }
    }
    return qs;
  }

  /* ---------------- đáp án nhiễu ---------------- */
  // Hai từ có CÙNG nghĩa tiếng Việt (bảng từ chưa phân biệt) không được cùng xuất hiện làm cặp/đáp án dễ gây hiểu nhầm
  function viKey(w) { return U.norm(w && w.vi || ''); }
  Act.util = Act.util || {}; Act.util.viKey = viKey;
  // chọn n TỪ nhiễu (chuỗi) cho câu "cho nghĩa chọn từ"
  function wordOptions(w, pool, n) {
    var out = [];
    U.shuffle(w.distractors || []).forEach(function (d) { if (out.length < n && d.toLowerCase() !== w.word.toLowerCase() && out.indexOf(d) < 0) out.push(d); });
    if (out.length < n) {
      pool.filter(function (x) { return x.id !== w.id && out.indexOf(x.word) < 0 && (!viKey(w) || viKey(x) !== viKey(w)); })
        .map(function (x) { return { x: x, s: relScore(w, x) }; }).sort(function (a, b) { return b.s - a.s; })
        .forEach(function (o) { if (out.length < n) out.push(o.x.word); });
    }
    return out;
  }
  // chọn n NGHĨA TIẾNG VIỆT nhiễu cho câu "cho từ chọn nghĩa"
  function meaningOptions(w, pool, n) {
    var out = [], seen = {}; seen[w.vi] = 1;
    function add(x) { if (out.length < n && x && x.vi && !seen[x.vi] && x.id !== w.id) { seen[x.vi] = 1; out.push(x.vi); } }
    U.shuffle(w.distractors || []).forEach(function (d) { add(D.findByForm(d.toLowerCase())); });
    pool.filter(function (x) { return x.id !== w.id; }).map(function (x) { return { x: x, s: relScore(w, x) }; })
      .sort(function (a, b) { return b.s - a.s; }).forEach(function (o) { add(o.x); });
    return out;
  }
  function explainHTML(w) {
    return '<b>' + esc(w.word) + '</b> ' + esc(w.ipa || '') + ' <i>(' + esc(w.pos || '') + ')</i><br>' + esc(w.en) + '<br><span class="vi">' + esc(w.vi) + '</span>';
  }
  function qM2W(w, pool) {   // cho nghĩa → chọn từ
    var dis = wordOptions(w, pool, 3);
    return {
      wid: w.id, kind: 'm2w',
      prompt: '<div class="small">Từ nào có nghĩa:</div><div class="big">“' + esc(w.en) + '”</div>',
      options: [{ text: w.word, correct: true }].concat(dis.map(function (d) { return { text: d }; })), explain: explainHTML(w)
    };
  }
  function qW2M(w, pool) {   // cho từ → chọn nghĩa
    var dis = meaningOptions(w, pool, 3);
    return {
      wid: w.id, kind: 'w2m',
      prompt: '<div class="small">Nghĩa của từ này là gì?</div><div class="big">' + esc(w.word) + ' <span class="pos">' + esc(w.pos || '') + '</span></div>',
      options: [{ text: w.vi, correct: true }].concat(dis.map(function (d) { return { text: d }; })), explain: explainHTML(w)
    };
  }
  // các lựa chọn dạng từ cho chỗ trống: [đáp án + tối đa 3 nhiễu cùng dạng]
  function formOptions(w, form, before) {
    var slot = U.slotOf(form, w), cap = /^[A-Z]/.test(form);
    function capIf(s) { return cap ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
    var opts = [form], low = [form.toLowerCase()], pool, m;
    if (slot == null) {   // dạng khác họ -s/-ed/-ing → hỏi chính các dạng của từ đó
      [w.word.toLowerCase(), U.formsOf(w, 's'), U.formsOf(w, 'ed'), U.formsOf(w, 'ing')].forEach(function (f) { if (low.indexOf(f) < 0 && opts.length < 4) { low.push(f); opts.push(capIf(f)); } });
      return opts.length >= 2 ? opts : null;
    }
    var article = (m = /\b(a|an)\s*$/i.exec(before || '')) ? m[1].toLowerCase() : null;
    function okArticle(s) { if (!article) return true; return (/^[aeiou]/i.test(s) ? 'an' : 'a') === article; }
    var cands = U.shuffle(w.distractors || []);
    pool = D.words.filter(function (x) { return x.id !== w.id && x.posKey === w.posKey && x.type === 'core'; });
    cands = cands.concat(U.shuffle(pool).map(function (x) { return x.word; }));
    cands.forEach(function (d) {
      if (opts.length >= 4) return;
      var entry = D.byId[d.toLowerCase()] || { word: d, pos: w.pos };
      var f = U.formLike(slot, { word: entry.word, pos: entry.pos || w.pos, forms: entry.forms });
      if (low.indexOf(f.toLowerCase()) >= 0 || f.toLowerCase() === form.toLowerCase()) return;
      if (!okArticle(f)) return;
      low.push(f.toLowerCase()); opts.push(capIf(f));
    });
    return opts.length >= 2 ? opts : null;
  }
  // k = chỉ số câu ví dụ MỚI (0,1,2); null = ngẫu nhiên; bỏ trống = câu đầu
  function qSentence(w, k) {
    var ex = U.exAt(w, k === undefined ? 0 : k);
    if (!ex) return null;
    var segs = U.parseGaps(ex, w.id), bl = null, i, before = '', html = '';
    for (i = 0; i < segs.length; i++) {
      if (segs[i].t === 'text') { html += esc(segs[i].s); if (!bl) before += segs[i].s; }
      else { if (!bl) bl = segs[i]; html += blankSpan(); }
    }
    if (!bl) return null;
    var opts = formOptions(w, bl.form, before);
    if (!opts) return null;
    return {
      wid: w.id, kind: 'sent',
      prompt: '<div class="small">Chọn từ thích hợp điền vào chỗ trống:</div><div class="sent">' + html + '</div>',
      options: opts.map(function (o, ix) { return ix === 0 ? { text: o, correct: true } : { text: o }; }),
      explain: '<b>' + esc(bl.form) + '</b> — ' + esc(w.en) + '<br><span class="vi">' + esc(w.vi) + '</span>'
    };
  }

  /* ============================================================
     TRẮC NGHIỆM (dùng chung)
     ============================================================ */
  function askOne(ctx, q, i, n, title) {
    return new Promise(function (resolve) {
      clear(ctx.stage);
      if (V.debug) V.debug.q = q;
      var opts = U.shuffle(q.options), locked = false, btns = [];
      var head = el('div', { class: 'qhead' }, [
        el('span', { text: (title ? title + ' · ' : '') + 'Câu ' + (i + 1) + '/' + n }),
        el('div', { class: 'bar' }, [el('i', { style: 'width:' + Math.round(i / n * 100) + '%' })])
      ]);
      var fb = el('div', { class: 'fb', role: 'status' });
      var next = el('button', { class: 'btn primary next', type: 'button', text: 'Tiếp tục →', hidden: true });
      function finish(right) { document.removeEventListener('keydown', onKey); resolve(right); }
      function choose(ix) {
        if (locked) return; locked = true;
        var right = !!opts[ix].correct;
        btns.forEach(function (b, j) { b.disabled = true; if (opts[j].correct) b.classList.add('right'); });
        if (right) {
          btns[ix].classList.add('picked');
          fb.className = 'fb good'; fb.textContent = '✓ Chính xác!';
          setTimeout(function () { finish(true); }, CFG().ui.advanceMs);
        } else {
          btns[ix].classList.add('wrong');
          fb.className = 'fb bad'; fb.innerHTML = '✗ Chưa đúng.<div class="explain">' + q.explain + '</div>';
          next.hidden = false; next.focus();
          next.onclick = function () { finish(false); };
        }
      }
      function onKey(e) {
        var k = e.key.toLowerCase();
        if (!locked) { var ix = '1234'.indexOf(k); if (ix < 0) ix = 'abcd'.indexOf(k); if (ix >= 0 && ix < opts.length && k.length === 1) { choose(ix); } }
        else if ((e.key === 'Enter' || e.key === ' ') && !next.hidden) { e.preventDefault(); next.click(); }
      }
      var list = el('div', { class: 'opts' });
      opts.forEach(function (o, ix) {
        var b = el('button', { class: 'opt' + (V.state.showAnswers && o.correct ? ' hint-right' : ''), type: 'button', onclick: function () { choose(ix); } },
          [el('span', { class: 'k', text: 'ABCD'.charAt(ix) }), el('span', { class: 't', text: o.text })]);
        btns.push(b); list.appendChild(b);
      });
      ctx.stage.appendChild(el('div', { class: 'q-card' }, [head, el('div', { class: 'qprompt', html: q.prompt }), list, fb, next]));
      document.addEventListener('keydown', onKey);
    });
  }
  async function runMCQ(ctx, qs, title) {
    var per = {};
    qs.forEach(function (q) { if (!per[q.wid]) per[q.wid] = { wrong: 0, ok: true }; });
    for (var i = 0; i < qs.length; i++) {
      if (ctx.aborted) break;
      var right = await askOne(ctx, qs[i], i, qs.length, title);
      if (!right) { per[qs[i].wid].wrong++; per[qs[i].wid].ok = false; }
    }
    return per;
  }

  /* ============================================================
     1. FLASHCARD (kiểu Quizlet)
     ============================================================ */
  // Thẻ chỉ có 2 mặt: mặt 1 = từ; mặt 2 = nghĩa. Mặt 2 gồm "nghĩa Anh + nghĩa Việt" hoặc "chỉ nghĩa Anh" (học sinh chỉnh được).
  var BACKS = { both: 'Nghĩa Anh + Việt', en: 'Chỉ nghĩa Anh' };
  function getBack() {
    var v = U.lsGet('vocab.cardBack');
    return BACKS[v] ? v : (BACKS[CFG().flashcard.back] ? CFG().flashcard.back : 'both');
  }
  function splitBatches(ws) {
    var c = CFG().flashcard, n = ws.length;
    if (n <= c.batchMax) return [ws];
    var k = Math.ceil(n / c.batchMax), base = Math.floor(n / k), extra = n % k, out = [], at = 0;   // chia đều: 22 từ → 8 + 7 + 7
    for (var i = 0; i < k; i++) { var sz = base + (i < extra ? 1 : 0); out.push(ws.slice(at, at + sz)); at += sz; }
    return out;
  }
  function runDeck(ctx, ws, o) {
    o = o || {};
    return new Promise(function (resolve) {
      var idx = 0, face = 0, seen = {}, plays = 0, tok = 0, gateOk = true, back = getBack(), need = CFG().flashcard.audioPlays;
      var w;
      function exFor(wd) { return D.exampleFor(wd, ctx.run && ctx.run.readingId); }
      function faceBody(f) {
        if (f === 0) return el('div', { class: 'face face-word' }, [
          el('div', { class: 'fw', text: w.word }), el('div', { class: 'ipa', text: w.ipa || '' }),
          el('div', { class: 'meta' }, [el('span', { class: 'pos', text: w.pos || '' }), chipOf(w)])]);
        var ex = exFor(w);
        return el('div', { class: 'face face-back' }, [
          el('div', { class: 'lab', text: 'Nghĩa tiếng Anh' }), el('div', { class: 'mean', text: w.en }),
          back === 'both' ? el('div', { class: 'lab vi-lab', text: 'Nghĩa tiếng Việt' }) : null, back === 'both' ? el('div', { class: 'mean vi', text: w.vi }) : null,
          ex ? el('div', { class: 'ex', html: '“' + bolden(ex, w) + '”' }) : null,
          (w.contrastNote || (w.contrast && w.contrast.length)) ? el('div', { class: 'contrast-note' }, [el('b', {}, [V.ico('scale'), ' Dễ nhầm với: ' + (w.contrast || []).join(', ')]), w.contrastNote ? el('div', { text: w.contrastNote }) : null]) : null,
          el('div', { class: 'meta' }, [el('span', { class: 'pos', text: w.pos || '' }), chipOf(w)])]);
      }
      function canNext() { return seen[1] && gateOk; }
      function checkGate() {
        if (!gateOk && (plays >= need || V.Audio.failures >= 3)) {
          gateOk = true;
          if (o.gate && plays >= need) { S.word(w.id).audioHeard = true; S.save(); }
        }
        refreshState();
      }
      function refreshState() {
        var st = U.$('.fc-state', ctx.stage); if (!st) return;
        st.innerHTML = '';
        [[0, 'Mặt từ'], [1, 'Mặt nghĩa']].forEach(function (f) { st.appendChild(el('span', { class: 'seen' + (seen[f[0]] ? ' on' : ''), text: (seen[f[0]] ? '✔ ' : '○ ') + f[1] })); });
        if (o.gate && !(S.peek(w.id) && S.peek(w.id).audioHeard && plays === 0) && V.Audio.available(w))
          st.appendChild(el('span', { class: 'seen' + (plays >= need ? ' on' : ''), }, [V.ico('sound'), ' Nghe ' + Math.min(plays, need) + '/' + need]));
        var ok = canNext();
        U.$$('.fc-actions .btn', ctx.stage).forEach(function (b) { b.disabled = !ok; });
      }
      async function autoPlay() {
        var my = ++tok, fails = 0;
        while (plays < need && my === tok && !ctx.aborted) {
          var ok = await V.Audio.play(w);
          if (my !== tok) return;
          if (ok) { plays++; refreshState(); if (plays >= need) break; await U.sleep(CFG().ui.audioGapMs); }
          else { fails++; if (fails >= 2) break; }
        }
        if (my === tok) checkGate();
      }
      function manualPlay() {
        var my = ++tok;
        V.Audio.play(w).then(function (ok) { if (my !== tok && !ok) return; if (ok) { plays++; } checkGate(); });
      }
      function draw() {
        clear(ctx.stage);
        var f = face % 2;
        seen[f] = true;
        var card = el('div', { class: 'fc-card flip-in', tabindex: '0', role: 'button', 'aria-label': 'Lật thẻ', onclick: flip }, [faceBody(f)]);
        var sel = el('select', { class: 'fc-back', 'aria-label': 'Nội dung mặt nghĩa', onchange: function () {
          back = this.value; U.lsSet('vocab.cardBack', back); draw(); refreshState();
        } }, Object.keys(BACKS).map(function (k) { return el('option', { value: k, selected: k === back, text: BACKS[k] }); }));
        var top = el('div', { class: 'fc-top' }, [
          el('span', { text: (o.label ? o.label + ' · ' : '') + 'Thẻ ' + (idx + 1) + '/' + ws.length }),
          el('label', { class: 'fc-ord' }, ['Mặt nghĩa: ', sel])]);
        var audioBtn = el('button', { class: 'btn ghost sound', type: 'button', onclick: manualPlay }, [V.ico('sound'), ' Nghe']);
        var known = el('button', { class: 'btn primary', type: 'button', disabled: true, text: '✔ Biết rồi', onclick: function () { next(false); } });
        var unsure = el('button', { class: 'btn warn', type: 'button', disabled: true, text: '? Chưa chắc', onclick: function () { next(true); } });
        ctx.stage.appendChild(el('div', { class: 'fc' }, [top, card,
          el('div', { class: 'fc-hint', text: 'Chạm vào thẻ để lật (cần xem cả mặt từ và mặt nghĩa)' }),
          el('div', { class: 'fc-state' }), el('div', { class: 'fc-audio' }, [audioBtn]),
          el('div', { class: 'fc-actions' }, [known, unsure])]));
        refreshState();
      }
      function flip() { face++; draw(); }
      function show() {
        w = ws[idx]; face = 0; seen = {}; plays = 0; tok++; V.Audio.stop();
        var heard = S.peek(w.id) && S.peek(w.id).audioHeard;
        gateOk = !o.gate || heard || !V.Audio.available(w);
        draw();
        if (!gateOk) autoPlay();
      }
      function next(isUnsure) {
        if (isUnsure) S.word(w.id).unsure++;
        S.save();
        idx++;
        if (idx >= ws.length || ctx.aborted) { tok++; V.Audio.stop(); resolve(); } else show();
      }
      show();
    });
  }
  function quickQs(ws, pool) {
    return spreadOut(U.shuffle(ws.map(function (w) { return U.rand() < 0.5 ? qM2W(w, pool) : qW2M(w, pool); })));
  }
  Act.flashcards = async function (ctx) {
    var per = {}, batches = splitBatches(ctx.words), bi, pending, round, res, wrongW;
    ctx.words.forEach(function (w) { per[w.id] = { wrong: 0, ok: true }; });
    for (bi = 0; bi < batches.length; bi++) {
      if (ctx.aborted) break;
      var label = 'Lượt ' + (bi + 1) + '/' + batches.length;
      await runDeck(ctx, batches[bi], { gate: true, label: label });
      pending = batches[bi]; round = 0;
      while (pending.length && !ctx.aborted) {
        res = await runMCQ(ctx, quickQs(pending, ctx.pool), 'Kiểm tra nhanh · ' + label);
        wrongW = pending.filter(function (w) { return res[w.id] && res[w.id].wrong > 0; });
        pending.forEach(function (w) { per[w.id].wrong += res[w.id] ? res[w.id].wrong : 0; });
        pending = wrongW; round++;
        if (pending.length) {
          await message(ctx, '<h3>Ôn lại ' + pending.length + ' từ chưa đúng</h3><p>Các từ này quay lại bộ thẻ, xem lại rồi kiểm tra tiếp.</p><p class="words">' + pending.map(function (w) { return esc(w.word); }).join(' · ') + '</p>', 'Xem lại thẻ');
          await runDeck(ctx, pending, { gate: false, label: 'Ôn lại từ sai' });
        }
      }
    }
    return per;
  };

  /* ============================================================
     2. NHẬN BIẾT
     ============================================================ */
  function appendTokens(parent, s) {
    s.split(/([A-Za-z]+)/).forEach(function (part) {
      if (!part) return;
      if (/^[A-Za-z]+$/.test(part)) parent.appendChild(el('span', { class: 'tok', text: part }));
      else parent.appendChild(document.createTextNode(part));
    });
  }
  function buildPara(text, hits) {
    var p = el('p', { class: 'passage-p' }), pos = 0;
    hits.forEach(function (h) {
      if (h.start > pos) appendTokens(p, text.slice(pos, h.start));
      var span = el('span', { class: 'hit', data: { w: h.w.id } });
      appendTokens(span, text.slice(h.start, h.end)); p.appendChild(span); pos = h.end;
    });
    if (pos < text.length) appendTokens(p, text.slice(pos));
    return p;
  }
  // Nhận biết cấp 1: các từ mục tiêu ĐÃ tô màu sẵn trong bài (core / topic khác màu, in đậm, gạch chân/ký hiệu cho người mù màu).
  // Hệ thống nêu ngẫu nhiên từng từ; học sinh tìm đúng từ đó trong số các từ đã tô màu. Từ xong được đánh dấu ✓.
  Act.findInText = async function (ctx) {
    var rd = ctx.run.reading, runWords = ctx.run.words, ws = U.shuffle(ctx.words), per = {}, cur = null, done = 0;
    var target = {}; ws.forEach(function (w) { target[w.id] = 1; per[w.id] = { wrong: 0, ok: true }; });
    var passage = el('article', { class: 'passage' }, [el('h3', { text: rd.title })]);
    (rd.text || []).forEach(function (t) { passage.appendChild(buildPara(t, U.paragraphHits(t, runWords))); });
    function hitsOf(id) { return U.$$('.hit[data-w="' + id + '"]', passage); }
    function markFound(w) { hitsOf(w.id).forEach(function (h) { h.classList.add('got'); }); }
    runWords.forEach(function (w) { hitsOf(w.id).forEach(function (h) { h.classList.add('lit', w.type); }); if (!target[w.id]) markFound(w); });
    var list = el('ul', { class: 'find-list' });
    var items = {};
    ws.forEach(function (w) { var li = el('li', { text: '○ ' + (w.type === 'core' ? '●' : '◆') + ' ?????' }); items[w.id] = li; list.appendChild(li); });
    var prompt = el('div', { class: 'find-prompt', text: 'Tìm từ này trong số các từ đã tô màu:' });
    var wordEl = el('div', { class: 'find-word' }), metaEl = el('div', { class: 'find-meta' }), countEl = el('div', { class: 'find-count' });
    var fbEl = el('div', { class: 'find-fb', role: 'status' });
    var soundBtn = el('button', { class: 'btn ghost small', type: 'button', onclick: function () { if (cur) V.Audio.play(cur.w); } }, [V.ico('sound'), ' Nghe']);
    var hintBtn = el('button', { class: 'btn ghost', type: 'button', onclick: function () {
      if (!cur) return; per[cur.w.id].wrong++; per[cur.w.id].ok = false; pulse(cur.w.id);
    } }, [V.ico('bulb'), ' Gợi ý (tính là sai)']);
    var legend = el('div', { class: 'legend' }, [
      el('span', { class: 'lg lg-core', text: '● Core: chữ xanh, đậm, gạch chân liền' }),
      el('span', { class: 'lg lg-topic', text: '◆ Topic: chữ cam, đậm, gạch chân lượn sóng' }),
      el('span', { class: 'lg lg-got', text: '✓ Từ đã xong: mờ đi' })]);
    var panel = el('aside', { class: 'find-panel' }, [prompt, wordEl, metaEl, soundBtn,
      el('div', { class: 'find-note', text: 'Từ trong bài có thể ở dạng khác (số nhiều, -ed, -ing, họ từ...). Chỉ bấm vào các từ đã tô màu.' }),
      fbEl, countEl, hintBtn, list, legend]);
    clear(ctx.stage);
    ctx.stage.appendChild(el('div', { class: 'find' }, [panel, passage]));
    function pulse(id) {
      var hs = hitsOf(id); if (!hs.length) return;
      hs.forEach(function (h) { h.classList.add('pulse'); setTimeout(function () { h.classList.remove('pulse'); }, 2400); });
      if (hs[0].scrollIntoView) hs[0].scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
    function miss(node, other) {
      if (!cur) return;
      per[cur.w.id].wrong++; per[cur.w.id].ok = false; cur.miss++;
      node.classList.add('miss'); setTimeout(function () { node.classList.remove('miss'); }, 450);
      fbEl.className = 'find-fb bad';
      fbEl.textContent = other ? 'Đó là “' + other.word + '”, chưa phải “' + cur.w.word + '”. Thử từ khác nhé.' : 'Thử lại nhé.';
      if (cur.miss === 3) pulse(cur.w.id);
    }
    passage.addEventListener('click', function (e) {
      if (!cur) return;
      var t = e.target.closest ? e.target : e.target.parentNode;
      var hit = t.closest('.hit');
      if (hit) {
        if (hit.classList.contains('got')) return;
        if (hit.dataset.w === cur.w.id) {
          var c = cur; cur = null; markFound(c.w);
          fbEl.className = 'find-fb good'; fbEl.textContent = '✓ ' + c.w.word + ' = ' + (c.w.vi || '');
          c.ok();
        } else miss(hit, D.byId[hit.dataset.w]);
      } else if (t.closest('.tok')) {        // chữ chưa tô màu: không phải lựa chọn, không tính sai
        fbEl.className = 'find-fb'; fbEl.textContent = 'Chỉ bấm vào các từ đã tô màu.';
      }
    });
    for (var i = 0; i < ws.length; i++) {
      if (ctx.aborted) break;
      var w = ws[i];
      if (!hitsOf(w.id).length) { items[w.id].textContent = '— ' + w.word + ' (không thấy trong bài)'; continue; }
      fbEl.className = 'find-fb'; fbEl.textContent = '';
      wordEl.textContent = w.word; metaEl.innerHTML = ''; metaEl.appendChild(el('span', { class: 'pos', text: w.pos || '' })); metaEl.appendChild(chipOf(w));
      countEl.textContent = 'Còn ' + (ws.length - i) + '/' + ws.length + ' từ';
      if (V.debug) V.debug.find = w;
      await new Promise(function (ok) { cur = { w: w, miss: 0, ok: ok }; });
      items[w.id].className = 'done ' + w.type; items[w.id].textContent = '✔ ' + (w.type === 'core' ? '●' : '◆') + ' ' + w.word;
      await U.sleep(Math.round(CFG().ui.advanceMs * 1.5));
    }
    cur = null; wordEl.textContent = 'Xong!'; metaEl.textContent = ''; countEl.textContent = 'Bạn đã tìm đủ các từ trong bài.';
    hintBtn.hidden = true; prompt.hidden = true; soundBtn.hidden = true; fbEl.textContent = '';
    await new Promise(function (r) {
      panel.insertBefore(el('button', { class: 'btn primary', type: 'button', text: 'Tiếp tục →', onclick: r }), list);
    });
    return per;
  };

  // Nhận biết 1 · Mức 2: hiện đủ và đọc đủ (bài ngắn: cả bài; bài rất dài: các đoạn có từ cần chọn), câu đang đọc được tô nền. Gặp từ trong bộ từ thì từ bị che thành ô trống:
  // học sinh phải NGHE và bấm đúng từ trong danh sách thì audio mới đọc tiếp.
  function sentRanges(t) {
    var out = [], re = /[^.!?]+[.!?]+["”’')\]]*\s*|[^.!?]+$/g, m;
    while ((m = re.exec(t))) { if (m[0].trim()) out.push([m.index, m.index + m[0].length]); }
    return out;
  }
  Act.listenFind = async function (ctx) {
    var rd = ctx.run.reading, runWords = ctx.run.words, ws = ctx.words, per = {}, target = {};
    ws.forEach(function (w) { target[w.id] = 1; per[w.id] = { wrong: 0, ok: true }; });
    var lc = CFG().listen || {}, silent = !V.Audio.speakOk(), fails = 0, replayTxt = '';
    var order = U.shuffle(ws.slice());
    var passage = el('article', { class: 'passage listen-passage' }, [el('h3', { text: rd.title })]);
    var note = el('div', { class: 'find-note', text: silent ? 'Thiết bị không phát được giọng đọc: hãy đọc thầm và chọn từ hợp nghĩa với ngữ cảnh.' : 'Nghe kỹ. Khi audio dừng ở ô trống, bấm từ bạn vừa nghe trong danh sách.' });
    var fbEl = el('div', { class: 'find-fb', role: 'status' }), statEl = el('div', { class: 'find-count' });
    var replayBtn = el('button', { class: 'btn ghost small', type: 'button', disabled: true, onclick: function () { if (replayTxt && !silent) V.Audio.speak(replayTxt); } }, [V.ico('sound'), ' Nghe lại']);
    var chips = el('div', { class: 'listen-list', role: 'group', 'aria-label': 'Danh sách từ' });
    var waiting = null;
    order.forEach(function (w) {
      chips.appendChild(el('button', { class: 'listen-chip ' + w.type, type: 'button', disabled: true, data: { w: w.id }, text: (w.type === 'core' ? '● ' : '◆ ') + w.word,
        onclick: function () { pick(w, this); } }));
    });
    var panel = el('aside', { class: 'find-panel' }, [el('div', { class: 'find-prompt', text: 'Nghe và chọn từ đúng:' }), chips, replayBtn, note, fbEl, statEl]);
    clear(ctx.stage);
    ctx.stage.appendChild(el('div', { class: 'find listen' }, [panel, passage]));
    function setChips(on) { U.$$('.listen-chip', chips).forEach(function (b) { b.disabled = !on; }); replayBtn.disabled = !on || silent; }
    function pick(w, node) {
      if (!waiting) return;
      if (w.id === waiting.w.id) { var wt = waiting; waiting = null; setChips(false); fbEl.className = 'find-fb good'; fbEl.textContent = '✓ ' + w.word + ' = ' + (w.vi || ''); wt.ok(); }
      else {
        per[waiting.w.id].wrong++; per[waiting.w.id].ok = false; waiting.miss++;
        node.classList.add('miss'); setTimeout(function () { node.classList.remove('miss'); }, 450);
        fbEl.className = 'find-fb bad'; fbEl.textContent = 'Chưa đúng. Nghe lại rồi chọn nhé.';
        if (waiting.miss >= 2 && !silent) V.Audio.speak(waiting.text);
      }
    }
    async function say(text) {
      if (!text.trim()) return;
      if (silent) { await U.sleep(Math.min(2500, 250 + text.length * 35)); return; }
      var ok = await V.Audio.speak(text);
      if (ctx.aborted) return;
      if (!ok) { fails++; if (fails >= (lc.failLimit || 2)) { silent = true; replayBtn.disabled = true; note.textContent = 'Không phát được âm thanh: hãy đọc thầm và chọn từ hợp nghĩa với ngữ cảnh.'; } }
    }
    var total = 0, got = 0, skippedGap = false;
    (rd.text || []).forEach(function (t) { U.paragraphHits(t, ws).forEach(function () { total++; }); });
    statEl.textContent = 'Từ cần chọn: 0/' + total;
    // Bài ngắn (HW, đoạn văn mới: ≤ listen.fullMaxWords từ): HIỆN ĐỦ cả bài ngay từ đầu (từ mục tiêu bị che thành ô trống) và ĐỌC ĐỦ từng câu, câu đang đọc được tô nền.
    // Bài rất dài (CW cũ ~1.700 từ): chỉ hiện và đọc các CÂU có từ cần chọn (chỗ bỏ hiện dấu "…") để học sinh không phải nghe cả bài.
    var srcWords = (rd.text || []).join(' ').split(/\s+/).filter(Boolean).length, fullMode = srcWords <= (lc.fullMaxWords || 450);
    function buildPara(pi) {
      var t = rd.text[pi], hits = U.paragraphHits(t, runWords), ps = el('p', { class: 'passage-p' }), sents = [];
      passage.appendChild(ps);
      if (skippedGap) { ps.appendChild(el('span', { class: 'lgap', text: '… ' })); skippedGap = false; }
      var gapS = false;
      sentRanges(t).forEach(function (rg) {
        var a0 = rg[0], b0 = rg[1], sp = el('span', { class: 'lsent' }), slots = [], pos = a0;
        var hs = hits.filter(function (h) { return h.start >= a0 && h.end <= b0; });
        if (!fullMode && !hs.some(function (h) { return !!target[h.w.id]; })) { gapS = true; return; }   // bài rất dài: bỏ câu không có từ mục tiêu
        if (gapS) { sp.appendChild(el('span', { class: 'lgap', text: '… ' })); gapS = false; }
        hs.forEach(function (h) {
          if (h.start > pos) appendTokens(sp, t.slice(pos, h.start));
          var isT = !!target[h.w.id], node = el('span', { class: 'hit ' + (isT ? 'lslot' : 'lit ' + h.w.type), data: { w: h.w.id } });
          if (isT) { node.textContent = '▢▢▢▢▢'; }   // độ dài cố định để không lộ độ dài từ
          else appendTokens(node, t.slice(h.start, h.end));
          sp.appendChild(node); slots.push({ h: h, node: node, isT: isT }); pos = h.end;
        });
        if (pos < b0) appendTokens(sp, t.slice(pos, b0));
        ps.appendChild(sp); sents.push({ sp: sp, slots: slots, a0: a0, b0: b0 });
      });
      return { t: t, hits: hits, ps: ps, sents: sents };
    }
    var built = [];
    if (fullMode) for (var bi = 0; bi < (rd.text || []).length; bi++) { if ((rd.text[bi] || '').trim()) built[bi] = buildPara(bi); }
    paras: for (var pi = 0; pi < (rd.text || []).length; pi++) {
      var t = rd.text[pi], hits = U.paragraphHits(t, runWords);
      if (!fullMode && !hits.some(function (h) { return !!target[h.w.id]; })) { skippedGap = true; continue; }
      var P = built[pi] || (fullMode ? null : buildPara(pi)); if (!P) continue;
      var ps = P.ps, sents = P.sents;
      for (var ri = 0; ri < sents.length; ri++) {
        if (ctx.aborted) break paras;
        var S = sents[ri], a0 = S.a0, b0 = S.b0, slots = S.slots, pos = a0;
        U.$$('.lsent.cur', ps).forEach(function (x) { x.classList.remove('cur'); });
        S.sp.classList.add('cur');
        if (S.sp.scrollIntoView) S.sp.scrollIntoView({ block: 'center', behavior: 'smooth' });
        for (var si = 0; si < slots.length; si++) {
          var sl = slots[si];
          await say(t.slice(pos, sl.h.start));
          if (ctx.aborted) break paras;
          if (sl.isT) {
            sl.node.classList.add('now'); var wtxt = t.slice(sl.h.start, sl.h.end);
            replayTxt = t.slice(Math.max(a0, sl.h.start - 60), sl.h.end).replace(/^\S*\s/, '');
            await say(wtxt);
            if (ctx.aborted) break paras;
            fbEl.className = 'find-fb'; fbEl.textContent = silent ? 'Chọn từ hợp nghĩa với chỗ trống.' : 'Bạn nghe được từ nào?';
            setChips(true);
            if (V.debug) V.debug.listen = { w: sl.h.w, text: wtxt };
            await new Promise(function (ok) { waiting = { w: sl.h.w, miss: 0, text: wtxt, ok: ok }; });
            if (V.debug) V.debug.listen = null;
            sl.node.className = 'hit lit got-now ' + sl.h.w.type; sl.node.textContent = ''; appendTokens(sl.node, wtxt);
            got++; statEl.textContent = 'Từ cần chọn: ' + got + '/' + total;
            await U.sleep(Math.round(CFG().ui.advanceMs * 0.6));
          }
          pos = sl.h.end;
        }
        await say(t.slice(pos, b0));
        await U.sleep(Math.round(CFG().ui.audioGapMs * 0.5));
      }
      U.$$('.lsent.cur', ps).forEach(function (x) { x.classList.remove('cur'); });
    }
    V.Audio.stop(); setChips(false); replayBtn.hidden = true;
    ws.forEach(function (w) { var any = U.$$('.hit[data-w="' + w.id + '"]', passage).length; if (!any) per[w.id].skipped = true; });
    fbEl.className = 'find-fb good'; fbEl.textContent = 'Xong! Bạn đã nghe hết các câu cần chọn.';
    await new Promise(function (r) { panel.appendChild(el('button', { class: 'btn primary', type: 'button', text: 'Tiếp tục →', onclick: r })); });
    return per;
  };

  // Nhận biết cấp 2: nghe rồi viết lại từ/cụm
  Act.dictation = async function (ctx) {
    var ws = U.shuffle(ctx.words), per = {};
    for (var i = 0; i < ws.length; i++) {
      if (ctx.aborted) break;
      var w = ws[i];
      per[w.id] = { wrong: 0, ok: true };
      var res = await dictOne(ctx, w, i, ws.length);
      if (!res.ok) { per[w.id].wrong++; per[w.id].ok = false; }
    }
    return per;
  };
  function dictOne(ctx, w, i, n, recall) {
    return new Promise(function (resolve) {
      clear(ctx.stage);
      if (V.debug) V.debug.dict = w;
      var input = el('input', { type: 'text', class: 'dict-in', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', 'aria-label': recall ? 'Gõ từ tiếng Anh' : 'Gõ từ bạn nghe được', placeholder: V.state.showAnswers ? w.word : (recall ? 'Gõ từ/cụm tiếng Anh' : 'Gõ từ/cụm bạn nghe được') });
      var fb = el('div', { class: 'fb', role: 'status' });
      var check = el('button', { class: 'btn primary', type: 'button', text: 'Kiểm tra' });
      var next = el('button', { class: 'btn primary', type: 'button', text: 'Tiếp tục →', hidden: true });
      var sound = el('button', { class: 'btn ghost sound big', type: 'button', onclick: function () { V.Audio.play(w, { rate: CFG().audio.dictationRate }); input.focus(); } }, [V.ico('sound'), ' Nghe']);
      var locked = false;
      function end(ok) { document.removeEventListener('keydown', onKey); resolve({ ok: ok }); }
      function submit() {
        if (locked) return;
        var v = input.value.trim(); if (!v) return;
        locked = true; input.disabled = true; check.hidden = true;
        var r = U.checkAnswer(v, w.word, w);
        if (r === 'ok') { fb.className = 'fb good'; fb.textContent = '✓ Chính xác!'; setTimeout(function () { end(true); }, CFG().ui.advanceMs); return; }
        if (recall && viKey(w)) {   // nhìn nghĩa gõ từ: từ khác trong bảng từ có CÙNG nghĩa Việt (và cùng loại từ) cũng được chấp nhận
          var alt = D.words.filter(function (x) { return x.id !== w.id && viKey(x) === viKey(w) && (x.pos || '') === (w.pos || '') && U.checkAnswer(v, x.word, x) === 'ok'; })[0];
          if (alt) { fb.className = 'fb good'; fb.innerHTML = '✓ Đúng nghĩa! Từ cần nhớ ở bài này là <b>' + esc(w.word) + '</b> (<b>' + esc(alt.word) + '</b> cũng có cùng nghĩa trong bảng từ).'; setTimeout(function () { end(true); }, Math.max(CFG().ui.advanceMs, 1800)); return; }
        }
        fb.className = 'fb bad';
        var msg = r === 'near' ? '≈ Gần đúng! Bạn sai 1 chữ cái.' : r === 'form' ? '≈ Đúng từ nhưng sai dạng từ.' : '✗ Chưa đúng.';
        fb.innerHTML = msg + '<div class="explain">Đáp án: <b>' + esc(w.word) + '</b> ' + esc(w.ipa || '') + '<br><span class="vi">' + esc(w.vi) + '</span></div>';
        next.hidden = false; next.focus(); next.onclick = function () { end(false); };
      }
      function onKey(e) { if (e.key === 'Enter') { e.preventDefault(); if (!locked) submit(); else if (!next.hidden) next.click(); } }
      check.onclick = submit;
      document.addEventListener('keydown', onKey);
      var head = el('div', { class: 'qhead' }, [el('span', { text: (recall ? 'Nhớ lại từ · Câu ' : 'Nghe và viết · Câu ') + (i + 1) + '/' + n }),
        el('div', { class: 'bar' }, [el('i', { style: 'width:' + Math.round(i / n * 100) + '%' })])]);
      var prompt = recall
        ? el('div', { class: 'qprompt' }, [el('div', { class: 'small', text: 'Nhìn nghĩa tiếng Việt, gõ lại từ tiếng Anh:' }),
            el('div', { class: 'recall-vi' }, [el('span', { class: 'vi', text: w.vi }), w.pos ? el('span', { class: 'pos', text: w.pos }) : null]),
            el('div', { class: 'small dim', text: 'Không phân biệt chữ hoa/thường; chấp nhận chính tả Anh/Mỹ.' })])
        : el('div', { class: 'qprompt' }, [el('div', { class: 'small', text: 'Nghe rồi viết lại từ hoặc cụm từ bạn nghe được (nghe được bao nhiêu lần tuỳ ý).' }),
            el('div', { class: 'small dim', text: 'Chấp nhận chính tả Anh/Mỹ; không phân biệt chữ hoa/thường.' }), sound]);
      ctx.stage.appendChild(el('div', { class: 'q-card dict' }, [head, prompt, input, check, fb, next]));
      input.focus();
      if (!recall) V.Audio.play(w, { rate: CFG().audio.dictationRate });
    });
  }

  /* ============================================================
     3. THÔNG HIỂU
     ============================================================ */
  // cấp 1: trắc nghiệm hai chiều
  Act.twoWayMCQ = async function (ctx) {
    var qs = [];
    ctx.words.forEach(function (w) { qs.push(qM2W(w, ctx.pool)); qs.push(qW2M(w, ctx.pool)); });
    return runMCQ(ctx, spreadOut(U.shuffle(qs)), 'Trắc nghiệm 2 chiều');
  };
  // cấp 2: ghép từ – nghĩa kiểu cuốn chiếu (luôn 5 cặp trên màn hình)
  Act.matching = async function (ctx) {
    var N = CFG().matching.pairsOnScreen, per = {}, queue = U.shuffle(ctx.words), total = ctx.words.length, matched = 0;
    ctx.words.forEach(function (w) { per[w.id] = { wrong: 0, ok: true }; });
    var colW = [], colM = [], sel = { w: null, m: null }, busy = false;
    var wrapW = el('div', { class: 'mt-col mt-words' }), wrapM = el('div', { class: 'mt-col mt-means' });
    var banner = el('div', { class: 'mt-banner', role: 'status' });
    var cnt = el('div', { class: 'qhead' });
    clear(ctx.stage);
    ctx.stage.appendChild(el('div', { class: 'q-card mt' }, [cnt,
      el('div', { class: 'small', text: 'Chọn một TỪ ở cột trái và NGHĨA ở cột phải để ghép. Đúng thì cặp biến mất và có cặp mới; sai thì hiện đáp án rồi từ đó quay lại ở vòng sau.' }),
      el('div', { class: 'mt-grid' }, [wrapW, wrapM]), banner]));
    function tile(kind, w) {
      var t = el('button', { class: 'mt-tile ' + kind, type: 'button', data: { wid: w.id }, onclick: function () { pick(kind, t, w); } },
        [kind === 'w' ? el('span', { class: 'tw', text: w.word }) : el('span', { class: 'tm', text: w.vi })]);
      if (kind === 'w') t.appendChild(el('span', { class: 'pos', text: w.pos || '' }));
      return t;
    }
    function updCnt() {
      cnt.innerHTML = '';
      cnt.appendChild(el('span', { text: 'Ghép từ – nghĩa · Đã ghép ' + matched + '/' + total }));
      cnt.appendChild(el('div', { class: 'bar' }, [el('i', { style: 'width:' + Math.round(matched / total * 100) + '%' })]));
    }
    function addPair(w, slotW, slotM) {
      var tw = tile('w', w), tm = tile('m', w);
      if (slotW != null) { colW[slotW] = tw; wrapW.replaceChild(tw, wrapW.children[slotW]); } else { colW.push(tw); wrapW.appendChild(tw); }
      if (slotM != null) {
        // Chống "luật vị trí": từ mới vào đúng ô vừa trống (cột trái giữ nguyên bố cục),
        // còn NGHĨA mới vào một ô NGẪU NHIÊN của cột phải (đều như nhau, kể cả hàng của từ mới,
        // để không tạo luật "không bao giờ cùng hàng"); ô đang nằm ở đó dời sang chỗ trống.
        var k = Math.floor(U.rand() * colM.length);
        if (k !== slotM) colM[slotM] = colM[k];
        colM[k] = tm;
        while (wrapM.firstChild) wrapM.removeChild(wrapM.firstChild);
        colM.forEach(function (t) { wrapM.appendChild(t); });
      } else { colM.push(tm); wrapM.appendChild(tm); }
    }
    function onScreenVi(skipM) {   // nghĩa Việt đang có trên màn hình (bỏ ô sắp được thay)
      var o = {}; colM.forEach(function (t, i) { var s = t && t.querySelector && t.querySelector('.tm'); if (i !== skipM && s && !t.classList.contains('ok')) o[U.norm(s.textContent)] = 1; }); return o;
    }
    function takeNext(skipM) {   // lấy từ kế tiếp trong hàng đợi, tránh trùng nghĩa Việt với cặp đang hiện
      var seenVi = onScreenVi(skipM), k = 0;
      for (var q = 0; q < queue.length; q++) if (!seenVi[viKey(queue[q])]) { k = q; break; }
      return queue.splice(k, 1)[0];
    }
    function refill(slotW, slotM) {
      if (queue.length) { addPair(takeNext(slotM), slotW, slotM); return true; }
      if (slotW != null) { wrapW.children[slotW].remove(); wrapM.children[slotM].remove(); colW.splice(slotW, 1); colM.splice(slotM, 1); }
      return false;
    }
    // vị trí ban đầu: bốc đủ N cặp rồi xáo riêng từng cột
    var first = [], firstVi = {};
    for (var qi = 0; first.length < N && qi < queue.length;) { var kk = viKey(queue[qi]); if (firstVi[kk]) { qi++; continue; } firstVi[kk] = 1; first.push(queue.splice(qi, 1)[0]); }
    while (first.length < N && queue.length) first.push(queue.shift());
    var orderW = U.shuffle(first), orderM = U.shuffle(first);
    orderW.forEach(function (w) { var t = tile('w', w); colW.push(t); wrapW.appendChild(t); });
    orderM.forEach(function (w) { var t = tile('m', w); colM.push(t); wrapM.appendChild(t); });
    updCnt();
    function unsel(kind) { var t = kind === 'w' ? sel.w : sel.m; if (t) t.classList.remove('sel'); if (kind === 'w') sel.w = null; else sel.m = null; }
    function pick(kind, t, w) {
      if (busy) return;
      if (kind === 'w') { if (sel.w === t) { unsel('w'); return; } unsel('w'); sel.w = t; }
      else { if (sel.m === t) { unsel('m'); return; } unsel('m'); sel.m = t; }
      t.classList.add('sel');
      if (sel.w && sel.m) evaluate();
    }
    var finish;
    var donePromise = new Promise(function (r) { finish = r; });
    function evaluate() {
      busy = true;
      var tw = sel.w, tm = sel.m, wid = tw.dataset.wid, mid = tm.dataset.wid;
      if (wid === mid || (viKey(D.byId[wid]) && viKey(D.byId[wid]) === viKey(D.byId[mid]))) {   // cùng nghĩa Việt: coi là đúng
        tw.classList.add('ok'); tm.classList.add('ok'); banner.textContent = '';
        setTimeout(function () {
          var sw = colW.indexOf(tw), sm = colM.indexOf(tm);
          sel.w = sel.m = null; matched++; refill(sw, sm); updCnt(); busy = false;
          if (matched >= total) finish();
        }, 380);
      } else {
        per[wid].wrong++; per[wid].ok = true;
        var w = D.byId[wid];
        tw.classList.add('bad'); tm.classList.add('bad');
        var right = colM.filter(function (t) { return t.dataset.wid === wid; })[0];
        if (right) right.classList.add('reveal');
        banner.innerHTML = '✗ <b>' + esc(w.word) + '</b> = ' + esc(w.vi) + ' <span class="dim">(từ này sẽ quay lại ở vòng sau)</span>';
        setTimeout(function () {
          var sw = colW.indexOf(tw), sm = colM.indexOf(right);
          var tmOther = tm !== right ? tm : null;
          if (tmOther) { tmOther.classList.remove('bad', 'sel'); }
          sel.w = sel.m = null;
          queue.push(w);
          refill(sw, sm); banner.textContent = ''; busy = false;
        }, 1900);
      }
    }
    await donePromise;
    return per;
  };

  /* ============================================================
     4. VẬN DỤNG  (câu / đoạn có chỗ trống)
     ============================================================ */
  // cấp 1: trắc nghiệm điền từ vào câu
  Act.sentenceMCQ = async function (ctx) {
    var qs = ctx.words.map(function (w) { return qSentence(w, 0); }).filter(Boolean);
    return runMCQ(ctx, U.shuffle(qs), 'Điền từ vào câu');
  };

  function sentenceBlocks(words, chunk, k) {
    var items = [];
    words.forEach(function (w) { var ex = U.exAt(w, k === undefined ? 0 : k); if (ex) items.push({ segs: U.parseGaps(ex, w.id) }); });
    items = U.shuffle(items);
    var out = [];
    for (var i = 0; i < items.length; i += chunk) out.push({ title: 'Câu ' + (i + 1) + '–' + Math.min(i + chunk, items.length), kind: 'sentences', items: items.slice(i, i + chunk) });
    return out;
  }
  /* Kế hoạch đoạn văn: mỗi cấp vận dụng (2, 3, 4) dùng đoạn văn RIÊNG, không trùng nhau.
     - Đoạn có "for": ["app3"] chỉ dùng cho cấp đó.
     - Đoạn chưa gắn nhãn được chia tham lam cho từng cấp sao cho phủ hết các từ core có chỗ trống.
     - Nếu thiếu đoạn để phủ hết từ, cấp đó mượn đoạn của cấp khác (ghi vào reused → cảnh báo cho giáo viên). */
  var PLAN_LV = ['app2', 'app3', 'app4'];
  function passagePlan(run) {
    var ap = ((run.reading && run.reading.apply) || []).map(function (b, i) {
      var f = b.for; if (typeof f === 'string') f = [f];
      var w = {}; U.parseGaps(b.text || '', null).forEach(function (s) { if (s.t === 'blank') w[s.wid] = 1; });
      return { i: i, title: b.title || 'Đoạn văn', text: b.text || '', only: Array.isArray(f) && f.length ? f : null, wids: w };
    });
    var all = {}; ap.forEach(function (p) { Object.keys(p.wids).forEach(function (k) { all[k] = 1; }); });
    var need = Object.keys(all), used = {}, plan = { reused: {}, missing: {} };
    PLAN_LV.forEach(function (lv) {
      var chosen = [], cov = {};
      function add(p) { chosen.push(p); Object.keys(p.wids).forEach(function (k) { cov[k] = 1; }); }
      function gain(p) { var g = 0; need.forEach(function (k) { if (p.wids[k] && !cov[k]) g++; }); return g; }
      function pick(pool) {
        for (;;) {
          var best = null, bg = 0;
          pool.forEach(function (p) { if (chosen.indexOf(p) >= 0) return; var g = gain(p); if (g > bg) { best = p; bg = g; } });
          if (!best) break; add(best);
        }
      }
      ap.forEach(function (p) { if (p.only && p.only.indexOf(lv) >= 0) add(p); });                 // đoạn gắn đúng cấp này
      pick(ap.filter(function (p) { return !p.only && !used[p.i]; }));                           // đoạn tự do chưa dùng ở cấp khác
      chosen.forEach(function (p) { used[p.i] = true; });
      var un = need.filter(function (k) { return !cov[k]; }), borrowed = [];
      if (un.length) {                                                                           // mượn đoạn cấp khác
        var before = chosen.length; pick(ap);
        borrowed = chosen.slice(before);
      }
      plan.reused[lv] = un.filter(function (k) { return cov[k]; });
      plan.missing[lv] = need.filter(function (k) { return !cov[k]; });
      plan[lv] = chosen.sort(function (x, y) { return x.i - y.i; });
    });
    return plan;
  }
  Act.passagePlan = passagePlan;
  function passageBlocks(run, key) {
    var plan = passagePlan(run), list = plan[key] || plan.app2;
    return list.map(function (p) { return { title: p.title, kind: 'passage', items: [{ segs: U.parseGaps(p.text, null) }] }; });
  }
  function activeBlanks(block, active) {
    var n = 0; block.items.forEach(function (it) { it.segs.forEach(function (s) { if (s.t === 'blank' && active[s.wid]) n++; }); });
    return n;
  }
  function makeCtl(mode, sg, w, before, bank, onBankChange) {
    var node, ctl = { wid: w.id, form: sg.form };
    function accepted(v) { var x = v.trim().toLowerCase(); return x === sg.form.toLowerCase() || sg.accept.some(function (a) { return a.toLowerCase() === x; }); }
    if (mode === 'cloze') {
      var inp = el('input', { type: 'text', class: 'gap-in', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', size: Math.max(8, sg.form.length + 2), placeholder: V.state.showAnswers ? sg.form : '' });
      var hint = (w.synonyms || []).slice(0, 2).join(' / ');
      node = el('span', { class: 'gap-wrap' }, [inp, hint ? el('span', { class: 'syn', text: '(≈ ' + hint + ')' }) : null]);
      ctl.filled = function () { return inp.value.trim() !== ''; };
      ctl.check = function () { return U.checkAnswer(inp.value, sg.form, w, sg.accept); };
      ctl.lock = function () { inp.disabled = true; };
      ctl.input = inp;
    } else {
      var opts = mode === 'bank' ? bank : U.shuffle(formOptions(w, sg.form, before) || [sg.form]);
      var sel = el('select', { class: 'gap-sel', onchange: function () { if (onBankChange) onBankChange(); ctl.onchange && ctl.onchange(); } },
        [el('option', { value: '', text: '— chọn —' })].concat(opts.map(function (o) { return el('option', { value: o, text: V.state.showAnswers && o.toLowerCase() === sg.form.toLowerCase() ? '✓ ' + o : o }); })));
      node = el('span', { class: 'gap-wrap' }, [sel]);
      ctl.sel = sel;
      ctl.filled = function () { return sel.value !== ''; };
      ctl.check = function () { return accepted(sel.value) ? 'ok' : 'bad'; };
      ctl.lock = function () { sel.disabled = true; };
    }
    ctl.node = node;
    ctl.mark = function (r) {
      node.classList.add(r === 'ok' ? 'g-ok' : 'g-bad');
      if (r !== 'ok') {
        var msg = r === 'near' ? 'gần đúng — ' : r === 'form' ? 'đúng từ, sai dạng — ' : '';
        node.appendChild(el('span', { class: 'gap-ans', text: ' → ' + msg + sg.form }));
      }
    };
    return ctl;
  }
  /* "Tìm và sửa lỗi": đoạn/câu đã điền sẵn từ, một số chỗ cố ý dùng SAI (sai từ hoặc sai dạng từ).
     Học sinh bấm vào từ cho là sai rồi chọn từ đúng; từ nào đúng thì để nguyên. */
  function planErrors(block, active) {
    var slots = [], before;
    block.items.forEach(function (it) {
      before = '';
      it.segs.forEach(function (sg) {
        if (sg.t === 'text') { before += sg.s; return; }
        if (active[sg.wid]) {
          var w = D.byId[sg.wid], opts = formOptions(w, sg.form, before) || [sg.form];
          var alts = opts.filter(function (o) { return o.toLowerCase() !== sg.form.toLowerCase(); });
          slots.push({ sg: sg, opts: opts, alts: alts, wrong: false });
        }
        before += sg.form;
      });
    });
    var cand = slots.filter(function (x) { return x.alts.length; });
    var k = Math.min(cand.length, slots.length >= 2 ? Math.max(1, Math.round(slots.length * 0.5)) : 1);
    U.shuffle(cand).slice(0, k).forEach(function (x) { x.wrong = true; x.shown = x.alts[Math.floor(U.rand() * x.alts.length)]; });
    var map = new Map(); slots.forEach(function (x) { map.set(x.sg, x); });
    return { map: map, nWrong: k };
  }
  function makeErrCtl(sg, w, slot, onChange) {
    var shown = slot.wrong ? slot.shown : sg.form, flagged = false;
    var chip = el('button', { type: 'button', class: 'err-chip', text: (V.state.showAnswers && slot.wrong ? '⚠ ' : '') + shown, title: 'Bấm nếu bạn cho rằng từ này dùng sai' });
    var others = U.shuffle(slot.opts.filter(function (o) { return o.toLowerCase() !== shown.toLowerCase(); }));
    var sel = el('select', { class: 'gap-sel err-sel', hidden: true, 'aria-label': 'Chọn từ đúng' },
      [el('option', { value: '', text: '— sửa thành —' })].concat(others.map(function (o) { return el('option', { value: o, text: V.state.showAnswers && o.toLowerCase() === sg.form.toLowerCase() ? '✓ ' + o : o }); })));
    var node = el('span', { class: 'err-wrap' }, [chip, sel]);
    var ctl = { wid: w.id, form: sg.form, node: node, wrongShown: slot.wrong };
    chip.onclick = function () { flagged = !flagged; chip.classList.toggle('flag', flagged); sel.hidden = !flagged; if (!flagged) sel.value = ''; onChange(); };
    sel.onchange = onChange;
    ctl.filled = function () { return !flagged || sel.value !== ''; };
    ctl.check = function () {
      if (slot.wrong) return flagged && sel.value.toLowerCase() === sg.form.toLowerCase() ? 'ok' : 'bad';
      return flagged ? 'bad' : 'ok';
    };
    ctl.lock = function () { chip.disabled = true; sel.disabled = true; };
    ctl.mark = function (r) {
      node.classList.add(r === 'ok' ? 'g-ok' : 'g-bad');
      if (r === 'ok') { if (slot.wrong) node.appendChild(el('span', { class: 'gap-ans', text: ' ✔ ' + sg.form })); return; }
      node.appendChild(el('span', { class: 'gap-ans', text: slot.wrong ? ' → từ đúng là: ' + sg.form : ' → từ này đã đúng, không cần sửa' }));
    };
    return ctl;
  }
  function gapBlock(ctx, block, mode, per, active, bi, bn) {
    return new Promise(function (resolve) {
      clear(ctx.stage);
      var ctls = [], answers = [];
      block.items.forEach(function (it) { it.segs.forEach(function (s) { if (s.t === 'blank' && active[s.wid]) answers.push(s.form); }); });
      var bank = null, bankEl = null;
      if (mode === 'bank') {
        var extra = [];
        U.shuffle(answers).forEach(function (a) {
          if (extra.length >= 2) return;
          block.items.forEach(function (it) { it.segs.forEach(function (s) {
            if (extra.length >= 2 || s.t !== 'blank' || s.form !== a || !active[s.wid]) return;
            var w = D.byId[s.wid], slot = U.slotOf(a, w), d = (w.distractors || [])[0];
            if (slot != null && d) { var entry = D.byId[d.toLowerCase()] || { word: d, pos: w.pos }; var f = U.formLike(slot, { word: entry.word, pos: entry.pos || w.pos, forms: entry.forms });
              if (answers.map(function (x) { return x.toLowerCase(); }).indexOf(f.toLowerCase()) < 0 && extra.indexOf(f) < 0) extra.push(f); }
          }); });
        });
        bank = answers.concat(extra).sort(function (a, b) { return a.toLowerCase() < b.toLowerCase() ? -1 : 1; });
        bankEl = el('div', { class: 'bank' }, bank.map(function (b) { return el('span', { class: 'bank-chip', data: { v: b }, text: b }); }));
      }
      function syncBank() {
        if (!bankEl) return;
        var used = {}; ctls.forEach(function (c) { if (c.sel && c.sel.value) used[c.sel.value] = (used[c.sel.value] || 0) + 1; });
        U.$$('.bank-chip', bankEl).forEach(function (ch) { ch.classList.toggle('used', !!used[ch.dataset.v]); });
        ctls.forEach(function (c) {
          if (!c.sel) return;
          U.$$('option', c.sel).forEach(function (o) { o.disabled = !!(o.value && used[o.value] && c.sel.value !== o.value); });
        });
      }
      var errPlan = mode === 'err' ? planErrors(block, active) : null;
      var listEl = block.kind === 'sentences' ? el('ol', { class: 'gap-list' }) : el('div', { class: 'gap-text' });
      block.items.forEach(function (it) {
        var holder = block.kind === 'sentences' ? el('li') : el('p'), before = '';
        it.segs.forEach(function (sg) {
          if (sg.t === 'text') { holder.appendChild(document.createTextNode(sg.s)); before += sg.s; return; }
          if (!active[sg.wid]) { holder.appendChild(el('b', { class: 'locked-ans', text: sg.form })); before += sg.form; return; }
          var c = mode === 'err' ? makeErrCtl(sg, D.byId[sg.wid], errPlan.map.get(sg), function () { refresh(); }) : makeCtl(mode, sg, D.byId[sg.wid], before, bank, syncBank);
          c.onchange = refresh; ctls.push(c); holder.appendChild(c.node); before += sg.form;
        });
        listEl.appendChild(holder);
      });
      var submit = el('button', { class: 'btn primary', type: 'button', text: 'Kiểm tra', disabled: true });
      var summary = el('div', { class: 'fb', role: 'status' });
      var nextBtn = el('button', { class: 'btn primary', type: 'button', hidden: true, text: bi + 1 >= bn ? 'Hoàn thành →' : 'Phần tiếp theo →', onclick: function () { resolve(); } });
      function refresh() { submit.disabled = !ctls.every(function (c) { return c.filled(); }); }
      ctls.forEach(function (c) { if (c.input) c.input.addEventListener('input', refresh); });
      ctls.forEach(function (c, i) { if (c.input) c.input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); if (ctls[i + 1] && ctls[i + 1].input) ctls[i + 1].input.focus(); else if (!submit.disabled) submit.click(); }
      }); });
      submit.onclick = function () {
        var right = 0;
        ctls.forEach(function (c) {
          var r = c.check(); c.lock(); c.mark(r);
          if (r === 'ok') right++; else { per[c.wid].wrong++; per[c.wid].ok = false; }
        });
        submit.hidden = true; nextBtn.hidden = false; nextBtn.focus();
        summary.className = 'fb ' + (right === ctls.length ? 'good' : 'bad');
        summary.textContent = right === ctls.length ? '✓ Tất cả đều đúng!' : 'Đúng ' + right + '/' + ctls.length + '. Xem đáp án màu xanh bên cạnh các chỗ sai.';
      };
      var instr = { err: 'Có ' + (errPlan ? errPlan.nWrong : 0) + ' chỗ dùng SAI từ (sai nghĩa hoặc sai dạng từ). Bấm vào từ bạn cho là sai rồi chọn từ đúng; từ nào đúng thì để nguyên.',
        mcq: 'Chọn từ đúng cho mỗi chỗ trống.', bank: 'Chọn từ trong danh sách cho sẵn điền vào chỗ trống (mỗi từ dùng một lần; có từ thừa).',
        cloze: 'Điền từ vào chỗ trống. Trong ngoặc là từ/cụm đồng nghĩa gợi ý — đổi dạng từ nếu cần (số nhiều, -ed, -ing...).' }[mode];
      ctx.stage.appendChild(el('div', { class: 'q-card gap' }, [
        el('div', { class: 'qhead' }, [el('span', { text: block.title + ' · ' + (bi + 1) + '/' + bn }), el('div', { class: 'bar' }, [el('i', { style: 'width:' + Math.round(bi / bn * 100) + '%' })])]),
        el('div', { class: 'small', text: instr }), bankEl, listEl, el('div', { class: 'gap-actions' }, [submit, nextBtn]), summary]));
      refresh();
    });
  }
  async function runGap(ctx, blocks, mode) {
    var per = {}, active = {};
    ctx.words.forEach(function (w) { active[w.id] = true; per[w.id] = { wrong: 0, ok: true }; });
    var use = blocks.filter(function (b) { return activeBlanks(b, active) > 0; });
    for (var i = 0; i < use.length; i++) { if (ctx.aborted) break; await gapBlock(ctx, use[i], mode, per, active, i, use.length); }
    return per;
  }
  var gapMode = { app2: 'mcq', app3: 'err', app4: 'cloze' };
  var SENT_K = { app2: 0, app3: 1, app4: 2 };            // chế độ câu đơn: mỗi cấp dùng một câu ví dụ mới khác nhau
  Act.gap = function (key) {
    return function (ctx) {
      var usePassage = ctx.run.kind === 'reading' && ctx.run.hasApply;
      var blocks = usePassage ? passageBlocks(ctx.run, key) : sentenceBlocks(ctx.words, 6, SENT_K[key]);
      return runGap(ctx, blocks, gapMode[key]);
    };
  };

  /* ============================================================
     5. ÔN LẠI (cách quãng) — thẻ không ràng buộc audio, rồi trắc nghiệm 2 chiều
     ============================================================ */
  // Mỗi từ được ôn theo hình thức phù hợp với LẦN ÔN (mốc) và LOẠI TỪ:
  //   core : mốc1 thẻ + trắc nghiệm 2 chiều · mốc2 nhìn nghĩa gõ từ · mốc3 trắc nghiệm điền câu mới · mốc4 điền từ vào câu mới (gõ)
  //   topic: mốc1 thẻ + trắc nghiệm 2 chiều · mốc2 ghép từ–nghĩa · mốc3 trắc nghiệm 2 chiều (rồi dừng)
  function reviewFormat(w) {
    var p = S.peek(w.id), step = (p && p.rev && p.rev.step) || 0;
    if (step <= 0) return 'mcq';
    if (w.type === 'topic') return step === 1 ? 'match' : 'mcq';
    if (step === 1) return 'recall';
    if (step === 2) return qSentence(w, 0) ? 'sent' : 'recall';
    return U.exList(w).length ? 'cloze' : 'recall';
  }
  Act.reviewFormat = reviewFormat;
  function sub(ctx, words) { var c = Object.create(ctx); c.words = words; return c; }
  function merge(per, add) { Object.keys(add || {}).forEach(function (k) { per[k] = add[k]; }); }
  Act.review = async function (ctx) {
    var g = { mcq: [], match: [], recall: [], sent: [], cloze: [] }, per = {};
    ctx.words.forEach(function (w) { g[reviewFormat(w)].push(w); });
    if (g.match.length < 3) { g.mcq = g.mcq.concat(g.match); g.match = []; }     // ghép cần ít nhất vài cặp
    // thẻ xem lại chỉ cho từ ở mốc đầu (từ mốc sau phải tự nhớ, không xem đáp án trước)
    var fresh = g.mcq.filter(function (w) { var p = S.peek(w.id); return !p || !p.rev || !p.rev.step; });
    if (ctx.round === 1 && fresh.length) await runDeck(sub(ctx, fresh), fresh, { gate: false, label: 'Ôn lại' });
    if (g.mcq.length) {
      var qs = []; g.mcq.forEach(function (w) { qs.push(qM2W(w, ctx.pool)); qs.push(qW2M(w, ctx.pool)); });
      merge(per, await runMCQ(sub(ctx, g.mcq), spreadOut(U.shuffle(qs)), 'Ôn lại'));
    }
    if (ctx.aborted) return per;
    if (g.match.length) merge(per, await Act.matching(sub(ctx, g.match)));
    if (ctx.aborted) return per;
    if (g.recall.length) {
      var rs = U.shuffle(g.recall);
      for (var i = 0; i < rs.length; i++) {
        if (ctx.aborted) return per;
        var r = await dictOne(ctx, rs[i], i, rs.length, true);
        per[rs[i].id] = { wrong: r.ok ? 0 : 1, ok: r.ok };
      }
    }
    if (ctx.aborted) return per;
    if (g.sent.length) merge(per, await runMCQ(sub(ctx, g.sent), U.shuffle(g.sent.map(function (w) { return qSentence(w, null); }).filter(Boolean)), 'Điền từ vào câu'));
    if (ctx.aborted) return per;
    if (g.cloze.length) { var c2 = sub(ctx, g.cloze); merge(per, await runGap(c2, sentenceBlocks(g.cloze, 6, null), 'cloze')); }
    ctx.words.forEach(function (w) { if (!per[w.id]) per[w.id] = { wrong: 0, ok: true }; });
    return per;
  };

  /* ============================================================
     Khai báo các cấp
     ============================================================ */
  Act.LEVELS = {
    fc:   { label: 'Flashcard + kiểm tra nhanh', short: 'Flashcard', group: 1, rolling: true, fn: Act.flashcards, desc: 'Lật từng thẻ (xem đủ 2 nghĩa, nghe đủ 3 lần), mỗi lượt 8–10 từ rồi kiểm tra nhanh.' },
    rec1: { label: 'Nhận biết 1 · Mức 1: Dò từ trong bài đọc', short: 'Nhận biết 1.1', group: 1, fn: Act.findInText, needs: 'reading', desc: 'Từ đã tô màu sẵn: tìm đúng từ được nêu.' },
    rec1b: { label: 'Nhận biết 1 · Mức 2: Nghe bài đọc, chọn từ', short: 'Nhận biết 1.2', group: 1, fn: Act.listenFind, needs: 'reading', desc: 'Nghe audio cả đoạn (chữ hiện đủ); gặp từ trong bộ từ, nghe và bấm từ đúng thì audio mới đọc tiếp.' },
    rec2: { label: 'Nhận biết 2 · Nghe và viết', short: 'Nhận biết 2', group: 1, fn: Act.dictation, desc: 'Nghe rồi viết lại từ/cụm.' },
    cmp1: { label: 'Thông hiểu 1 · Trắc nghiệm hai chiều', short: 'Thông hiểu 1', group: 1, fn: Act.twoWayMCQ, scope: true, desc: 'Cho nghĩa chọn từ / cho từ chọn nghĩa.' },
    cmp2: { label: 'Thông hiểu 2 · Ghép từ với nghĩa', short: 'Thông hiểu 2', group: 1, rolling: true, fn: Act.matching, scope: true, desc: 'Luôn 5 cặp trên màn hình; ghép đúng thì có cặp mới.' },
    rev:  { label: 'Ôn lại các từ đã sai (~5 phút)', short: 'Ôn lại', group: 2, fn: Act.review, desc: 'Quay lại các từ từng sai ở buổi 1.' },
    app1: { label: 'Vận dụng 1 · Trắc nghiệm điền từ vào câu', short: 'Vận dụng 1', group: 2, fn: Act.sentenceMCQ, coreOnly: true, desc: 'Câu mới, tự nhiên, cùng chủ đề.' },
    app2: { label: 'Vận dụng 2 · Trắc nghiệm điền từ vào đoạn văn', short: 'Vận dụng 2', group: 2, fn: Act.gap('app2'), coreOnly: true, needs: 'apply', desc: 'Đoạn văn mới (không dùng nguyên văn bài đọc); chọn đáp án cho mỗi chỗ trống.' },
    app3: { label: 'Vận dụng 3 · Tìm và sửa lỗi dùng từ trong đoạn', short: 'Vận dụng 3', group: 2, fn: Act.gap('app3'), coreOnly: true, desc: 'Đoạn văn mới có vài chỗ dùng sai từ hoặc sai dạng từ: tìm ra rồi sửa.' },
    app4: { label: 'Vận dụng 4 · Cloze điền tự do (gợi ý đồng nghĩa)', short: 'Vận dụng 4', group: 2, fn: Act.gap('app4'), coreOnly: true, desc: 'Điền tự do, đổi dạng từ khi cần.' }
  };
  // Kho core: bỏ dạng đoạn dài → dạng câu đơn (nhãn đổi lại cho khớp)
  Act.CORE_LABELS = {
    app3: 'Vận dụng 2 · Tìm và sửa lỗi dùng từ trong câu',
    app4: 'Vận dụng 3 · Cloze từng câu (gợi ý đồng nghĩa)'
  };
  // Buổi 1: fc, copy, rec1, rec1b, rec2, cmp1, cmp2 · Buổi 2: bub, cmp3, app1–app4. Cấp 'rev' chỉ còn dùng cho mục "Ôn cách quãng" ở trang chủ.
  // app2 (đoạn văn) chỉ hiện ở bài Reading CÓ đoạn vận dụng; bộ không có đoạn văn thì bỏ app2 (trùng app1 ở chế độ câu).
  Act.LEVEL_ORDER = { reading: ['fc', 'copy', 'rec1', 'rec1b', 'rec2', 'cmp1', 'cmp2', 'bub', 'cmp3', 'app1', 'app2', 'app3', 'app4'], core: ['fc', 'copy', 'rec2', 'cmp1', 'cmp2', 'bub', 'cmp3', 'app1', 'app3', 'app4'], test: ['fc', 'copy', 'rec2', 'cmp1', 'cmp2', 'bub', 'cmp3', 'app1', 'app3', 'app4'] };
  Act.util = { viKey: viKey, qM2W: qM2W, qW2M: qW2M, qSentence: qSentence, formOptions: formOptions, splitBatches: splitBatches, passageBlocks: passageBlocks, sentenceBlocks: sentenceBlocks, passagePlan: passagePlan };
})(window);
