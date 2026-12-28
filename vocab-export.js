/* ============================================================
   vocab-export.js — Dựng ĐỀ KIỂM TRA từ vựng (model) và xuất ra file Word (.docx) ngay trên trình duyệt.
   Không dùng thư viện: tự ghi file zip (kiểu "store") + XML của Word.
   5 dạng: Dịch nghĩa · Sắp xếp chữ cái · Nối từ–nghĩa · Điền từ vào câu · Trắc nghiệm. Có trang đáp án cuối.
   X.model(words,cfg) → đề (có thể sửa) · X.render(model) → file .docx · màn hình dùng chung model: vocab-testexport.js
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

  /* ============================================================
     ĐỀ KIỂM TRA = MODEL (sửa được) → xem trước và file Word đều vẽ từ cùng một model
     model = { title, hintFirst, answerKey, sections:[{id,type,title,items:[...]}], warnings, free:[từ chưa dùng] }
     Quy tắc CHỐNG LỘ ĐÁP ÁN: Dịch nghĩa, Sắp xếp, Nối dùng bộ từ RIÊNG (không trùng nhau, không trùng Điền từ / Trắc nghiệm).
     Chỉ Điền từ và Trắc nghiệm được dùng chung từ (Điền từ ⊂ Trắc nghiệm khi có thể).
     ============================================================ */
  var SEC_TITLE = { trans: 'Viết từ tiếng Anh có nghĩa sau', scr: 'Sắp xếp các chữ cái thành từ đúng', match: 'Nối mỗi từ với nghĩa đúng (viết chữ cái vào chỗ trống)',
    gap: 'Điền từ thích hợp vào chỗ trống (chia dạng đúng nếu cần)', mcq: 'Chọn đáp án đúng' };
  X.TYPES = [['trans', 'Dịch nghĩa (Việt → Anh)'], ['scr', 'Sắp xếp chữ cái'], ['match', 'Nối từ – nghĩa'], ['gap', 'Điền từ vào câu'], ['mcq', 'Trắc nghiệm']];
  function lc(s) { return String(s == null ? '' : s).trim().toLowerCase(); }
  function num(v) { return Math.max(0, parseInt(v, 10) || 0); }

  // số từ tối thiểu cần để đủ mọi câu theo cấu hình
  X.needWords = function (c) {
    c = c || {}; var m = num(c.match);
    return num(c.trans) + num(c.scr) + (m > 0 ? Math.max(5, m) : 0) + Math.max(num(c.gap), num(c.mcq));
  };
  // gợi ý số câu theo số từ (n) — topic: chỉ cần nhận biết nên không có Dịch nghĩa / Điền từ
  X.defaultCounts = function (n, topicOnly) {
    var c = { trans: 0, scr: 0, match: 0, gap: 0, mcq: 0 };
    if (n < 3) { c.scr = n; return c; }
    var shared = Math.min(10, Math.max(3, Math.round(n * 0.3))), e = n - shared;
    if (topicOnly) { shared = Math.min(10, Math.max(3, Math.round(n * 0.4))); e = n - shared; c.mcq = Math.min(shared, n);
      if (e >= 5) { c.match = Math.min(12, Math.max(5, Math.round(e * 0.6))); c.scr = Math.min(8, e - c.match); } else c.scr = e; return c; }
    c.mcq = shared; c.gap = Math.min(8, Math.max(0, Math.round(shared * 0.6)));
    if (e >= 9) { c.match = Math.min(12, Math.max(5, Math.round(e * 0.4))); c.trans = Math.min(10, Math.round(e * 0.35)); c.scr = Math.max(0, Math.min(8, e - c.match - c.trans)); }
    else { c.trans = Math.min(10, Math.ceil(e * 0.6)); c.scr = Math.max(0, e - c.trans); }
    return c;
  };
  // chọn k từ từ danh sách, giữ tỉ lệ core/topic thật của danh sách (mỗi loại có thì ít nhất 1)
  X.pickWords = function (words, k) {
    if (k >= words.length) return words.slice();
    var core = U.shuffle(words.filter(function (w) { return w.type === 'core'; })), top = U.shuffle(words.filter(function (w) { return w.type !== 'core'; }));
    if (!core.length || !top.length) return U.shuffle(words).slice(0, k);
    var kt = Math.round(k * top.length / words.length); kt = Math.max(1, Math.min(kt, top.length, k - 1)); var kc = Math.min(core.length, k - kt); kt = Math.min(top.length, k - kc);
    return core.slice(0, kc).concat(top.slice(0, kt));
  };

  X.model = function (words, cfg) {
    cfg = cfg || {}; var c = cfg.counts || {}, warn = [], uid = 0;
    var nT = num(c.trans), nS = num(c.scr), nM = num(c.match), nG = num(c.gap), nQ = num(c.mcq);
    var sel = words.length > X.needWords(c) ? X.pickWords(words, X.needWords(c)) : words.slice();
    var m = { title: cfg.title || 'Kiểm tra từ vựng', hintFirst: !!cfg.hintFirst, answerKey: cfg.answerKey !== false, sections: [], warnings: warn, free: [] };
    var ctx = m._ctx = { gap: {}, byId: {}, sel: sel, locked: {}, vipool: [], wpool: [] };
    words.forEach(function (w) { ctx.byId[w.id] = w; });
    function nid() { return 'i' + (++uid); }
    function gapFor(w) { if (!(w.id in ctx.gap)) ctx.gap[w.id] = gapSentence(w); return ctx.gap[w.id]; }
    ctx.gapFor = gapFor; ctx.nid = nid;

    var order = U.shuffle(sel);
    if (nG > 0) order = order.filter(function (w) { return !gapFor(w); }).concat(order.filter(function (w) { return gapFor(w); }));   // từ KHÔNG có câu điền đi vào các dạng riêng trước
    function take(n) { return order.splice(0, Math.max(0, n)); }
    var T = nT > 0 ? take(nT) : [], S = nS > 0 ? take(nS) : [], M = [];
    if (T.length < nT) warn.push('Dịch nghĩa: chỉ đủ từ cho ' + T.length + '/' + nT + ' câu.');
    if (S.length < nS) warn.push('Sắp xếp chữ cái: chỉ đủ từ cho ' + S.length + '/' + nS + ' câu.');
    if (nM > 0) { if (order.length < 5) warn.push('Phần "Nối từ–nghĩa" cần ít nhất 5 từ riêng — đã bỏ qua.'); else M = take(Math.max(5, nM)); }
    var G = [], Q = [];
    if (nG > 0) {
      G = order.filter(function (w) { return gapFor(w); }).slice(0, nG);
      if (G.length < nG) warn.push('Điền từ: chỉ tạo được ' + G.length + '/' + nG + ' câu (từ topic không có câu trong bài đọc, hoặc core thiếu câu ví dụ mới, hoặc hết từ).');
    }
    if (nQ > 0) {
      Q = G.slice(0, nQ); Q = Q.concat(order.filter(function (w) { return G.indexOf(w) < 0; }).slice(0, nQ - Q.length));   // đáp án nhiễu lấy từ cả kho từ nên không cần đủ 5 từ
      if (Q.length < nQ) warn.push(Q.length ? 'Trắc nghiệm: chỉ đủ từ cho ' + Q.length + '/' + nQ + ' câu.' : 'Phần "Trắc nghiệm": không còn từ — đã bỏ qua.');
    }
    T.concat(S, M).forEach(function (w) { ctx.locked[lc(w.word)] = 1; });
    ctx.vipool = sel.concat(D.words).filter(function (w) { return viOf(w); });
    ctx.wpool = sel.concat(D.words);

    // ---- sinh từng loại câu ----
    function mkTrans(w) { return { id: nid(), wid: w.id, q: viOf(w) + (w.pos ? '  (' + w.pos + ')' : ''), ans: w.word }; }
    function mkScr(w) { return { id: nid(), wid: w.id, q: scramble(w.word).split('').join(' ').replace(/\s{4,}/g, '    /    '), hint: viOf(w), ans: w.word }; }
    function mkGap(w) { var s = gapFor(w); return { id: nid(), wid: w.id, q: s.text, base: w.word, ans: s.answer }; }
    function mkMcq(w, mode) {
      var opts, correct, q;
      if (mode === 'vi') {
        var seen = {}; seen[viOf(w)] = 1;
        var wrong = U.shuffle(ctx.vipool).filter(function (o) { var v = viOf(o); if (o.id === w.id || seen[v]) return false; seen[v] = 1; return true; }).slice(0, 3);
        opts = U.shuffle([viOf(w)].concat(wrong.map(viOf))); correct = opts.indexOf(viOf(w)); q = 'Nghĩa của từ "' + w.word + '" là:';
      } else {   // đáp án sai không dùng từ của Dịch nghĩa / Sắp xếp / Nối (tránh lộ chính tả)
        var seenW = {}; seenW[lc(w.word)] = 1;
        var dis = (w.distractors || []).filter(function (d) { var k = lc(d); if (!k || seenW[k] || ctx.locked[k]) return false; seenW[k] = 1; return true; }).slice(0, 3);
        if (dis.length < 3) dis = dis.concat(U.shuffle(ctx.wpool).filter(function (o) { var k = lc(o.word); if (!k || seenW[k] || ctx.locked[k]) return false; seenW[k] = 1; return true; }).slice(0, 3 - dis.length).map(function (o) { return o.word; }));
        opts = U.shuffle([w.word].concat(dis)); correct = opts.indexOf(w.word); q = 'Từ nào có nghĩa "' + viOf(w) + '"?';
      }
      return { id: nid(), wid: w.id, mode: mode, q: q, opts: opts, ans: letters(correct) };
    }
    ctx.make = { trans: mkTrans, scr: mkScr, gap: mkGap, mcq: mkMcq };
    function sec(type, items, extra) { var s = Object.assign({ id: 's' + type, type: type, title: SEC_TITLE[type], items: items }, extra || {}); m.sections.push(s); return s; }

    if (T.length) sec('trans', T.map(mkTrans));
    if (S.length) sec('scr', S.map(mkScr));
    if (M.length) {
      var groups = [], gi = 0;
      while (gi < M.length) { groups.push(M.slice(gi, gi + 6)); gi += 6; }
      if (groups.length > 1 && groups[groups.length - 1].length < 4) { var last = groups.pop(); groups[groups.length - 1] = groups[groups.length - 1].concat(last); }
      sec('match', groups.map(function (g, k) {
        var ord = U.shuffle(g.map(function (w, i) { return i; }));
        return { id: nid(), wids: g.map(function (w) { return w.id; }), left: g.map(function (w) { return w.word; }), right: g.map(function (w, i) { return viOf(g[ord[i]]); }),
          ans: (groups.length > 1 ? 'Nhóm ' + (k + 1) + ': ' : '') + g.map(function (w, i) { return (i + 1) + '–' + letters(ord.indexOf(i)); }).join(', ') };
      }));
    }
    if (G.length) { var gs = sec('gap', G.map(mkGap)); gs.boxOrder = U.shuffle(gs.items.map(function (x) { return x.id; })); }
    if (Q.length) sec('mcq', Q.map(function (w, i) { return mkMcq(w, i % 2 === 0 ? 'vi' : 'word'); }));
    m.sections.forEach(function (s) { s.id = 's' + s.type; });
    // từ chưa dùng ở đâu cả → dành cho "đổi từ khác"
    var usedIds = X.usedIds(m);
    m.free = U.shuffle(words.filter(function (w) { return !usedIds[w.id]; }));
    return m;
  };
  X.usedIds = function (m) {
    var u = {}; m.sections.forEach(function (s) { s.items.forEach(function (it) { if (it.wid) u[it.wid] = 1; (it.wids || []).forEach(function (i) { u[i] = 1; }); }); }); return u;
  };
  X.countItems = function (m) { var n = 0; m.sections.forEach(function (s) { s.items.forEach(function (it) { n += it.left ? it.left.length : 1; }); }); return n; };
  X.hasEdits = function (m) { return m.sections.some(function (s) { return s.edited || s.items.some(function (it) { return it.edited; }); }) || !!m.titleEdited; };
  function findSec(m, sid) { return m.sections.filter(function (s) { return s.id === sid; })[0]; }
  // thay một câu bằng từ chưa dùng. Trả về false nếu không còn từ phù hợp.
  X.replaceItem = function (m, sid, iid) {
    var s = findSec(m, sid); if (!s || s.type === 'match') return false;
    var k = -1, ix = -1; s.items.forEach(function (it, i) { if (it.id === iid) ix = i; }); if (ix < 0) return false;
    for (var i = 0; i < m.free.length; i++) { if (s.type !== 'gap' || m._ctx.gapFor(m.free[i])) { k = i; break; } }
    if (k < 0) return false;
    var w = m.free.splice(k, 1)[0], old = s.items[ix], n;
    n = s.type === 'mcq' ? m._ctx.make.mcq(w, old.mode) : m._ctx.make[s.type](w);
    s.items[ix] = n;
    if (s.boxOrder) s.boxOrder = s.boxOrder.map(function (x) { return x === iid ? n.id : x; });
    var ow = m._ctx.byId[old.wid]; if (ow && !X.usedIds(m)[ow.id]) m.free.push(ow);
    return true;
  };
  X.deleteItem = function (m, sid, iid) {
    var s = findSec(m, sid); if (!s) return;
    var old = s.items.filter(function (it) { return it.id === iid; })[0];
    s.items = s.items.filter(function (it) { return it.id !== iid; });
    if (s.boxOrder) s.boxOrder = s.boxOrder.filter(function (x) { return x !== iid; });
    if (!s.items.length) m.sections = m.sections.filter(function (x) { return x !== s; });
    var ids = old ? (old.wids || [old.wid]) : []; var u = X.usedIds(m);
    ids.forEach(function (id) { var w = m._ctx.byId[id]; if (w && !u[id]) m.free.push(w); });
  };
  X.deleteSection = function (m, sid) {
    var s = findSec(m, sid); if (!s) return; s.items.slice().forEach(function (it) { X.deleteItem(m, sid, it.id); });
  };
  X.boxWords = function (s) {   // ô "Từ cho sẵn" của phần Điền từ
    return (s.boxOrder || []).map(function (id) { var it = s.items.filter(function (x) { return x.id === id; })[0]; return it ? it.base : null; }).filter(Boolean);
  };
  X.matchRows = function (g) { return g.left.map(function (l, i) { return [(i + 1) + '. ' + l + '   ____', letters(i) + '. ' + g.right[i]]; }); };

  /* ---------- model → file Word ---------- */
  X.render = function (m) {
    var body = '', n = 0, key = [];
    function title(t) { return para(run(t, { b: true, sz: 26 }), { after: 80, keep: true }); }
    body += P(m.title || 'Kiểm tra từ vựng', { b: true, sz: 32, center: true, after: 120 });
    body += P('Họ và tên: ________________________   Lớp: ________   Ngày: ________   Điểm: _____', { after: 240 });
    m.sections.forEach(function (s) {
      n++; body += title('Phần ' + n + '. ' + s.title); var ans = [];
      if (s.type === 'trans') s.items.forEach(function (it, i) {
        var hint = m.hintFirst ? '   (bắt đầu bằng "' + String(it.ans).charAt(0) + '")' : '';
        body += P((i + 1) + '. ' + it.q + hint + '   ______________________', { indent: 200 }); ans.push((i + 1) + '. ' + it.ans);
      });
      else if (s.type === 'scr') s.items.forEach(function (it, i) { body += P((i + 1) + '. ' + it.q + '  →  ______________________   (' + it.hint + ')', { indent: 200 }); ans.push((i + 1) + '. ' + it.ans); });
      else if (s.type === 'match') s.items.forEach(function (g) { body += table(X.matchRows(g), [4400, 5200]) + P('', { after: 120 }); ans.push(g.ans); });
      else if (s.type === 'gap') {
        body += P('Từ cho sẵn:  ' + X.boxWords(s).join('  ·  '), { b: true, indent: 200 });
        s.items.forEach(function (it, i) { body += P((i + 1) + '. ' + it.q, { indent: 200 }); ans.push((i + 1) + '. ' + it.ans); });
      } else if (s.type === 'mcq') s.items.forEach(function (it, i) {
        body += P((i + 1) + '. ' + it.q, { keep: true, after: 40, indent: 200 });
        body += para(it.opts.map(function (o, k) { return run(letters(k) + '. ' + o + (k < it.opts.length - 1 ? '        ' : '')); }), { indent: 500 }); ans.push((i + 1) + '. ' + it.ans);
      });
      key.push(['Phần ' + n, ans]);
    });
    if (m.answerKey !== false && key.length) {
      body += pageBreak() + P('ĐÁP ÁN — ' + (m.title || 'Kiểm tra từ vựng'), { b: true, sz: 28, center: true });
      key.forEach(function (k) { body += P(k[0], { b: true, after: 40 }) + P(k[1].join('     '), { indent: 200 }); });
    }
    return docx(body);
  };
  X.download = function (m, name) {
    var blob = new Blob([X.render(m)], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
    var a = el('a', { href: URL.createObjectURL(blob), download: name || 'kiem-tra-tu-vung.docx' }); document.body.appendChild(a); a.click(); setTimeout(function () { a.remove(); }, 800);
  };
  // giữ cách gọi cũ: words + cfg → { bytes, warnings, summary }
  X.build = function (words, cfg) {
    var m = X.model(words, cfg);
    return { bytes: X.render(m), warnings: m.warnings, summary: { sections: m.sections.length, items: X.countItems(m) }, model: m };
  };
})(window);
