/* ============================================================
   vocab-export.js — Xuất bài kiểm tra từ vựng ra file Word (.docx) ngay trên trình duyệt.
   Không dùng thư viện: tự ghi file zip (kiểu "store") + XML của Word.
   5 dạng: Dịch nghĩa · Sắp xếp chữ cái · Nối từ–nghĩa · Điền từ vào câu · Trắc nghiệm. Có trang đáp án cuối.
   ============================================================ */
(function (global) {
  'use strict';
  var V = global.VOCAB, U = V.U, D = V.Data, el = U.el;
  var X = V.Export = {};

  /* ---------- zip tối giản ---------- */
  var CRC = (function () { var t = [], c, n, k; for (n = 0; n < 256; n++) { c = n; for (k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function utf8(s) { return new TextEncoder().encode(s); }
  X.zip = function (files) {   // files: [{name, data(string)}] → Uint8Array
    var parts = [], central = [], off = 0;
    function u16(n) { return [n & 255, (n >>> 8) & 255]; }
    function u32(n) { return [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]; }
    files.forEach(function (f) {
      var nm = utf8(f.name), d = typeof f.data === 'string' ? utf8(f.data) : f.data, crc = crc32(d);
      var head = [].concat(u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(crc), u32(d.length), u32(d.length), u16(nm.length), u16(0));
      parts.push(new Uint8Array(head), nm, d);
      central.push({ nm: nm, crc: crc, len: d.length, off: off });
      off += head.length + nm.length + d.length;
    });
    var cdStart = off, cdSize = 0;
    central.forEach(function (c) {
      var h = [].concat(u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(c.crc), u32(c.len), u32(c.len), u16(c.nm.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(c.off));
      parts.push(new Uint8Array(h), c.nm); cdSize += h.length + c.nm.length;
    });
    parts.push(new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0), u16(central.length), u16(central.length), u32(cdSize), u32(cdStart), u16(0))));
    var total = 0; parts.forEach(function (p) { total += p.length; });
    var out = new Uint8Array(total), pos = 0; parts.forEach(function (p) { out.set(p, pos); pos += p.length; });
    return out;
  };

  /* ---------- XML của Word ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function run(t, o) {
    o = o || {};
    var rp = (o.b ? '<w:b/>' : '') + (o.i ? '<w:i/>' : '') + (o.sz ? '<w:sz w:val="' + o.sz + '"/>' : '') + (o.color ? '<w:color w:val="' + o.color + '"/>' : '');
    return '<w:r>' + (rp ? '<w:rPr>' + rp + '</w:rPr>' : '') + '<w:t xml:space="preserve">' + esc(t) + '</w:t></w:r>';
  }
  function para(runs, o) {
    o = o || {};
    var pp = (o.center ? '<w:jc w:val="center"/>' : '') + (o.after != null ? '<w:spacing w:after="' + o.after + '"/>' : '') + (o.indent ? '<w:ind w:left="' + o.indent + '"/>' : '') + (o.keep ? '<w:keepNext/>' : '');
    return '<w:p>' + (pp ? '<w:pPr>' + pp + '</w:pPr>' : '') + (typeof runs === 'string' ? runs : runs.join('')) + '</w:p>';
  }
  function P(text, o) { return para(run(text, o), o); }
  function pageBreak() { return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'; }
  function table(rows, widths) {
    var b = '<w:tblBorders>' + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(function (s) { return '<w:' + s + ' w:val="single" w:sz="4" w:space="0" w:color="888888"/>'; }).join('') + '</w:tblBorders>';
    return '<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/>' + b + '<w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr>' +
      '<w:tblGrid>' + widths.map(function (w) { return '<w:gridCol w:w="' + w + '"/>'; }).join('') + '</w:tblGrid>' +
      rows.map(function (r) { return '<w:tr>' + r.map(function (c, i) { return '<w:tc><w:tcPr><w:tcW w:w="' + widths[i] + '" w:type="dxa"/></w:tcPr>' + para(run(c)) + '</w:tc>'; }).join('') + '</w:tr>'; }).join('') + '</w:tbl>';
  }
  function docx(body) {
    var NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
    var files = [
      { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>' },
      { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>' },
      { name: 'word/_rels/document.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
      { name: 'word/styles.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ' + NS + '><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman" w:eastAsia="Times New Roman"/><w:sz w:val="24"/><w:lang w:val="en-GB" w:eastAsia="vi-VN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults></w:styles>' },
      { name: 'word/document.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ' + NS + '><w:body>' + body + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>' }
    ];
    return X.zip(files);
  }

  /* ---------- tạo câu hỏi ---------- */
  function take(arr, n) { return U.shuffle(arr).slice(0, Math.max(0, n)); }
  function letters(i) { return String.fromCharCode(65 + i); }
  function scramble(word) {
    function one(w) {
      var a = w.split(''); if (new Set(a).size < 2) return w;
      for (var t = 0; t < 12; t++) { var s = U.shuffle(a).join(''); if (s.toLowerCase() !== w.toLowerCase()) return s; }
      return a.reverse().join('');
    }
    return word.split(/\s+/).map(one).join('   ');
  }
  function viOf(w) { return String(w.vi || w.en || '').trim(); }
  // câu điền từ: core → câu ví dụ MỚI (ex_new…), topic → câu trong bài đọc. Trả về {text, answer} hoặc null
  function gapSentence(w) {
    var ex = U.exList(w);
    if (w.type === 'core' && ex.length) {
      var s = ex[Math.floor(U.rand() * ex.length)], m = /\[\[([^\]@]+)(?:@[^\]]*)?\]\]/.exec(s);
      if (m) return { text: s.replace(m[0], '____________'), answer: m[1] };
    }
    var rs = D.exampleFor(w); if (!rs) return null;
    var hits = U.findMatches(rs, w); if (!hits.length) return null;
    var h = hits[0];
    return { text: rs.slice(0, h.start) + '____________' + rs.slice(h.end), answer: rs.slice(h.start, h.end) };
  }

  /**
   * words: danh sách từ đã chọn. cfg: { title, counts:{trans,scr,match,gap,mcq}, hintFirst, answerKey, header }
   * → { bytes, warnings, summary }
   */
  X.build = function (words, cfg) {
    var warn = [], body = '', key = [], sec = 0, used = {};
    var pool = words.slice(), c = cfg.counts || {};
    function title(t) { return para(run(t, { b: true, sz: 26 }), { after: 80, keep: true }); }
    function noWord(name) { warn.push('Bỏ qua phần "' + name + '": chưa có từ.'); }
    body += P(cfg.title || 'Kiểm tra từ vựng', { b: true, sz: 32, center: true, after: 120 });
    body += P('Họ và tên: ________________________   Lớp: ________   Ngày: ________   Điểm: _____', { after: 240 });
    var total = 0;

    // 1. Dịch nghĩa
    if (c.trans > 0) {
      var ws = take(pool, c.trans); if (!ws.length) noWord('Dịch nghĩa');
      else {
        sec++; body += title('Phần ' + sec + '. Viết từ tiếng Anh có nghĩa sau'); var ans = [];
        ws.forEach(function (w, i) {
          var hint = cfg.hintFirst ? '   (bắt đầu bằng "' + w.word.charAt(0) + '")' : '';
          body += P((i + 1) + '. ' + viOf(w) + (w.pos ? '  (' + w.pos + ')' : '') + hint + '   ______________________', { indent: 200 }); ans.push((i + 1) + '. ' + w.word);
        });
        key.push(['Phần ' + sec, ans]); total += ws.length;
      }
    }
    // 2. Sắp xếp chữ cái
    if (c.scr > 0) {
      var ws2 = take(pool, c.scr); if (!ws2.length) noWord('Sắp xếp chữ cái');
      else {
        sec++; body += title('Phần ' + sec + '. Sắp xếp các chữ cái thành từ đúng'); var ans2 = [];
        ws2.forEach(function (w, i) {
          body += P((i + 1) + '. ' + scramble(w.word).split('').join(' ').replace(/\s{4,}/g, '    /    ') + '  →  ______________________   (' + viOf(w) + ')', { indent: 200 }); ans2.push((i + 1) + '. ' + w.word);
        });
        key.push(['Phần ' + sec, ans2]); total += ws2.length;
      }
    }
    // 3. Nối từ – nghĩa
    if (c.match > 0) {
      if (pool.length < 5) warn.push('Phần "Nối từ–nghĩa" cần ít nhất 5 từ — đã bỏ qua.');
      else {
        var wm = take(pool, Math.max(5, c.match)), groups = [], gi = 0;
        while (gi < wm.length) { groups.push(wm.slice(gi, gi + 6)); gi += 6; }
        if (groups.length > 1 && groups[groups.length - 1].length < 4) { var last = groups.pop(); groups[groups.length - 1] = groups[groups.length - 1].concat(last); }
        sec++; body += title('Phần ' + sec + '. Nối mỗi từ với nghĩa đúng (viết chữ cái vào chỗ trống)'); var ans3 = [];
        groups.forEach(function (g, k) {
          var order = U.shuffle(g.map(function (w, i) { return i; }));
          var rows = g.map(function (w, i) { return [(i + 1) + '. ' + w.word + '   ____', letters(i) + '. ' + viOf(g[order[i]])]; });
          body += table(rows, [4400, 5200]) + P('', { after: 120 });
          ans3.push((groups.length > 1 ? 'Nhóm ' + (k + 1) + ': ' : '') + g.map(function (w, i) { return (i + 1) + '–' + letters(order.indexOf(i)); }).join(', '));
        });
        key.push(['Phần ' + sec, ans3]); total += wm.length;
      }
    }
    // 4. Điền từ
    if (c.gap > 0) {
      var cand = U.shuffle(pool), items = [];
      for (var gi2 = 0; gi2 < cand.length && items.length < c.gap; gi2++) { var s = gapSentence(cand[gi2]); if (s) items.push({ w: cand[gi2], s: s }); }
      if (items.length < c.gap) warn.push('Điền từ: chỉ tạo được ' + items.length + '/' + c.gap + ' câu (từ topic không có câu trong bài đọc, hoặc core thiếu câu ví dụ mới).');
      if (!items.length) noWord('Điền từ');
      else {
        sec++; body += title('Phần ' + sec + '. Điền từ thích hợp vào chỗ trống (chia dạng đúng nếu cần)');
        body += P('Từ cho sẵn:  ' + U.shuffle(items.map(function (x) { return x.w.word; })).join('  ·  '), { b: true, indent: 200 });
        var ans4 = [];
        items.forEach(function (x, i) { body += P((i + 1) + '. ' + x.s.text, { indent: 200 }); ans4.push((i + 1) + '. ' + x.s.answer); });
        key.push(['Phần ' + sec, ans4]); total += items.length;
      }
    }
    // 5. Trắc nghiệm
    if (c.mcq > 0) {
      if (pool.length < 5) warn.push('Phần "Trắc nghiệm" cần ít nhất 5 từ — đã bỏ qua.');
      else {
        var wq = take(pool, c.mcq), others = D.words.filter(function (w) { return viOf(w); });
        sec++; body += title('Phần ' + sec + '. Chọn đáp án đúng'); var ans5 = [];
        wq.forEach(function (w, i) {
          var toVi = i % 2 === 0, opts, correct;
          if (toVi) {
            var seenVi = {}; seenVi[viOf(w)] = 1;
            var wrong = take(pool.concat(others), 400).filter(function (o) { var v = viOf(o); if (o.id === w.id || seenVi[v]) return false; seenVi[v] = 1; return true; }).slice(0, 3);
            opts = U.shuffle([viOf(w)].concat(wrong.map(viOf))); correct = opts.indexOf(viOf(w));
            body += P((i + 1) + '. Nghĩa của từ "' + w.word + '" là:', { keep: true, after: 40, indent: 200 });
          } else {
            var dis = (w.distractors || []).slice(0, 3);
            if (dis.length < 3) dis = dis.concat(take(pool.filter(function (o) { return o.id !== w.id && dis.indexOf(o.word) < 0; }).map(function (o) { return o.word; }), 3 - dis.length));
            opts = U.shuffle([w.word].concat(dis)); correct = opts.indexOf(w.word);
            body += P((i + 1) + '. Từ nào có nghĩa "' + viOf(w) + '"?', { keep: true, after: 40, indent: 200 });
          }
          body += para(opts.map(function (o, k) { return run(letters(k) + '. ' + o + (k < opts.length - 1 ? '        ' : '')); }), { indent: 500 });
          ans5.push((i + 1) + '. ' + letters(correct));
        });
        key.push(['Phần ' + sec, ans5]); total += wq.length;
      }
    }
    if (cfg.answerKey !== false && key.length) {
      body += pageBreak() + P('ĐÁP ÁN — ' + (cfg.title || 'Kiểm tra từ vựng'), { b: true, sz: 28, center: true });
      key.forEach(function (k) { body += P(k[0], { b: true, after: 40 }) + P(k[1].join('     '), { indent: 200 }); });
    }
    return { bytes: docx(body), warnings: warn, summary: { sections: sec, items: total } };
  };

  /* ---------- hộp thoại trong trang giáo viên ---------- */
  X.dialog = function (pk, auth) {
    var host = document.getElementById('assign-panel'); if (!host) return;
    var old = document.getElementById('export-box'); if (old) old.remove();
    var st = pk.state, mode = 'ticked';
    var box = el('div', { id: 'export-box', class: 'panel' });
    box.appendChild(el('h3', { text: '📄 Xuất file Word' }));
    var t = pk.curTest();
    var title = el('input', { type: 'text', id: 'ex-title', value: 'Kiểm tra từ vựng' + (t ? ' — ' + t.unit + (st.partId ? ' · ' + (D.readingsById[st.partId] || {}).title : '') : ''), style: 'width:100%' });
    var modes = [['ticked', 'Các từ đã tích'], ['assigned', 'Các từ đã giao cho lớp (đang chọn ở trên)'], ['scope', 'Cả Part / cả Test đang chọn']];
    var infoEl = el('p', { class: 'dim', id: 'ex-count' });
    function words() { return mode === 'ticked' ? pk.picked() : mode === 'assigned' ? pk.assignedWords() : pk.scopeWords(); }
    function refreshInfo() { var n = words().length; infoEl.textContent = n + ' từ sẽ được dùng.' + (mode === 'assigned' && !st.cls ? ' (Chưa chọn lớp ở trên.)' : '') + (n < 5 ? ' ⚠️ Dạng Nối và Trắc nghiệm cần ít nhất 5 từ.' : ''); }
    var radios = el('div', {}, modes.map(function (m) {
      return el('label', { class: 'fchk' }, [el('input', { type: 'radio', name: 'ex-mode', value: m[0], checked: m[0] === mode, onchange: function () { mode = m[0]; refreshInfo(); } }), ' ' + m[1]]);
    }));
    var defs = [['trans', 'Dịch nghĩa (Việt → Anh)', 10], ['scr', 'Sắp xếp chữ cái', 5], ['match', 'Nối từ – nghĩa', 6], ['gap', 'Điền từ vào câu', 8], ['mcq', 'Trắc nghiệm', 10]];
    var inputs = {};
    var rows = defs.map(function (d) { inputs[d[0]] = el('input', { type: 'number', min: 0, max: 60, value: d[2], id: 'ex-n-' + d[0], style: 'width:4.5em' }); return el('label', { class: 'fchk' }, [inputs[d[0]], ' ' + d[1] + ' (số câu; 0 = không có)']); });
    var hint = el('input', { type: 'checkbox', id: 'ex-hint' }), ans = el('input', { type: 'checkbox', checked: true, id: 'ex-ans' });
    var out = el('div', { role: 'status', id: 'ex-out' });
    box.appendChild(el('label', {}, ['Tiêu đề bài ', title]));
    box.appendChild(el('p', { text: 'Lấy từ nào?' })); box.appendChild(radios); box.appendChild(infoEl);
    box.appendChild(el('p', { text: 'Các dạng câu hỏi (mỗi lần xuất, thứ tự câu và từ được xáo ngẫu nhiên):' }));
    rows.forEach(function (r) { box.appendChild(r); });
    box.appendChild(el('label', { class: 'fchk' }, [hint, ' Dịch nghĩa: gợi ý chữ cái đầu'])); box.appendChild(el('label', { class: 'fchk' }, [ans, ' Có trang đáp án ở cuối']));
    box.appendChild(el('div', { class: 'row' }, [el('button', { class: 'btn primary', type: 'button', id: 'ex-go', text: '⬇ Tạo file Word', onclick: function () {
      var ws = words(); out.innerHTML = '';
      if (!ws.length) { out.appendChild(el('p', { class: 'warn', text: 'Chưa có từ nào. Hãy tích từ, hoặc chọn nguồn khác.' })); return; }
      var counts = {}; Object.keys(inputs).forEach(function (k) { counts[k] = Math.max(0, parseInt(inputs[k].value, 10) || 0); });
      var r = X.build(ws, { title: title.value, counts: counts, hintFirst: hint.checked, answerKey: ans.checked });
      var blob = new Blob([r.bytes], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
      var a = el('a', { href: URL.createObjectURL(blob), download: 'kiem-tra-tu-vung.docx' }); document.body.appendChild(a); a.click(); setTimeout(function () { a.remove(); }, 800);
      out.appendChild(el('p', { class: 'good-line', text: '✔ Đã tạo file: ' + r.summary.sections + ' phần, ' + r.summary.items + ' câu.' }));
      r.warnings.forEach(function (w) { out.appendChild(el('p', { class: 'warn', text: '⚠️ ' + w })); });
    } }), el('button', { class: 'btn ghost', type: 'button', text: 'Đóng', onclick: function () { box.remove(); } })]));
    box.appendChild(out);
    host.appendChild(box); refreshInfo(); box.scrollIntoView && box.scrollIntoView({ block: 'nearest' });
  };
})(window);
