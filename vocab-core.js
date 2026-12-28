/* ============================================================
   vocab-core.js — Lõi: tiện ích, dữ liệu, tiến độ, ghi Sheet, âm thanh
   Không chứa giao diện từng hoạt động (xem vocab-activities.js)
   ============================================================ */
(function (global) {
  'use strict';
  var V = global.VOCAB = global.VOCAB || {};
  var CFG = function () { return V.CONFIG; };
  var U = V.U = {};

  /* ---------------- DOM ---------------- */
  U.el = function (tag, attrs, children) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k === 'style') e.style.cssText = v;
      else if (k === 'data') Object.keys(v).forEach(function (d) { e.dataset[d] = v[d]; });
      else if (k.slice(0, 2) === 'on' && typeof v === 'function') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    });
    (children || []).forEach(function (c) {
      if (c == null || c === false) return;
      e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return e;
  };
  U.$ = function (s, r) { return (r || document).querySelector(s); };
  U.$$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  U.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  U.sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  U.uid = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); };

  /* ---------------- ngẫu nhiên (có thể gieo hạt khi kiểm thử: ?seed=1) ---------------- */
  var seed = null;
  (function () {
    var m = /[?&]seed=(\d+)/.exec(location.search || '');
    if (m) seed = parseInt(m[1], 10) || 1;
  })();
  U.rand = function () {
    if (seed == null) return Math.random();
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  U.shuffle = function (arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(U.rand() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  };
  U.uniq = function (arr) { return arr.filter(function (x, i) { return arr.indexOf(x) === i; }); };

  /* ---------------- thời gian (múi giờ VN) ---------------- */
  U.fmtVN = function (ts) {
    var p = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
    }).format(new Date(ts));
    return p.replace(',', '');
  };
  U.fmtDay = function (ts) {
    return new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit' }).format(new Date(ts));
  };
  var DAY = 86400000;
  U.DAY = DAY;

  /* ---------------- chuỗi ---------------- */
  U.stripAccents = function (s) { return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D'); };
  U.norm = function (s) { return U.stripAccents(s).toLowerCase().replace(/[’‘`]/g, "'").replace(/\s+/g, ' ').trim(); };
  U.lev = function (a, b) {
    var m = a.length, n = b.length, i, j;
    if (!m) return n; if (!n) return m;
    var prev = [], cur = [];
    for (j = 0; j <= n; j++) prev[j] = j;
    for (i = 1; i <= m; i++) {
      cur = [i];
      for (j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[n];
  };
  U.escRe = function (s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); };

  /* ---------------- dạng từ (đuôi -s / -ed / -ing) ---------------- */
  var CVC = /^[^aeiou]*[aeiou][^aeiouwxy]$/;
  var IRR_ED = { be: 'was', have: 'had', do: 'did', go: 'went', make: 'made', take: 'took', keep: 'kept', put: 'put', get: 'got', give: 'gave', come: 'came', see: 'saw', say: 'said', find: 'found',
    think: 'thought', bring: 'brought', buy: 'bought', tell: 'told', run: 'ran', begin: 'began', break: 'broke', choose: 'chose', deal: 'dealt', build: 'built', feel: 'felt', hold: 'held', lead: 'led',
    leave: 'left', lose: 'lost', meet: 'met', pay: 'paid', read: 'read', sell: 'sold', send: 'sent', sit: 'sat', speak: 'spoke', spend: 'spent', stand: 'stood', teach: 'taught', understand: 'understood',
    wear: 'wore', win: 'won', write: 'wrote', draw: 'drew', drink: 'drank', eat: 'ate', fall: 'fell', fly: 'flew', forget: 'forgot', grow: 'grew', hear: 'heard', hide: 'hid', know: 'knew', let: 'let',
    ride: 'rode', rise: 'rose', set: 'set', sleep: 'slept', swim: 'swam', throw: 'threw', wake: 'woke', catch: 'caught', cut: 'cut', fight: 'fought', sing: 'sang', sink: 'sank', steal: 'stole',
    shut: 'shut', hit: 'hit', hurt: 'hurt', lay: 'laid', lend: 'lent', mean: 'meant', bear: 'bore', bend: 'bent', seek: 'sought', shake: 'shook', shine: 'shone', tear: 'tore', forgive: 'forgave', overcome: 'overcame' };
  function inflect1(w, kind) {
    if (w === 'be') return kind === 's' ? 'is' : kind === 'ed' ? 'was' : 'being';
    if (w === 'have' && kind === 's') return 'has';
    if (w === 'do' && kind === 's') return 'does';
    if (w === 'go' && kind === 's') return 'goes';
    if (kind === 'ed' && IRR_ED[w]) return IRR_ED[w];
    if (kind === 's') {
      if (/(s|x|z|ch|sh)$/.test(w)) return w + 'es';
      if (/[^aeiou]y$/.test(w)) return w.slice(0, -1) + 'ies';
      return w + 's';
    }
    if (kind === 'ed') {
      if (/e$/.test(w)) return w + 'd';
      if (/[^aeiou]y$/.test(w)) return w.slice(0, -1) + 'ied';
      if (CVC.test(w)) return w + w.slice(-1) + 'ed';
      return w + 'ed';
    }
    if (kind === 'ing') {
      if (/ie$/.test(w)) return w.slice(0, -2) + 'ying';
      if (/[^e]e$/.test(w)) return w.slice(0, -1) + 'ing';
      if (CVC.test(w)) return w + w.slice(-1) + 'ing';
      return w + 'ing';
    }
    return w;
  }
  U.posKey = function (pos) {
    var p = U.norm(pos || '');
    if (/^(n|noun)/.test(p)) return 'n';
    if (/^(v|verb|phrasal|phr\.? ?v)/.test(p)) return 'v';
    if (/^(adj)/.test(p)) return 'adj';
    if (/^(adv)/.test(p)) return 'adv';
    return p || 'x';
  };
  // dạng của một từ/cụm: {base, s, ed, ing}
  U.formsOf = function (w, kind) {
    var base = w.word.toLowerCase();
    var o = w.forms || {};
    if (kind === 'base' || !kind) return base;
    if (o[kind]) return o[kind];
    var pk = U.posKey(w.pos);
    var toks = base.split(' ');
    if (pk === 'v') { toks[0] = inflect1(toks[0], kind); return toks.join(' '); }
    if (pk === 'n' && kind === 's') { toks[toks.length - 1] = inflect1(toks[toks.length - 1], 's'); return toks.join(' '); }
    return base;
  };
  // áp dạng (slot) của đáp án sang một từ khác (dùng làm đáp án nhiễu)
  U.formLike = function (slot, wordLike) {
    // wordLike: {word,pos,forms}
    if (!slot || slot === 'base') return wordLike.word.toLowerCase();
    return U.formsOf(wordLike, slot);
  };
  // đáp án đang ở dạng nào của từ? 'base' | 's' | 'ed' | 'ing' | null (dạng khác họ từ)
  U.slotOf = function (answer, w) {
    var a = answer.toLowerCase();
    if (a === w.word.toLowerCase()) return 'base';
    var ks = ['s', 'ed', 'ing'];
    for (var i = 0; i < ks.length; i++) if (U.formsOf(w, ks[i]) === a) return ks[i];
    if (w.forms) for (var k in w.forms) if (String(w.forms[k]).toLowerCase() === a) return k;
    // cột `variants` (dạng bất quy tắc, chen đại từ, phiên âm…): suy ra dạng từ đầu tiên của cụm
    var ap = a.replace(/[’‘]/g, "'");
    if (ap === w.word.toLowerCase().replace(/[’‘]/g, "'")) return 'base';
    var vs = w.variants || [];
    for (var vi = 0; vi < vs.length; vi++) {
      var v = String(vs[vi]).toLowerCase().replace(/[’‘]/g, "'").trim();
      if (v !== ap) continue;
      var t0 = v.split(' ')[0], b0 = w.word.toLowerCase().split(' ')[0];
      if (t0 === b0) return 'base';
      if (/ing$/.test(t0)) return 'ing';
      if (/[^s]s$/.test(t0) || /(ies|es)$/.test(t0)) return 's';
      return 'ed';
    }
    return null;
  };

  /* ---------------- chính tả Anh / Mỹ ---------------- */
  var UKUS = [
    ['colour', 'color'], ['favour', 'favor'], ['flavour', 'flavor'], ['behaviour', 'behavior'], ['neighbour', 'neighbor'],
    ['honour', 'honor'], ['labour', 'labor'], ['harbour', 'harbor'], ['humour', 'humor'], ['rumour', 'rumor'], ['vapour', 'vapor'],
    ['armour', 'armor'], ['odour', 'odor'], ['endeavour', 'endeavor'], ['savour', 'savor'], ['rigour', 'rigor'], ['vigour', 'vigor'],
    ['centre', 'center'], ['metre', 'meter'], ['theatre', 'theater'], ['fibre', 'fiber'], ['litre', 'liter'], ['calibre', 'caliber'],
    ['defence', 'defense'], ['offence', 'offense'], ['pretence', 'pretense'], ['licence', 'license'],
    ['catalogue', 'catalog'], ['dialogue', 'dialog'], ['analogue', 'analog'], ['programme', 'program'],
    ['grey', 'gray'], ['tyre', 'tire'], ['kerb', 'curb'], ['cheque', 'check'], ['plough', 'plow'], ['aluminium', 'aluminum'],
    ['travelled', 'traveled'], ['travelling', 'traveling'], ['traveller', 'traveler'], ['cancelled', 'canceled'], ['cancelling', 'canceling'],
    ['labelled', 'labeled'], ['labelling', 'labeling'], ['modelled', 'modeled'], ['modelling', 'modeling'],
    ['levelled', 'leveled'], ['levelling', 'leveling'], ['signalled', 'signaled'], ['signalling', 'signaling'], ['fuelled', 'fueled'], ['fuelling', 'fueling'],
    ['learnt', 'learned'], ['spelt', 'spelled'], ['burnt', 'burned'], ['dreamt', 'dreamed'], ['spoilt', 'spoiled'], ['smelt', 'smelled'], ['leapt', 'leaped'],
    ['judgement', 'judgment'], ['ageing', 'aging'], ['acknowledgement', 'acknowledgment'], ['whilst', 'while'], ['amongst', 'among'],
    ['towards', 'toward'], ['afterwards', 'afterward'], ['enquire', 'inquire'], ['enquiry', 'inquiry'], ['fulfil', 'fulfill'], ['skilful', 'skillful'],
    ['enrol', 'enroll'], ['instalment', 'installment'], ['cosy', 'cozy'], ['sceptical', 'skeptical'], ['mould', 'mold'], ['moustache', 'mustache'],
    ['pyjamas', 'pajamas'], ['artefact', 'artifact'], ['doughnut', 'donut'], ['draught', 'draft'], ['sulphur', 'sulfur'], ['manoeuvre', 'maneuver'],
    ['mum', 'mom'], ['practise', 'practice'], ['wellbeing', 'well-being']
  ];
  // các từ đuôi -ise KHÔNG có dạng -ize (advise, exercise, surprise...)
  var NOT_IZE_STEMS = ['advis', 'exercis', 'promis', 'surpris', 'revis', 'supervis', 'compromis', 'otherwis', 'precis', 'ris', 'wis', 'nois',
    'rais', 'prais', 'aris', 'enterpris', 'disguis', 'franchis', 'expertis', 'premis', 'compris', 'devis', 'improvis', 'televis', 'concis',
    'merchandis', 'paradis', 'treatis', 'likewis', 'clockwis'];
  function notIze(s) {
    var stem = s.replace(/(ations?|ers?|ing|ed|es|e)$/, '');
    return NOT_IZE_STEMS.indexOf(stem) >= 0;
  }
  U.spellAlts = function (s) {
    var out = [], i;
    for (i = 0; i < UKUS.length; i++) {
      var uk = UKUS[i][0], us = UKUS[i][1];
      if (s.indexOf(uk) === 0) out.push(us + s.slice(uk.length));
      if (s.indexOf(us) === 0) out.push(uk + s.slice(us.length));
    }
    // -ise/-ize, -isation/-ization, -yse/-yze
    if (/(is|iz)(e|ed|es|ing|ation|ations|er|ers)$/.test(s) && s.length > 6 && !notIze(s)) {
      out.push(s.replace(/is(e|ed|es|ing|ation|ations|er|ers)$/, 'iz$1'));
      out.push(s.replace(/iz(e|ed|es|ing|ation|ations|er|ers)$/, 'is$1'));
    }
    if (/y(s|z)(e|ed|es|ing)$/.test(s) && /(analy|paraly|catalys)/.test(s)) {
      out.push(s.replace(/ys(e|ed|es|ing)$/, 'yz$1')); out.push(s.replace(/yz(e|ed|es|ing)$/, 'ys$1'));
    }
    return U.uniq(out).filter(function (x) { return x !== s; });
  };
  U.cleanAns = function (s) {
    return U.stripAccents(String(s)).toLowerCase().replace(/[’‘`]/g, "'").replace(/-/g, '').replace(/[.,;:!?"]+$/g, '').replace(/\s+/g, ' ').trim();
  };
  // đối chiếu đáp án gõ vào: 'ok' | 'near' (sai 1 chữ cái) | 'form' (đúng từ, sai dạng) | 'bad'
  U.checkAnswer = function (input, expected, w, extra) {
    var a = U.cleanAns(input), e = U.cleanAns(expected);
    if (!a) return 'bad';
    var acc = [e].concat(U.spellAlts(e));
    (extra || []).forEach(function (x) { acc.push(U.cleanAns(x)); });
    if (w && w.variants) {
      var b = U.cleanAns(w.word);
      w.variants.forEach(function (v) { if (e.indexOf(b) === 0) { var vv = U.cleanAns(v); acc.push(vv + e.slice(b.length)); acc.push(vv); } });
    }
    if (acc.indexOf(a) >= 0) return 'ok';
    if (w) {
      var all = U.allForms(w).map(U.cleanAns);
      if (all.indexOf(a) >= 0) return 'form';
    }
    if (CFG().nearMiss && e.length >= 3) {
      for (var i = 0; i < acc.length; i++) if (U.lev(a, acc[i]) === 1) return 'near';
    }
    return 'bad';
  };

  /* ---------------- tất cả dạng của từ (để dò trong bài, nhận dạng biến đổi) ---------------- */
  U.allForms = function (w) {
    if (w._all) return w._all;
    var set = [w.word.toLowerCase()];
    ['s', 'ed', 'ing'].forEach(function (k) { set.push(U.formsOf(w, k)); });
    if (w.forms) Object.keys(w.forms).forEach(function (k) { set.push(String(w.forms[k]).toLowerCase()); });
    (w.family || []).forEach(function (f) { set.push(String(f).replace(/\s*\(.*\)\s*$/, '').toLowerCase().trim()); });
    (w.variants || []).forEach(function (v) { set.push(String(v).toLowerCase()); });
    set = set.concat(U.spellAlts(w.word.toLowerCase()));
    w._all = U.uniq(set.filter(Boolean));
    return w._all;
  };
  // tìm các lần xuất hiện của một từ trong đoạn văn → [{start,end,w}]
  U.findMatches = function (text, w) {
    var alts = U.allForms(w).slice().sort(function (a, b) { return b.length - a.length; })
      .map(function (a) { return U.escRe(a).replace(/ /g, '\\s+'); });
    var re = new RegExp('(^|[^A-Za-z])(' + alts.join('|') + ')(?![A-Za-z])', 'gi');
    var out = [], m;
    while ((m = re.exec(text))) {
      var st = m.index + m[1].length, en = st + m[2].length;
      out.push({ start: st, end: en, w: w });
      re.lastIndex = en;
    }
    return out;
  };
  // tất cả hit của nhiều từ trong một đoạn, bỏ chồng lấn (cụm dài ưu tiên)
  U.paragraphHits = function (text, words) {
    var all = [];
    words.forEach(function (w) { all = all.concat(U.findMatches(text, w)); });
    all.sort(function (a, b) { return a.start - b.start || (b.end - b.start) - (a.end - a.start); });
    var res = [], lastEnd = -1;
    all.forEach(function (h) { if (h.start >= lastEnd) { res.push(h); lastEnd = h.end; } });
    return res;
  };
  U.sentences = function (text) {
    return (text.match(/[^.!?]+[.!?]+["”’']?\s*|[^.!?]+$/g) || []).map(function (s) { return s.trim(); }).filter(Boolean);
  };

  /* ---------------- tách đoạn có chỗ trống [[dạng]] hoặc [[dạng@từ]] ---------------- */
  U.parseGaps = function (text, defaultWid) {
    var segs = [], re = /\[\[([^\]]+)\]\]/g, last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) segs.push({ t: 'text', s: text.slice(last, m.index) });
      var body = m[1], wid = defaultWid, accept = [];
      var at = body.indexOf('@');
      if (at >= 0) { wid = body.slice(at + 1).trim(); body = body.slice(0, at); }
      var parts = body.split('|').map(function (x) { return x.trim(); });
      segs.push({ t: 'blank', form: parts[0], accept: parts.slice(1), wid: wid });
      last = m.index + m[0].length;
    }
    if (last < text.length) segs.push({ t: 'text', s: text.slice(last) });
    return segs;
  };

  /* ============================================================
     DỮ LIỆU
     ============================================================ */
  var D = V.Data = { words: [], byId: {}, readings: [], readingsById: {}, warnings: [] };

  function parseCSV(text) {
    text = text.replace(/^﻿/, '');
    var rows = [], row = [], cur = '', q = false, i, c;
    for (i = 0; i < text.length; i++) {
      c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(cur); cur = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cur); cur = ''; rows.push(row); row = [];
      } else cur += c;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (x) { return String(x).trim() !== ''; }); });
  }
  D.parseCSV = parseCSV;
  var HEADER_MAP = {
    'word': 'word', 'tu': 'word', 'ipa': 'ipa', 'phien am': 'ipa', 'pos': 'pos', 'loai tu': 'pos', 'type': 'type', 'loai': 'type',
    'en': 'en', 'nghia tieng anh': 'en', 'vi': 'vi', 'nghia tieng viet': 'vi',
    'ex_reading': 'exReading', 'cau vi du trong bai': 'exReading', 'cau vi du bai doc': 'exReading',
    'ex_new': 'exNew', 'cau vi du moi': 'exNew', 'ex_new2': 'exNew2', 'cau vi du moi 2': 'exNew2', 'ex_new3': 'exNew3', 'cau vi du moi 3': 'exNew3', 'synonyms': 'synonyms', 'dong nghia': 'synonyms',
    'distractors': 'distractors', 'dap an nhieu': 'distractors', 'family': 'family', 'ho tu': 'family',
    'readings': 'readings', 'bai reading': 'readings', 'bai doc': 'readings', 'topic': 'topic', 'chu de': 'topic',
    'audio': 'audio', 'variants': 'variants', 'bien the chinh ta': 'variants', 'id': 'id',
    'contrast': 'contrast', 'phan biet': 'contrast', 'tu de nham': 'contrast', 'contrast_note': 'contrastNote', 'ghi chu phan biet': 'contrastNote',
    'chunk': 'chunk', 'cum chep': 'chunk', 'cum can chep 1': 'chunk', 'chunk2': 'chunk2', 'cum chep 2': 'chunk2', 'cum can chep 2': 'chunk2'
  };
  var LIST_KEYS = ['synonyms', 'distractors', 'family', 'readings', 'variants', 'contrast'];
  D.csvToWords = function (text) {
    var rows = parseCSV(text);
    if (!rows.length) return [];
    var heads = rows[0].map(function (h) { return HEADER_MAP[U.norm(h)] || null; });
    return rows.slice(1).map(function (r) {
      var o = {};
      heads.forEach(function (k, i) { if (k && r[i] != null) o[k] = String(r[i]).trim(); });
      LIST_KEYS.forEach(function (k) { o[k] = o[k] ? o[k].split(';').map(function (x) { return x.trim(); }).filter(Boolean) : []; });
      if (o.exReading && o.exReading.indexOf('::') >= 0) {
        var map = {};
        o.exReading.split('||').forEach(function (p) { var ix = p.indexOf('::'); if (ix > 0) map[p.slice(0, ix).trim()] = p.slice(ix + 2).trim(); });
        o.exReading = map;
      }
      return o;
    }).filter(function (o) { return o.word; });
  };

  function normalizeWord(w) {
    w.word = String(w.word || '').trim();
    w.id = (w.id || w.word).toLowerCase().replace(/\s+/g, '-');
    var t = U.norm(w.type || 'core');
    w.type = /topic/.test(t) ? 'topic' : 'core';
    w.posKey = U.posKey(w.pos);
    ['synonyms', 'distractors', 'family', 'readings', 'variants', 'contrast'].forEach(function (k) { if (!Array.isArray(w[k])) w[k] = []; });
    w.topic = w.topic || 'general';
    return w;
  }

  D.load = function () {
    var c = CFG().data;
    function getJSON(u) {
      return fetch(u, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(u + ' → ' + r.status); return r.json(); });
    }
    // Nguồn bảng từ: (1) CSV tự chỉ định, (2) trang "Bảng từ" trong Google Sheet qua Apps Script, (3) words.json
    var sheetUrl = c.wordsCsvUrl || (c.wordsFromSheet && CFG().webhookUrl
      ? CFG().webhookUrl + (CFG().webhookUrl.indexOf('?') >= 0 ? '&' : '?') + 'action=words&t=' + Date.now() : '');
    function fromJson() { D.source = 'json'; return getJSON(c.words).then(function (j) { return Array.isArray(j) ? j : j.words; }); }
    var pW = sheetUrl
      ? fetch(sheetUrl).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
          .then(function (t) { var ws = D.csvToWords(t); if (!ws.length) throw new Error('trang "Bảng từ" chưa có từ nào'); D.source = 'sheet'; D.sourceNote = ''; return ws; })
          .catch(function (e) { D.sourceNote = 'Không đọc được Bảng từ trên Google Sheet (' + e.message + ') — đang dùng words.json'; return fromJson(); })
      : fromJson();
    // Nguồn bài đọc: (1) trang "Bài đọc" + "Đoạn vận dụng" trong Google Sheet, (2) readings.json dự phòng
    var readUrl = c.wordsFromSheet && CFG().webhookUrl && c.readingsFromSheet !== false
      ? CFG().webhookUrl + (CFG().webhookUrl.indexOf('?') >= 0 ? '&' : '?') + 'action=readings&t=' + Date.now() : '';
    function readingsFromJson() { D.readingsSource = 'json'; return getJSON(c.readings).then(function (j) { return j.readings || j; }); }
    var pR = readUrl
      ? fetch(readUrl).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
          .then(function (j) {
            var rs = (j && j.readings) || [];
            if (!j || !j.ok || !rs.length) throw new Error('trang "Bài đọc" chưa có bài nào');
            D.readingsSource = 'sheet'; D.readingsNote = ''; return rs;
          })
          .catch(function (e) { D.readingsNote = 'Không đọc được trang "Bài đọc" trên Google Sheet (' + e.message + ') — đang dùng readings.json'; return readingsFromJson(); })
      : readingsFromJson();
    return Promise.all([pW, pR]).then(function (res) { D.set(res[0], res[1]); return D; });
  };
  // Chương trình (PET/IELTS), nhánh (homework / class) và unit của một bộ từ. Để trống: IELTS · homework.
  D.PROGRAMS = ['PET', 'IELTS'];
  D.parsePrograms = function (str) {
    var out = [];
    String(str || '').split(/[;,|\s]+/).forEach(function (x) { x = x.toUpperCase(); if (D.PROGRAMS.indexOf(x) >= 0 && out.indexOf(x) < 0) out.push(x); });
    return out;
  };
  function normalizeReading(r) {
    r.program = D.parsePrograms(r.program)[0] || (r.program ? String(r.program).trim() : 'IELTS');
    r.branch = 'homework';   // quy ước HW/CW nằm ở mã bài (hw-…/cw-…); cột branch không còn dùng nữa nên bỏ qua giá trị trong Sheet
    r.unit = String(r.unit || '').trim();
    return r;
  }
  D.set = function (words, readings) {
    D.words = words.map(normalizeWord);
    D.byId = {}; D.words.forEach(function (w) { D.byId[w.id] = w; });
    D.readings = (readings || []).map(normalizeReading);
    D.readingsById = {}; D.readings.forEach(function (r) { D.readingsById[r.id] = r; });
    D.warnings = D.validate(D.words, D.readings);
  };
  /* Mã bộ từ cũ → mã mới (2026-12-23): testN-partM → hw-testN-reading-partM. Chỉ đổi khi mã cũ KHÔNG còn trong dữ liệu mà mã mới có
     (Sheet chưa đổi mã thì web vẫn chạy bằng mã cũ; đổi xong thì liên kết/tiến độ cũ vẫn dùng được). */
  D.canonId = function (id) {
    id = String(id || '');
    var pp = D.parsePartId(id); if (pp) return D.partId(D.canonId(pp.set), pp.k);
    if (D.readingsById[id]) return id;
    var m = /^test(\d+)-part(\d+)$/i.exec(id), nid = m && 'hw-test' + m[1] + '-reading-part' + m[2];
    if (nid && D.readingsById[nid]) return nid;
    var c = /^cw[\s-]*test[\s-]*(\d+)$/i.exec(id), cid = c && 'cw-test' + c[1];   // "CW test1" → cw-test1
    return cid && D.readingsById[cid] ? cid : id;
  };
  D.wordsOfReading = function (rid) {
    return D.words.filter(function (w) { return w.readings.indexOf(rid) >= 0; })
      .sort(function (a, b) { return (a.type === b.type ? 0 : a.type === 'core' ? -1 : 1); });
  };
  /* ---- Chia "phần" cho bộ lớn (2026-12-26): mỗi phần tối đa `parts.maxWords` từ, chia đều, theo thứ tự xuất hiện trong bài đọc ---- */
  D.partId = function (setId, k) { return setId + '~p' + k; };
  D.parsePartId = function (id) { var m = /^(.*)~p(\d+)$/.exec(String(id || '')); return m ? { set: m[1], k: +m[2] } : null; };
  /* Từ dễ nhầm (cột contrast = các từ cùng nhóm, cách nhau ;) luôn nằm CÙNG MỘT phần: gom thành "khối" rồi mới cắt (Uyên chốt 2026-12-26). */
  function groupUnits(pos) {
    var byKey = {}, parent = pos.map(function (_, i) { return i; });
    pos.forEach(function (x, i) { byKey[x.w.word.toLowerCase()] = i; byKey[x.w.id] = i; });
    function find(a) { while (parent[a] !== a) a = parent[a] = parent[parent[a]]; return a; }
    pos.forEach(function (x, i) {
      (x.w.contrast || []).forEach(function (t) {
        var k = byKey[String(t).trim().toLowerCase()]; if (k == null) k = byKey[String(t).trim().toLowerCase().replace(/\s+/g, '-')];
        if (k != null && k !== i) parent[find(i)] = find(k);
      });
    });
    var groups = {}, order = [];
    pos.forEach(function (x, i) { var r = find(i); if (!groups[r]) { groups[r] = { items: [], p: x.p, i: x.i }; order.push(groups[r]); } groups[r].items.push(x); });
    return order.sort(function (a, b) { return a.p - b.p || a.i - b.i; });
  }
  // Cắt các khối thành phần ≤ max từ, kích cỡ gần bằng nhau (không có nhóm thì ra đúng 17+16+16 như chia đều, phần đầu nhỉnh hơn). Không cắt được → null.
  function cutParts(units, total, max) {
    var n = Math.ceil(total / max), out = [], k = 0, cur = [], left = total, partsLeft = n;
    for (var u = 0; u < units.length; u++) {
      var size = units[u].items.length, target = Math.ceil(left / partsLeft);
      if (cur.length && partsLeft > 1 && cur.length + size > target && !(cur.length + size <= max && (cur.length + size - target) < (target - cur.length))) {
        out.push(cur); left -= cur.length; partsLeft--; cur = [];
      }
      cur = cur.concat(units[u].items);
    }
    if (cur.length) out.push(cur);
    return out.every(function (c) { return c.length <= max; }) && out.length <= n + 1 ? out : null;
  }
  D.splitParts = function (rd, maxWords) {
    var max = maxWords || (CFG().parts && CFG().parts.maxWords) || 20;
    if (rd._parts && rd._partsMax === max) return rd._parts;
    var all = D.words.filter(function (w) { return w.readings.indexOf(rd.id) >= 0; });   // thứ tự trên Sheet
    var res;
    if (all.length <= max) res = [D.wordsOfReading(rd.id)];
    else {
      var text = (rd.text || []).join('\n'), last = 0;
      var pos = all.map(function (w, i) {
        var m = U.findMatches(text, w);
        if (m.length) last = m[0].start;                // không thấy trong bài: giữ vị trí của từ đứng trước trên Sheet
        return { w: w, p: last, i: i };
      });
      pos.sort(function (a, b) { return a.p - b.p || a.i - b.i; });
      res = cutParts(groupUnits(pos), all.length, max);
      if (!res) res = cutParts(pos.map(function (x) { return { items: [x], p: x.p, i: x.i }; }), all.length, max);   // nhóm quá lớn: bỏ qua nhóm
      res = res.map(function (chunk) {
        return chunk.map(function (x, i) { return { w: x.w, i: i }; })
          .sort(function (a, b) { return (a.w.type === b.w.type ? 0 : a.w.type === 'core' ? -1 : 1) || a.i - b.i; }).map(function (x) { return x.w; });
      });
    }
    rd._parts = res; rd._partsMax = max;
    return res;
  };
  // opt = { programs: ['PET'] } — từ thuộc chương trình nào = chương trình của các bài chứa nó (từ chưa gắn bài: hiện cho mọi chương trình)
  D.programsOfWord = function (w) {
    var out = [];
    w.readings.forEach(function (rid) { var r = D.readingsById[rid]; if (r && out.indexOf(r.program) < 0) out.push(r.program); });
    return out;
  };
  D.coreWords = function (opt) {
    opt = opt || {};
    return D.words.filter(function (w) {
      if (w.type !== 'core') return false;
      if (!opt.programs || !opt.programs.length) return true;
      var ps = D.programsOfWord(w);
      return !ps.length || ps.some(function (p) { return opt.programs.indexOf(p) >= 0; });
    });
  };
  D.findByForm = function (str) {
    var s = str.toLowerCase();
    for (var i = 0; i < D.words.length; i++) if (U.allForms(D.words[i]).indexOf(s) >= 0) return D.words[i];
    return null;
  };
  // Các câu ví dụ MỚI của một từ (tối đa 3: ex_new, ex_new2, ex_new3). Mỗi cấp vận dụng dùng một câu khác nhau.
  U.exList = function (w) { return [w.exNew, w.exNew2, w.exNew3].filter(function (x) { return x && String(x).trim(); }); };
  // Cụm (chunk) có nằm trong câu không? Chấp nhận chia dạng từ (devote → devotes) và chèn thêm từ (ask for the artist's permission).
  U.chunkHolds = function (sentence, chunk) {
    function tk(x) { return String(x || '').toLowerCase().replace(/\[\[|\]\]/g, '').replace(/[’‘`]/g, "'").replace(/'s\b/g, '').replace(/[^a-z' -]/g, ' ').split(/[\s]+/).filter(Boolean); }
    var st = tk(sentence), ct = tk(chunk);
    var ign = ' be is are am a an the it do doing have your my his her their our ';      // từ chức năng bị bỏ qua khi so khớp
    ct = ct.filter(function (c) { return ign.indexOf(' ' + c + ' ') < 0; });
    return ct.length > 0 && ct.every(function (c) { return st.some(function (x) { return x === c || (c.length >= 4 && x.indexOf(c.slice(0, Math.max(3, c.length - 2))) === 0); }); });
  };
  // k = 0,1,2: câu theo thứ tự cấp (thiếu thì lấy vòng lại); k = null: ngẫu nhiên
  U.exAt = function (w, k) {
    var a = U.exList(w); if (!a.length) return '';
    if (k == null) return a[Math.floor(U.rand() * a.length)];
    return a[k % a.length];
  };
  // câu ví dụ lấy từ bài đọc (chỉ cho flashcard): nhập tay hoặc tự cắt từ bài
  D.exampleFor = function (w, readingId) {
    if (w.exReading) {
      if (typeof w.exReading === 'string') return w.exReading;
      if (readingId && w.exReading[readingId]) return w.exReading[readingId];
    }
    var rids = readingId ? [readingId] : w.readings;
    if (!readingId && w.exReading && typeof w.exReading === 'object') {
      var k = Object.keys(w.exReading)[0]; if (k) return w.exReading[k];
    }
    for (var i = 0; i < rids.length; i++) {
      var r = D.readingsById[rids[i]]; if (!r) continue;
      var sents = U.sentences((r.text || []).join(' '));
      for (var j = 0; j < sents.length; j++) if (U.findMatches(sents[j], w).length) return sents[j];
    }
    return '';
  };
  D.validate = function (words, readings) {
    var out = [], ids = {};
    function add(level, id, msg) { out.push({ level: level, id: id, msg: msg }); }
    var rids = {}; (readings || []).forEach(function (r) { rids[r.id] = r; });
    words.forEach(function (w) {
      if (ids[w.id]) add('error', w.id, 'Trùng mã từ'); ids[w.id] = 1;
      ['ipa', 'pos', 'en', 'vi'].forEach(function (k) { if (!w[k]) add('warn', w.id, 'Thiếu ' + k); });
      if (w.en && new RegExp('\\b' + U.escRe(w.word) + '\\b', 'i').test(w.en)) add('warn', w.id, 'Nghĩa tiếng Anh có chứa chính từ đó (lộ đáp án ở câu "cho nghĩa chọn từ")');
      if (w.distractors.length < 3) add('warn', w.id, 'Đáp án nhiễu < 3 (hệ thống sẽ tự bù từ bảng từ)');
      if (!w.readings.length) add('warn', w.id, 'Chưa gắn bài Reading nào (chỉ xuất hiện trong kho core)');
      w.readings.forEach(function (rid) { if (!rids[rid]) add('error', w.id, 'Bài Reading "' + rid + '" không có trong danh sách bài đọc (trang "Bài đọc" hoặc readings.json)'); });
      if (w.type === 'core') {
        var exs = U.exList(w);
        if (!exs.length) add('warn', w.id, 'Từ core chưa có câu ví dụ MỚI (cần cho Vận dụng)');
        if (w.chunk && w.exNew && !U.chunkHolds(w.exNew, w.chunk)) add('warn', w.id, 'Cụm cần chép 1 "' + w.chunk + '" không nằm trong ex_new — cấp Chép cụm/câu sẽ cho chép cụm rồi một câu không chứa cụm');
        if (w.chunk2 && !(w.exNew && U.chunkHolds(w.exNew, w.chunk2)) && !(w.exNew2 && U.chunkHolds(w.exNew2, w.chunk2))) add('warn', w.id, 'Cụm cần chép 2 "' + w.chunk2 + '" không nằm trong ex_new hay ex_new2');
        else {
          if (exs.length < 3) add('warn', w.id, 'Chỉ có ' + exs.length + '/3 câu ví dụ MỚI (ex_new, ex_new2, ex_new3) — các cấp vận dụng sẽ phải dùng lại câu giống nhau');
          exs.forEach(function (ex, xi) {
            var segs = U.parseGaps(ex, w.id), bl = segs.filter(function (s) { return s.t === 'blank'; });
            if (bl.length !== 1) add('error', w.id, 'Câu ví dụ MỚI #' + (xi + 1) + ' phải có đúng 1 chỗ trống dạng [[từ]]');
            else {
              var slot = U.slotOf(bl[0].form, w);
              if (slot == null) add('warn', w.id, 'Câu #' + (xi + 1) + ': dạng "' + bl[0].form + '" khác họ -s/-ed/-ing nên chỉ dùng được ở cloze, không đưa vào trắc nghiệm');
            }
          });
          if (new Set(exs.map(function (x) { return x.toLowerCase(); })).size < exs.length) add('warn', w.id, 'Có câu ví dụ MỚI trùng nhau');
          // câu ví dụ MỚI không được giống câu đã thấy ở flashcard / bài đọc: nếu giống thì Vận dụng chỉ là nhìn lại câu cũ
          var seen = [];
          if (w.exReading) { if (typeof w.exReading === 'string') seen.push(w.exReading); else Object.keys(w.exReading).forEach(function (k) { seen.push(w.exReading[k]); }); }
          w.readings.forEach(function (rid) {
            var rr = rids[rid]; if (!rr) return;
            U.sentences((rr.text || []).join(' ')).forEach(function (sn) { if (U.findMatches(sn, w).length) seen.push(sn); });
          });
          var sk = function (t) { return U.norm(String(t).replace(/\[\[([^@\]|]+)[^\]]*\]\]/g, '$1')).replace(/[^a-z0-9' ]/g, ' ').replace(/\s+/g, ' ').trim(); };
          var seenK = seen.map(sk).filter(Boolean);
          exs.forEach(function (ex, xi) { var k = sk(ex); if (k && seenK.indexOf(k) >= 0) add('warn', w.id, 'Câu ví dụ MỚI #' + (xi + 1) + ' giống câu đã thấy ở flashcard hoặc bài đọc — Vận dụng sẽ chỉ là nhìn lại câu cũ, hãy viết câu khác'); });
        }
        if (!w.synonyms.length) add('warn', w.id, 'Từ core chưa có từ/cụm đồng nghĩa (cần cho cloze Vận dụng 4)');
      }
    });
    var byVi = {};   // hai từ cùng nghĩa Việt: học sinh khó phân biệt, câu ghép/trắc nghiệm dễ mơ hồ
    words.forEach(function (w) { var k = U.norm(w.vi || ''); if (k) (byVi[k] = byVi[k] || []).push(w); });
    Object.keys(byVi).forEach(function (k) {
      if (byVi[k].length > 1) byVi[k].forEach(function (w) {
        add('warn', w.id, 'Nghĩa Việt "' + w.vi + '" trùng với: ' + byVi[k].filter(function (x) { return x !== w; }).map(function (x) { return x.word; }).join(', ') + ' — hãy sửa nghĩa Việt cho khác nhau hoặc ghi cột contrast/contrast_note');
      });
    });
    (readings || []).forEach(function (r) {
      var txt = (r.text || []).join('\n');
      var ws = words.filter(function (w) { return w.readings.indexOf(r.id) >= 0; });
      if (D.PROGRAMS.indexOf(r.program) < 0) add('warn', r.id, 'Chương trình "' + r.program + '" không hợp lệ (chỉ nhận PET hoặc IELTS)');
      if (r.branch === 'class') add('warn', r.id, 'Bộ từ nhánh "class" (sách học tại lớp) chưa được hỗ trợ trên web — bộ này tạm ẩn với học sinh');
      if (!txt && r.branch !== 'class') add('warn', r.id, 'Bài đọc chưa có nội dung (text)');
      ws.forEach(function (w) { if (txt && !U.findMatches(txt, w).length) add('warn', w.id, 'Không tìm thấy trong bài "' + r.id + '" (kể cả dạng biến đổi)'); });
      (r.apply || []).forEach(function (b, bi) {
        var segs = U.parseGaps(b.text || '', null);
        segs.filter(function (s) { return s.t === 'blank'; }).forEach(function (s) {
          var w = words.filter(function (x) { return x.id === s.wid; })[0];
          if (!w) add('error', r.id, 'Đoạn vận dụng #' + (bi + 1) + ': chỗ trống [[' + s.form + '@' + s.wid + ']] trỏ tới từ không tồn tại');
          else if (w.type !== 'core') add('warn', r.id, 'Đoạn vận dụng #' + (bi + 1) + ': "' + w.id + '" là từ topic (topic chỉ luyện đến Thông hiểu)');
        });
        (r.text || []).forEach(function (p) {
          var sn = U.sentences(b.text || '');
          sn.forEach(function (s) { if (s.length > 40 && p.indexOf(s.replace(/\[\[([^@\]|]+)[^\]]*\]\]/g, '$1')) >= 0) add('error', r.id, 'Đoạn vận dụng #' + (bi + 1) + ' dùng NGUYÊN VĂN câu của bài gốc'); });
        });
      });
      var coreIds = ws.filter(function (w) { return w.type === 'core'; }).map(function (w) { return w.id; });
      var inApply = {};
      (r.apply || []).forEach(function (b) { U.parseGaps(b.text || '').forEach(function (s) { if (s.t === 'blank') inApply[s.wid] = 1; }); });
      if ((r.apply || []).length) {
        coreIds.forEach(function (id) { if (!inApply[id]) add('warn', r.id, 'Từ core "' + id + '" chưa có chỗ trống nào trong các đoạn vận dụng'); });
        if (V.Act && V.Act.passagePlan) {                      // mỗi cấp vận dụng 2–4 nên có đoạn văn RIÊNG
          var pl = V.Act.passagePlan({ reading: r, words: ws }, true);
          ['app2', 'app3', 'app4'].forEach(function (lv) {
            if (pl.reused[lv].length) add('warn', r.id, 'Vận dụng ' + lv.slice(3) + ' phải dùng lại đoạn văn của cấp khác để phủ hết từ (' + pl.reused[lv].join(', ') + '). Cần thêm đoạn văn mới (gắn "for": ["' + lv + '"]).');
            if (pl.missing[lv].length) add('warn', r.id, 'Vận dụng ' + lv.slice(3) + ' không có chỗ trống cho: ' + pl.missing[lv].join(', '));
          });
        }
      } else if (r.program !== 'PET') add('warn', r.id, 'Chưa có đoạn văn vận dụng — các cấp vận dụng dùng CÂU ĐƠN (ex_new: trắc nghiệm, ex_new2: sửa lỗi, ex_new3: điền tự do) và không có cấp "đoạn văn"');   // PET dùng câu ví dụ mới theo thiết kế nên không cảnh báo
    });
    return out;
  };

  /* ============================================================
     ÂM THANH
     ============================================================ */
  var A = V.Audio = { _tok: 0, _cur: null, failures: 0 };
  A.ttsOk = function () { return 'speechSynthesis' in global && typeof global.SpeechSynthesisUtterance !== 'undefined'; };
  A.stop = function () {
    A._tok++;
    try { if (A._cur) { A._cur.pause(); A._cur = null; } } catch (e) { /* bỏ qua */ }
    try { if (A.ttsOk()) global.speechSynthesis.cancel(); } catch (e2) { /* bỏ qua */ }
  };
  function voiceFor(lang) {
    try {
      var vs = global.speechSynthesis.getVoices() || [], l = lang.toLowerCase(), i;
      for (i = 0; i < vs.length; i++) if (vs[i].lang && vs[i].lang.toLowerCase().replace('_', '-') === l) return vs[i];
      for (i = 0; i < vs.length; i++) if (vs[i].lang && vs[i].lang.toLowerCase().indexOf(l.slice(0, 2)) === 0) return vs[i];
    } catch (e) { /* bỏ qua */ }
    return null;
  }
  // phát 1 lần → Promise<boolean> (true = đã phát xong)
  A.play = function (w, opts) {
    opts = opts || {};
    A.stop();
    var my = A._tok, ac = CFG().audio;
    return new Promise(function (resolve) {
      var done = false, tm;
      function fin(ok) {
        if (done) return; done = true; clearTimeout(tm);
        if (!ok && my === A._tok) A.failures++;      // bị dừng chủ động thì không tính là lỗi thiết bị
        resolve(ok && my === A._tok);
      }
      var useMp3 = w.audio && ac.mode !== 'tts';
      function viaTTS() {
        if (!A.ttsOk() || ac.mode === 'mp3') return fin(false);
        try {
          var u = new global.SpeechSynthesisUtterance(w.word);
          u.lang = ac.lang; u.rate = opts.rate || ac.rate;
          var v = voiceFor(ac.lang); if (v) u.voice = v;
          u.onend = function () { fin(true); };
          u.onerror = function () { fin(false); };
          tm = setTimeout(function () { fin(false); }, 2500 + w.word.length * 400);
          global.speechSynthesis.speak(u);
        } catch (e) { fin(false); }
      }
      if (useMp3) {
        var a = new Audio(/^(https?:)?\/\//.test(w.audio) || w.audio.charAt(0) === '/' ? w.audio : ac.basePath + w.audio);
        A._cur = a;
        a.onended = function () { fin(true); };
        a.onerror = function () { if (ac.mode === 'auto') viaTTS(); else fin(false); };
        tm = setTimeout(function () { fin(false); }, 15000);
        var p = a.play();
        if (p && p.catch) p.catch(function () { if (ac.mode === 'auto') viaTTS(); else fin(false); });
      } else viaTTS();
    });
  };
  // đọc một đoạn văn bản bất kỳ bằng TTS → Promise<boolean> (true = đọc xong). Dùng cho Nhận biết 1 mức 2.
  A.speakOk = function () { return A.ttsOk() && CFG().audio.mode !== 'mp3'; };
  A.speak = function (text, opts) {
    opts = opts || {};
    A.stop();
    var my = A._tok, ac = CFG().audio;
    return new Promise(function (resolve) {
      var done = false, tm;
      function fin(ok) {
        if (done) return; done = true; clearTimeout(tm);
        if (!ok && my === A._tok) A.failures++;
        resolve(ok && my === A._tok);
      }
      if (!A.speakOk()) return fin(false);
      try {
        var u = new global.SpeechSynthesisUtterance(text);
        u.lang = ac.lang; u.rate = opts.rate || (CFG().listen && CFG().listen.rate) || ac.rate;
        var v = voiceFor(ac.lang); if (v) u.voice = v;
        u.onend = function () { fin(true); };
        u.onerror = function () { fin(false); };
        tm = setTimeout(function () { fin(false); }, 4000 + text.length * 120);
        global.speechSynthesis.speak(u);
      } catch (e) { fin(false); }
    });
  };
  A.available = function (w) { var ac = CFG().audio; return !!((w.audio && ac.mode !== 'tts') || (A.ttsOk() && ac.mode !== 'mp3')); };

  /* ============================================================
     TIẾN ĐỘ (localStorage + tuỳ chọn đồng bộ Sheet)
     ============================================================ */
  var S = V.Store = { user: null, d: null, _mem: {}, _t: null };
  function lsGet(k) { try { return global.localStorage.getItem(k); } catch (e) { return S._mem[k] || null; } }
  function lsSet(k, v) { try { global.localStorage.setItem(k, v); } catch (e) { S._mem[k] = v; } }
  U.lsGet = lsGet; U.lsSet = lsSet;
  S.keyOf = function (u) { return 'vocab.v1.' + U.norm(u.classCode) + '.' + U.norm(u.name) + (u.teacher ? '.T' : ''); };
  S.init = function (user) {
    S.user = user;
    var raw = lsGet(S.keyOf(user));
    try { S.d = raw ? JSON.parse(raw) : null; } catch (e) { S.d = null; }
    if (!S.d || S.d.v !== 1) S.d = { v: 1, words: {}, runs: {}, core: { active: null, history: [] }, updated: 0 };
  };
  S.save = function () {
    S.d.updated = Date.now();
    lsSet(S.keyOf(S.user), JSON.stringify(S.d));
    if (CFG().syncProgress && CFG().webhookUrl && !S.user.teacher) {
      clearTimeout(S._t); S._t = setTimeout(S.push, 4000);
    }
  };
  S.reset = function () { S.d = { v: 1, words: {}, runs: {}, core: { active: null, history: [] }, updated: 0 }; S.save(); };
  S.word = function (id) {
    var w = S.d.words[id];
    if (!w) w = S.d.words[id] = { id: id, lv: {}, wrongTotal: 0, unsure: 0, audioHeard: false, firstSeen: Date.now(), lastSeen: Date.now(), rev: null };
    return w;
  };
  S.peek = function (id) { return S.d.words[id] || null; };
  S.run = function (rid) {
    var r = S.d.runs[rid];
    if (!r) r = S.d.runs[rid] = { levels: {}, created: Date.now() };
    return r;
  };
  S.lvl = function (rid, key) {
    var r = S.run(rid);
    if (!r.levels[key]) r.levels[key] = { attempts: 0, passed: false, bestAcc: 0, scopes: {}, doneAt: null };
    return r.levels[key];
  };
  // Học sinh chọn LÀM LẠI một cấp: xoá kết quả của cấp đó (thống kê từng từ và lịch sử trên Sheet vẫn giữ).
  // scope = 'core'|'topic'|'both' cho cấp có phạm vi; types = các loại từ có trong bộ này.
  S.resetLevel = function (rid, key, scope, types) {
    var r = S.run(rid), lv = r.levels[key];
    r.redos = r.redos || {}; r.redos[key] = (r.redos[key] || 0) + 1;
    if (!lv) { S.save(); return r.redos[key]; }
    var sc = lv.scopes || {};
    if (scope && scope !== 'both' && sc.both) { (types || []).forEach(function (t) { sc[t] = true; }); delete sc.both; }
    if (!scope || scope === 'both') sc = {}; else delete sc[scope];
    lv.scopes = sc; lv.passed = false; lv.valve = false; lv.attempts = 0; lv.bestAcc = 0; lv.doneAt = null;
    S.save(); return r.redos[key];
  };
  S.redoCount = function (rid, key) { var r = S.d.runs[rid]; return (r && r.redos && r.redos[key]) || 0; };
  // ghi 1 lượt cho 1 từ ở 1 cấp. first = đây là lượt đầu tiên của lần làm cấp này
  S.recordRound = function (id, levelKey, st) {
    var w = S.word(id), L = w.lv[levelKey] || (w.lv[levelKey] = { tries: 0, wrong: 0, firstTry: null, last: 0 });
    L.tries++; L.wrong += st.wrong; L.last = Date.now();
    if (st.first && L.firstTry == null) L.firstTry = (st.wrong === 0 && st.ok);
    w.wrongTotal += st.wrong; w.lastSeen = Date.now();
    if (levelKey !== 'rev' && levelKey !== 'copy' && st.first && (st.wrong > 0 || !st.ok)) S.scheduleReview(id);
    // từ làm ĐÚNG ngay lần đầu ở cấp thông hiểu cũng vào lịch ôn (bắt đầu ở mốc goodStartStep, vd. 3 ngày)
    else if ((levelKey === 'cmp1' || levelKey === 'cmp2') && st.first && st.wrong === 0 && st.ok) S.scheduleReview(id, true);
  };
  // các mốc ôn (ngày) theo loại từ: core dài hơn topic. Chấp nhận cả dạng mảng cũ.
  S.intervals = function (id) {
    var iv = CFG().review.intervalsDays;
    if (Array.isArray(iv)) return iv;
    var d = V.Data && V.Data.byId && V.Data.byId[id];
    return (d && d.type === 'topic' ? iv.topic : iv.core) || iv.core || [1, 3, 7];
  };
  // good = true: từ đúng ngay lần đầu (chỉ xếp lịch nếu từ chưa từng có lịch)
  S.scheduleReview = function (id, good) {
    var w = S.word(id), iv = S.intervals(id);
    if (good) {
      if (w.rev) return;
      var st = Math.min(CFG().review.goodStartStep == null ? 1 : CFG().review.goodStartStep, iv.length - 1);
      w.rev = { active: true, step: st, next: Date.now() + iv[st] * DAY, last: null, src: 'good' };
      return;
    }
    if (!w.rev || !w.rev.active) w.rev = { active: true, step: 0, next: Date.now() + iv[0] * DAY, last: null, src: 'wrong' };
  };
  S.reviewResult = function (id, ok) {
    var w = S.word(id), iv = S.intervals(id);
    if (!w.rev) w.rev = { active: true, step: 0, next: 0, last: null, src: 'wrong' };
    w.rev.last = Date.now();
    if (ok) {
      w.rev.step++;
      if (w.rev.step >= iv.length) { w.rev.active = false; w.rev.next = null; }
      else { w.rev.active = true; w.rev.next = Date.now() + iv[w.rev.step] * DAY; }
    } else { w.rev.step = 0; w.rev.active = true; w.rev.src = 'wrong'; w.rev.next = Date.now() + iv[0] * DAY; }
  };
  S.dueIds = function (now) {
    now = now || Date.now();
    return Object.keys(S.d.words).filter(function (id) {
      var w = S.d.words[id]; return V.Data.byId[id] && w.rev && w.rev.active && w.rev.next != null && w.rev.next <= now;
    });
  };
  S.activeRevIds = function () {
    return Object.keys(S.d.words).filter(function (id) { var w = S.d.words[id]; return V.Data.byId[id] && w.rev && w.rev.active; });
  };
  S.nextDue = function () {
    var t = null;
    S.activeRevIds().forEach(function (id) { var n = S.d.words[id].rev.next; if (n != null && (t == null || n < t)) t = n; });
    return t;
  };
  S.wordStatus = function (id) {
    var w = S.peek(id);
    if (!w || !Object.keys(w.lv).length) return 'new';
    if (w.rev && w.rev.active) return 'learning';
    return 'solid';
  };
  /* --- đồng bộ (tuỳ chọn) --- */
  S.remoteKey = function () { return S.user.classCode + '|' + U.norm(S.user.name); };
  S.push = function () {
    V.Logger.send({ type: 'vocab_progress', key: S.remoteKey(), student: S.user.name, classCode: S.user.classCode, updated: S.d.updated, data: JSON.stringify(S.d) });
  };
  S.pull = function () {
    var url = CFG().webhookUrl;
    if (!CFG().syncProgress || !url || S.user.teacher) return Promise.resolve(false);
    return fetch(url + (url.indexOf('?') < 0 ? '?' : '&') + 'action=progress&key=' + encodeURIComponent(S.remoteKey()))
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || !j.ok || !j.data) return false;
        var rem = typeof j.data === 'string' ? JSON.parse(j.data) : j.data;
        S.merge(rem); S.save(); return true;
      }).catch(function () { return false; });
  };
  S.merge = function (rem) {
    if (!rem || rem.v !== 1) return;
    Object.keys(rem.words || {}).forEach(function (id) {
      var a = S.d.words[id], b = rem.words[id];
      if (!a || (b.lastSeen || 0) > (a.lastSeen || 0)) S.d.words[id] = b;
      else if (a && b.audioHeard) a.audioHeard = true;
    });
    Object.keys(rem.runs || {}).forEach(function (rid) {
      var a = S.d.runs[rid], b = rem.runs[rid];
      if (!a) { S.d.runs[rid] = b; return; }
      Object.keys(b.levels || {}).forEach(function (k) {
        var x = a.levels[k], y = b.levels[k];
        if (!x || (y.doneAt || 0) > (x.doneAt || 0) || (y.attempts || 0) > (x.attempts || 0)) a.levels[k] = y;
      });
    });
    if (rem.core && rem.core.active && (!S.d.core.active || rem.core.active.created > S.d.core.active.created)) S.d.core.active = rem.core.active;
    if (rem.core && (rem.core.history || []).length > S.d.core.history.length) S.d.core.history = rem.core.history;
  };

  /* ============================================================
     GHI SHEET (có hàng đợi gửi lại khi mất mạng)
     ============================================================ */
  var L = V.Logger = { enabled: function () { return !!CFG().webhookUrl; }, sent: [] };
  L.sent = [];
  function outbox() { try { return JSON.parse(lsGet('vocab.outbox') || '[]'); } catch (e) { return []; } }
  function setOutbox(a) { lsSet('vocab.outbox', JSON.stringify(a.slice(-200))); }
  L.post = function (payload) {
    return fetch(CFG().webhookUrl, {
      method: 'POST', mode: 'no-cors', keepalive: payload.type !== 'vocab_progress',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload)
    });
  };
  L.send = function (payload) {
    L.sent.push(payload);
    if (!L.enabled()) return Promise.resolve(false);
    return L.post(payload).then(function () { return true; }).catch(function () {
      var o = outbox(); o.push(payload); setOutbox(o); return false;
    });
  };
  L.flush = function () {
    if (!L.enabled()) return;
    var o = outbox(); if (!o.length) return;
    setOutbox([]);
    o.forEach(function (p) { L.send(p); });
  };
  global.addEventListener && global.addEventListener('online', function () { L.flush(); });

  /* ---- bộ đếm chuyển tab (chỉ dùng visibilitychange để không đếm đúp) ---- */
  V.tabSwitches = 0;
  document.addEventListener('visibilitychange', function () { if (document.hidden) V.tabSwitches++; });
})(window);
