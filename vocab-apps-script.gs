/**
 * vocab-apps-script.gs — Ghi kết quả hệ thống Từ vựng vào Google Sheet RIÊNG
 *
 * Các trang (tab) tự tạo:
 *   "Từ vựng"              mỗi lượt làm một cấp = 1 dòng (bắt đầu → cập nhật khi xong)
 *   "Từ vựng - chi tiết"   mỗi từ × mỗi cấp = 1 dòng (sai mấy lần, đúng ngay lần đầu hay không)
 *   "Từ vựng - tiến độ"    tiến độ ôn cách quãng (chỉ dùng khi bật syncProgress trong vocab-config.js)
 *   "Từ khó"               bảng tổng hợp từ khó của cả lớp (menu: Ruby Từ vựng → Cập nhật bảng Từ khó)
 *   "Bảng từ"              NƠI NHẬP TỪ VỰNG (mỗi từ một dòng) — web app đọc thẳng từ trang này
 *   "Ôn tập"               giáo viên xem ai đã ôn hôm nay, ai có từ đến hạn mà chưa ôn (menu: Ruby Từ vựng → Cập nhật trang Ôn tập;
 *                          cần bật syncProgress trong vocab-config.js để biết số từ đến hạn)
 *   "Core"                 danh sách từ core, TỰ CẬP NHẬT từ "Bảng từ" (công thức, không cần bấm gì)
 *   "Bài đọc"              mỗi bộ từ một dòng: mã, tên, CHƯƠNG TRÌNH (PET/IELTS), NHÁNH (homework/class), UNIT, văn bản bài đọc
 *   "Đoạn vận dụng"        các đoạn văn mới cho Vận dụng 2–4 (tuỳ chọn; không có thì web dùng câu ví dụ mới)
 *   "Giáo viên"            mã giáo viên · chương trình được phép (PET / IELTS / PET;IELTS) · mật khẩu · tên · lớp phụ trách
 *   "Lớp"                  mã lớp học sinh · chương trình (PET / IELTS)
 *   "Giao từ"              từ giáo viên đã giao cho từng lớp (giáo viên bấm Giao trên web, tự ghi vào đây)
 *   "Mã học sinh"          danh sách học sinh: mã · tên · lớp (quản lý tự nhập; mã trùng sẽ tô đỏ)
 *
 * SAU KHI DÁN CODE MỚI: chạy menu "Ruby Từ vựng → Cập nhật định dạng các trang" (không xoá dữ liệu), rồi
 * Triển khai → Quản lý bản triển khai → Chỉnh sửa → Phiên bản mới.
 *
 * CÁCH CÀI (làm một lần):
 *  1. Tạo Google Sheet MỚI (đặt tên ví dụ "Kết quả Từ vựng").
 *  2. Menu Tiện ích mở rộng → Apps Script → xoá code mẫu → dán toàn bộ file này → Lưu.
 *  3. Triển khai → Tùy chọn triển khai mới → loại "Ứng dụng web":
 *       Thực thi với tư cách: Tôi   |   Người có quyền truy cập: Bất kỳ ai   → Triển khai → Cấp quyền.
 *  4. Copy đường dẫn kết thúc bằng /exec → dán vào webhookUrl trong vocab-config.js.
 *  5. Chạy menu "Ruby Từ vựng → Tạo trang Bảng từ & Core" (một lần) rồi nhập từ vào trang "Bảng từ".
 *  6. Sau này sửa code: Triển khai → Quản lý bản triển khai → Chỉnh sửa → Phiên bản mới (giữ nguyên đường dẫn /exec).
 */

var TZ = 'Asia/Ho_Chi_Minh';
var SH_SUM = 'Từ vựng', SH_DET = 'Từ vựng - chi tiết', SH_PRO = 'Từ vựng - tiến độ', SH_HARD = 'Từ khó';
var SH_WORDS = 'Bảng từ', SH_CORE = 'Core', SH_REV = 'Ôn tập';
/** true = học sinh vào được chỉ bằng họ tên tự gõ + MÃ LỚP (cách cũ, KHÔNG cần mã học sinh). Để false: bắt buộc đúng cả mã học sinh lẫn mã lớp. */
var STUDENT_LOGIN_BY_CLASS_CODE = false;
var SH_READ = 'Bài đọc', SH_APPLY = 'Đoạn vận dụng', SH_TEACH = 'Giáo viên', SH_CLASS = 'Lớp', SH_STUDENT = 'Mã học sinh';
var PROGRAMS = ['PET', 'IELTS'];
// Trang "Bài đọc": mỗi bài một dòng. Trang "Đoạn vận dụng": mỗi đoạn một dòng. Dòng 1 = tiêu đề, dòng 2 = chú thích, dữ liệu từ dòng 3.
var H_READ = ['id', 'title', 'book', 'topic', 'theme', 'text', 'program', 'branch', 'unit'];
var H_READ_VN = ['Mã bài (viết liền, không dấu; bài PET dùng đúng mã bài Reading, vd: test3-part5)', 'Tên bài', 'Sách / nguồn', 'Chủ đề', 'Màu giao diện (tuỳ chọn, để trống cũng được)',
  'Văn bản bài đọc — mỗi đoạn một dòng (bấm Alt+Enter để xuống dòng trong ô)',
  'Chương trình: PET hoặc IELTS (trống = IELTS)', 'Nhánh: homework (từ vựng bài về nhà) hoặc class (sách học tại lớp). Trống = homework', 'Unit / nhóm hiển thị trên trang chủ (vd: Test 3)'];
var H_APPLY = ['reading', 'for', 'title', 'text'];
var H_APPLY_VN = ['Mã bài (trùng cột "Mã bài" ở trang Bài đọc)', 'Dùng cho cấp: 2, 3 hoặc 4 (để trống = hệ thống tự chia)', 'Tiêu đề đoạn',
  'Nội dung đoạn — chỗ trống viết [[dạng từ@mã-từ]], ví dụ [[reduces@reduce]]'];
// Tiêu đề cột của "Bảng từ" (giữ đúng thứ tự — app nhận theo tên cột)
var H_WORDS = ['word', 'ipa', 'pos', 'type', 'en', 'vi', 'ex_reading', 'ex_new', 'synonyms', 'distractors', 'family', 'readings', 'topic', 'audio', 'variants', 'ex_new2', 'ex_new3', 'chunk', 'chunk2', 'contrast', 'contrast_note'];
var H_WORDS_VN = ['Từ', 'Phiên âm', 'Loại từ', 'Loại (core/topic)', 'Nghĩa tiếng Anh (A2–B1)', 'Nghĩa tiếng Việt', 'Câu ví dụ trong bài đọc', 'Câu ví dụ MỚI (cho bài tập)',
  'Đồng nghĩa gợi ý (cách nhau ;)', 'Đáp án nhiễu (cách nhau ;)', 'Họ từ (cách nhau ;)', 'Mã bài Reading chứa từ (cách nhau ;)', 'Chủ đề', 'File audio (tuỳ chọn)', 'Biến thể chính tả (cách nhau ;)', 'Câu ví dụ MỚI thứ 2 (cho Vận dụng 2–3)', 'Câu ví dụ MỚI thứ 3 (cho Vận dụng 3)',
  'Cụm cần chép 1 (cấp Chép cụm/câu; chỉ từ core; trống = chỉ chép câu)', 'Cụm cần chép 2 (nếu có; câu của cụm 2 là ex_new2, trừ khi ex_new đã chứa cả hai cụm)',
  'Từ dễ nhầm (cách nhau ;): ghi các từ cùng nhóm; chia phần luôn để chung một phần', 'Ghi chú phân biệt (hiện ở mặt nghĩa của flashcard)'];
// Trang "Giáo viên" và "Lớp" (đăng nhập). Dòng 1 = tiêu đề, dòng 2 = chú thích, dữ liệu từ dòng 3.
var H_TEACH = ['code', 'program', 'password', 'name', 'classes'];
var H_TEACH_VN = ['Mã giáo viên (tên đăng nhập)', 'Chương trình được phép: PET, IELTS hoặc PET;IELTS', 'Mật khẩu (bắt buộc; chỉ quản lý sửa ở đây, giáo viên không tự đổi được)', 'Tên giáo viên (tuỳ chọn)', 'Lớp phụ trách: các mã lớp ở trang "Lớp", cách nhau dấu ; (ví dụ 72PETRB;73PETRB). Để trống = thấy mọi lớp cùng chương trình'];
var SH_ASSIGN = 'Giao từ', H_ASSIGN = ['class', 'set', 'word', 'date', 'by', 'open'];
var H_ASSIGN_VN = ['Mã lớp', 'Mã bộ từ (ví dụ test3-part2)', 'Từ đã giao (dấu - nghĩa là bộ này chưa giao từ nào)', 'Ngày giao', 'Giáo viên giao', 'Ngày mở theo phần (dòng có mã bộ dạng cw-test8~p2: now = mở ngay, d:2026-12-29 = từ ngày đó; để trống = tự động)'];
var H_STUDENT = ['code', 'name', 'class'];
var H_STUDENT_VN = ['Mã học sinh (mỗi học sinh một mã, không trùng)', 'Họ và tên học sinh', 'Lớp'];
var H_CLASS = ['class', 'program', 'name'];
var H_CLASS_VN = ['Mã lớp học sinh nhập khi đăng nhập', 'Chương trình: PET hoặc IELTS', 'Ghi chú / tên lớp'];

var H_SUM = ['Thời gian bắt đầu', 'Thời gian kết thúc', 'Tên học sinh', 'Mã lớp', 'Tên bài', 'Loại bộ từ', 'Cấp', 'Phạm vi', 'Số từ',
  'Số từ đúng ngay lần đầu', 'Độ chính xác lần đầu (%)', 'Số vòng', 'Kết quả', 'Từ sai', 'Số lần chuyển tab', 'Thời gian làm (giây)', 'Mã lượt', 'Chương trình', 'Mã học sinh'];
var H_DET = ['Thời gian', 'Tên học sinh', 'Mã lớp', 'Tên bài', 'Cấp', 'Mã từ', 'Từ', 'Loại', 'Số lần sai', 'Đúng ngay lần đầu', 'Chương trình'];
var CHUNK = 45000, MAX_CHUNKS = 8;

function sheetOf_(name, headers) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#ebe5ff');
    sh.setFrozenRows(1);
  } else if (sh.getLastColumn() < headers.length) {   // trang cũ thiếu cột mới (Chương trình…): bổ sung tiêu đề
    var have = sh.getLastColumn();
    sh.getRange(1, have + 1, 1, headers.length - have).setValues([headers.slice(have)]).setFontWeight('bold').setBackground('#ebe5ff');
  }
  return sh;
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function nowVN_() { return Utilities.formatDate(new Date(), TZ, 'dd/MM/yyyy HH:mm:ss'); }
function dash_(v) { return (v === undefined || v === null || v === '') ? '-' : v; }   // cột thiếu → "-"

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    var d = JSON.parse(e.postData.contents);
    if (d.type === 'vocab_progress') return saveProgress_(d);
    if (d.type === 'vocab_assign') return saveAssign_(d);
    if (d.sheet === SH_DET) return saveDetail_(d);
    return saveSummary_(d);
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    try { lock.releaseLock(); } catch (x) { /* bỏ qua */ }
  }
}

// --- trang "Từ vựng": 1 dòng / lượt; sự kiện 'completed' cập nhật lại đúng dòng của 'started'
function saveSummary_(d) {
  var sh = sheetOf_(SH_SUM, H_SUM);
  var row = H_SUM.map(function (h) { return h === 'Mã lượt' ? d.attemptId : dash_(d[h]); });
  var idCol = H_SUM.indexOf('Mã lượt') + 1, last = sh.getLastRow(), target = 0;
  if (last > 1 && d.attemptId) {
    var f = sh.getRange(2, idCol, last - 1, 1).createTextFinder(String(d.attemptId)).matchEntireCell(true).findNext();
    if (f) target = f.getRow();
  }
  if (target) sh.getRange(target, 1, 1, row.length).setValues([row]); else sh.appendRow(row);
  return json_({ ok: true });
}

// --- trang "Từ vựng - chi tiết": nhiều dòng một lần
function saveDetail_(d) {
  var sh = sheetOf_(SH_DET, H_DET);
  var rows = (d.rows || []).map(function (r) { return H_DET.map(function (h) { return dash_(r[h]); }); });
  if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, H_DET.length).setValues(rows);
  return json_({ ok: true, n: rows.length });
}

// --- tiến độ ôn cách quãng (đồng bộ nhiều thiết bị). Cắt nhỏ vì mỗi ô tối đa ~50.000 ký tự.
function saveProgress_(d) {
  var sh = sheetOf_(SH_PRO, ['Khoá', 'Tên học sinh', 'Mã lớp', 'Cập nhật', 'Dữ liệu (cắt nhỏ)']);
  var s = String(d.data || ''), parts = [];
  for (var i = 0; i < s.length && parts.length < MAX_CHUNKS; i += CHUNK) parts.push(s.substr(i, CHUNK));
  if (s.length > CHUNK * MAX_CHUNKS) return json_({ ok: false, error: 'Tiến độ quá lớn' });
  var row = [d.key, d.student, d.classCode, nowVN_()].concat(parts);
  var last = sh.getLastRow(), target = 0;
  if (last > 1) {
    var f = sh.getRange(2, 1, last - 1, 1).createTextFinder(String(d.key)).matchEntireCell(true).findNext();
    if (f) target = f.getRow();
  }
  if (!target) target = last + 1;
  sh.getRange(target, 1, 1, 4 + MAX_CHUNKS).clearContent();
  sh.getRange(target, 1, 1, row.length).setValues([row]);
  return json_({ ok: true });
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.action === 'progress' && p.key) {
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_PRO);
    if (!sh || sh.getLastRow() < 2) return json_({ ok: true, data: null });
    var f = sh.getRange(2, 1, sh.getLastRow() - 1, 1).createTextFinder(String(p.key)).matchEntireCell(true).findNext();
    if (!f) return json_({ ok: true, data: null });
    var vals = sh.getRange(f.getRow(), 5, 1, MAX_CHUNKS).getValues()[0];
    return json_({ ok: true, data: vals.join('') });
  }
  if (p.action === 'ping') {   // kiểm tra kết nối từ trang giáo viên: script có gắn với Google Sheet không, đã có bao nhiêu dòng
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!ss) return json_({ ok: false, error: 'Script chưa gắn với Google Sheet (tạo script từ menu Tiện ích mở rộng → Apps Script TRONG file Sheet)' });
    var s1 = ss.getSheetByName(SH_SUM), s2 = ss.getSheetByName(SH_DET);
    return json_({ ok: true, sheet: ss.getName(), tuVungRows: s1 ? Math.max(0, s1.getLastRow() - 1) : 0, chiTietRows: s2 ? Math.max(0, s2.getLastRow() - 1) : 0 });
  }
  if (p.action === 'classProgress') { return json_(classProgressJson_(p.teacher, p.password, p['class'])); }
  if (p.action === 'readings') { return json_(readingsJson_()); }
  if (p.action === 'assign') { return json_(assignJson_(p['class'])); }
  if (p.action === 'login') { return json_(p.student ? studentLoginJson_(p.student, p['class']) : loginJson_(p.name, p.code)); }
  if (p.action === 'words') {   // web app đọc bảng từ trực tiếp từ trang "Bảng từ"
    return ContentService.createTextOutput(wordsCsv_()).setMimeType(ContentService.MimeType.TEXT);
  }
  return json_({ ok: true, msg: 'Webhook Từ vựng đang chạy.' });
}

/** Đọc một trang theo TÊN CỘT ở dòng 1 (dữ liệu từ dòng 3) → mảng đối tượng {tên cột: giá trị}. Không có trang/không có dữ liệu → []. */
function rowsOf_(sh) {
  if (!sh || sh.getLastRow() < 3 || sh.getLastColumn() < 1) return [];
  var vals = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getValues(), heads = vals[0].map(function (h) { return String(h).trim(); });
  return vals.slice(2).map(function (r) {
    var o = {}; heads.forEach(function (h, i) { if (h) o[h] = r[i]; }); return o;
  });
}
function str_(v) { return v === undefined || v === null ? '' : String(v).trim(); }
function programs_(v) {
  var out = [];
  str_(v).split(/[;,|\s]+/).forEach(function (x) { x = x.toUpperCase(); if (PROGRAMS.indexOf(x) >= 0 && out.indexOf(x) < 0) out.push(x); });
  return out;
}

/** Xuất trang "Bài đọc" + "Đoạn vận dụng" thành JSON giống readings.json (thêm program, branch, unit). */
function readingsJson_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var out = [], byId = {};
  rowsOf_(ss.getSheetByName(SH_READ)).forEach(function (r) {
    var id = str_(r.id); if (!id) return;
    var paras = str_(r.text).split(/\r?\n/).map(function (x) { return x.trim(); }).filter(Boolean);
    var o = { id: id, title: str_(r.title) || id, book: str_(r.book), topic: str_(r.topic), theme: str_(r.theme), text: paras,
      program: programs_(r.program)[0] || (str_(r.program) ? str_(r.program) : 'IELTS'), branch: str_(r.branch), unit: str_(r.unit), apply: [] };
    byId[id] = o; out.push(o);
  });
  rowsOf_(ss.getSheetByName(SH_APPLY)).forEach(function (r) {
    var id = str_(r.reading), text = str_(r.text);
    if (!id || !text || !byId[id]) return;
    var lv = (str_(r['for']).match(/[234]/g) || []).filter(function (x, i, a) { return a.indexOf(x) === i; }).map(function (d) { return 'app' + d; });
    var o = { title: str_(r.title) || 'Đoạn văn', text: text };
    if (lv.length) o['for'] = lv;
    byId[id].apply.push(o);
  });
  return { ok: true, readings: out };
}

/**
 * Đăng nhập: trang "Giáo viên" (mã + mật khẩu → chương trình được phép) và trang "Lớp" (mã lớp → chương trình).
 * Mật khẩu chỉ được so sánh ở đây, không gửi về trình duyệt. Chưa có dữ liệu ở cả hai trang → reason 'not_configured' (web dùng mã trong vocab-config.js).
 */
/**
 * Đăng nhập bằng MÃ HỌC SINH (2026-12-27): trang "Mã học sinh" (code · name · class).
 * Cột class có thể ghi mã lớp (ví dụ 72PETRB) HOẶC tên lớp ở trang "Lớp" (ví dụ Lớp PET 7.2); script tự đối chiếu.
 * Học sinh nhập MÃ HỌC SINH + MÃ LỚP (cột class của trang "Lớp"); hai mã phải khớp nhau thì mới vào được.
 * Trả về tên thật của học sinh (lấy từ Sheet, học sinh không gõ tên). Trường v:2 để web biết đây là script mới.
 */
function studentLoginJson_(codeIn, classIn) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var c = str_(codeIn).toLowerCase().replace(/\s+/g, ''), want = str_(classIn).toLowerCase().replace(/\s+/g, '');
  var students = rowsOf_(ss.getSheetByName(SH_STUDENT)).filter(function (r) { return str_(r.code); });
  if (!students.length) return { ok: false, reason: 'not_configured', v: 2 };
  if (!c || !want) return { ok: false, reason: 'no_match', v: 2 };
  for (var i = 0; i < students.length; i++) {
    var s = students[i];
    if (str_(s.code).toLowerCase().replace(/\s+/g, '') !== c) continue;
    var cls = str_(s['class']).toLowerCase();
    var classes = rowsOf_(ss.getSheetByName(SH_CLASS)).filter(function (r) { return str_(r['class']); });
    for (var k = 0; k < classes.length; k++) {
      var cl = classes[k];
      if (cls && (str_(cl['class']).toLowerCase() === cls || str_(cl.name).toLowerCase() === cls)) {
        if (str_(cl['class']).toLowerCase().replace(/\s+/g, '') !== want) return { ok: false, reason: 'no_match', v: 2 };   // mã lớp nhập không khớp lớp của học sinh
        return { ok: true, role: 'student', v: 2, studentCode: str_(s.code).toUpperCase(), name: str_(s.name) || str_(s.code),
          classCode: str_(cl['class']).toUpperCase(), program: programs_(cl.program)[0] || 'IELTS' };
      }
    }
    return { ok: false, reason: 'no_class', v: 2 };
  }
  return { ok: false, reason: 'no_match', v: 2 };
}

/**
 * Tiến độ HỌC SINH của một lớp (2026-12-28) cho màn "Học sinh & tiến độ" của giáo viên.
 * Phải đăng nhập giáo viên (mã + mật khẩu) và lớp phải thuộc danh sách lớp của giáo viên đó.
 * Trả về: roster (học sinh của lớp, từ trang "Mã học sinh") + các dòng kết quả của lớp từ trang "Từ vựng" (bỏ dòng [TEST]).
 * Mỗi dòng rút gọn: t0 bắt đầu, t1 kết thúc, n tên, c mã học sinh, b tên bài, l cấp, m phạm vi, a số từ, f đúng ngay lần đầu,
 * k kết quả, w từ sai, x số lần chuyển tab, s giây, i mã lượt. Chỉ ĐỌC trang, không sửa gì.
 */
function classProgressJson_(teacher, password, cls) {
  var who = loginJson_(teacher, password);
  if (!who || !who.ok || who.role !== 'teacher') return { ok: false, reason: 'auth', v: 1 };
  var want = str_(cls).toUpperCase().replace(/\s+/g, ''), cl = null;
  (who.classes || []).forEach(function (c) { if (str_(c['class']).toUpperCase().replace(/\s+/g, '') === want) cl = c; });
  if (!cl) return { ok: false, reason: 'class', v: 1 };
  var ss = SpreadsheetApp.getActiveSpreadsheet(), key = function (x) { return str_(x).toLowerCase().replace(/\s+/g, ''); };
  var roster = rowsOf_(ss.getSheetByName(SH_STUDENT)).filter(function (r) {
    return str_(r.code) && (key(r['class']) === key(cl['class']) || (str_(cl.name) && key(r['class']) === key(cl.name)));
  }).map(function (r) { return { code: str_(r.code).toUpperCase(), name: str_(r.name) || str_(r.code) }; });
  var sh = ss.getSheetByName(SH_SUM), rows = [];
  if (sh && sh.getLastRow() > 1 && sh.getLastColumn() > 0) {
    var vals = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getValues(), heads = vals[0].map(function (h) { return String(h).trim(); });
    var ix = function (h) { return heads.indexOf(h); };
    var iT0 = ix('Thời gian bắt đầu'), iT1 = ix('Thời gian kết thúc'), iN = ix('Tên học sinh'), iC = ix('Mã học sinh'), iCls = ix('Mã lớp'), iB = ix('Tên bài'), iL = ix('Cấp'),
        iM = ix('Phạm vi'), iA = ix('Số từ'), iF = ix('Số từ đúng ngay lần đầu'), iK = ix('Kết quả'), iW = ix('Từ sai'), iX = ix('Số lần chuyển tab'), iS = ix('Thời gian làm (giây)'), iI = ix('Mã lượt');
    var tf = function (v) { return v instanceof Date ? Utilities.formatDate(v, TZ, 'dd/MM/yyyy HH:mm:ss') : str_(v); };
    var g = function (r, i) { return i < 0 ? '' : r[i]; };
    for (var i = 1; i < vals.length && rows.length < 20000; i++) {
      var r = vals[i], nm = str_(g(r, iN));
      if (key(g(r, iCls)) !== key(cl['class']) || /^\[test\]/i.test(nm)) continue;
      rows.push({ t0: tf(g(r, iT0)), t1: tf(g(r, iT1)), n: nm, c: str_(g(r, iC)).toUpperCase(), b: str_(g(r, iB)), l: str_(g(r, iL)), m: str_(g(r, iM)),
        a: Number(g(r, iA)) || 0, f: Number(g(r, iF)) || 0, k: str_(g(r, iK)), w: str_(g(r, iW)), x: Number(g(r, iX)) || 0, s: Number(g(r, iS)) || 0, i: str_(g(r, iI)) });
    }
  }
  return { ok: true, v: 1, 'class': cl['class'], program: cl.program, className: cl.name, roster: roster, rows: rows, at: nowVN_() };
}

function loginJson_(name, code) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var teachers = rowsOf_(ss.getSheetByName(SH_TEACH)).filter(function (r) { return str_(r.code); });
  var classes = rowsOf_(ss.getSheetByName(SH_CLASS)).filter(function (r) { return str_(r['class']); });
  if (!teachers.length && !classes.length) return { ok: false, reason: 'not_configured' };
  var n = str_(name).toLowerCase(), c = str_(code).toLowerCase();
  for (var i = 0; i < teachers.length; i++) {
    var t = teachers[i];
    if (str_(t.code).toLowerCase() === n && str_(t.password) && str_(t.password).toLowerCase() === c) {
      var tp = programs_(t.program);
      var only = str_(t.classes).toLowerCase().split(/[;,|\s]+/).filter(String);   // lớp phụ trách (trống = mọi lớp cùng chương trình)
      var mine = classes.filter(function (cl) { return tp.indexOf(programs_(cl.program)[0] || 'IELTS') >= 0 && (!only.length || only.indexOf(str_(cl['class']).toLowerCase()) >= 0); })
        .map(function (cl) { return { 'class': str_(cl['class']).toUpperCase(), program: programs_(cl.program)[0] || 'IELTS', name: str_(cl.name) }; });
      return { ok: true, role: 'teacher', name: str_(t.code), programs: tp, classes: mine };
    }
  }
  for (var k = 0; k < classes.length && STUDENT_LOGIN_BY_CLASS_CODE; k++) {
    var cl = classes[k];
    if (str_(cl['class']).toLowerCase() === c) {
      return { ok: true, role: 'student', classCode: str_(cl['class']).toUpperCase(), program: programs_(cl.program)[0] || 'IELTS' };
    }
  }
  return { ok: false, reason: 'no_match' };
}

/** Ô "open" → chữ: now | d:YYYY-MM-DD (nếu ai đó gõ ngày thẳng vào Sheet, Google đổi thành kiểu ngày nên đổi lại theo giờ Việt Nam). */
function openStr_(v) {
  if (v instanceof Date) return 'd:' + Utilities.formatDate(v, 'Asia/Ho_Chi_Minh', 'yyyy-MM-dd');
  return str_(v);
}
/** Danh sách từ đã giao cho một lớp (ai cũng đọc được, giống mã lớp không lộ: chỉ trả về khi biết mã lớp). */
function assignJson_(cls) {
  var c = str_(cls).toLowerCase(); if (!c) return { ok: false, reason: 'no_class' };
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_ASSIGN);
  var rows = rowsOf_(sh).filter(function (r) { return str_(r['class']).toLowerCase() === c && str_(r.set); });
  return { ok: true, rows: rows.map(function (r) { return { set: str_(r.set), word: str_(r.word), open: openStr_(r.open) }; }) };
}
/**
 * Giáo viên bấm Giao trên web. d = { type:'vocab_assign', teacher, password, class, items:[{set, words:[...]}] }.
 * Với mỗi bộ trong items: xoá các dòng cũ của (lớp, bộ) rồi ghi lại đúng danh sách từ. Danh sách rỗng ghi một dòng "-" (= chưa giao từ nào).
 */
function saveAssign_(d) {
  var who = loginJson_(d.teacher, d.password);
  if (!who.ok || who.role !== 'teacher') return json_({ ok: false, error: 'teacher_required' });
  var cls = str_(d['class']).toUpperCase(); if (!cls) return json_({ ok: false, error: 'no_class' });
  if (!(who.classes || []).some(function (c) { return c['class'] === cls; })) return json_({ ok: false, error: 'class_not_allowed' });   // giáo viên chỉ giao cho lớp mình phụ trách
  var sh = ensureSheet_(SH_ASSIGN, H_ASSIGN, H_ASSIGN_VN, [150, 180, 220, 150, 150, 220], '#ffe9c7');
  sh.getRange(3, colOf_(sh, 'open'), 997, 1).setNumberFormat('@');   // cột open là văn bản: không bị đổi thành ngày
  var ci = {}; H_ASSIGN.forEach(function (h) { ci[h] = colOf_(sh, h) - 1; });
  var last = sh.getLastRow(), width = Math.max(sh.getLastColumn(), H_ASSIGN.length);
  var keep = last >= 3 ? sh.getRange(3, 1, last - 2, width).getValues() : [];
  var sets = {}; (d.items || []).forEach(function (it) { sets[str_(it.set).toLowerCase()] = true; });
  keep = keep.filter(function (r) {
    return !(str_(r[ci['class']]).toUpperCase() === cls && sets[str_(r[ci.set]).toLowerCase()]);
  });
  var now = nowVN_(), add = [], n = 0;
  (d.items || []).forEach(function (it) {
    if (/~p\d+$/.test(str_(it.set))) {   // dòng "ngày mở theo phần": chỉ ghi khi có giá trị (trống = tự động = không có dòng)
      var ov = str_(it.open);
      if (ov && /^(now|d:\d{4}-\d{2}-\d{2})$/.test(ov)) {
        var ro = []; for (var q = 0; q < width; q++) ro.push('');
        ro[ci['class']] = cls; ro[ci.set] = str_(it.set); ro[ci.word] = '-'; ro[ci.date] = now; ro[ci.by] = who.name; ro[ci.open] = ov; add.push(ro);
      }
      return;
    }
    var ws = (it.words || []).map(str_).filter(String); if (!ws.length) ws = ['-'];
    ws.forEach(function (w) {
      var r = []; for (var k = 0; k < width; k++) r.push('');
      r[ci['class']] = cls; r[ci.set] = str_(it.set); r[ci.word] = w; r[ci.date] = now; r[ci.by] = who.name; add.push(r); if (w !== '-') n++;
    });
  });
  if (last >= 3) sh.getRange(3, 1, last - 2, width).clearContent();
  var all = keep.concat(add);
  if (all.length) sh.getRange(3, 1, all.length, width).setValues(all);
  return json_({ ok: true, saved: n });
}
/** Trang "Mã học sinh": cột mã để dạng văn bản (không mất số 0 ở đầu), mã trùng nhau tô đỏ. Chạy lại không xoá dữ liệu. */
function dungHocSinh_() {
  var sh = ensureSheet_(SH_STUDENT, H_STUDENT, H_STUDENT_VN, [160, 260, 160], '#e6dcff');
  var col = colOf_(sh, 'code'); if (!col) return sh;
  var L = colName_(col);
  sh.getRange(3, col, 997, 1).setNumberFormat('@');
  var rule = SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied('=AND($' + L + '3<>"", COUNTIF($' + L + '$3:$' + L + ', $' + L + '3)>1)')
    .setBackground('#f4c7c3').setRanges([sh.getRange(3, col, 997, 1)]).build();
  var rules = sh.getConditionalFormatRules().filter(function (r) {   // chạy lại không nhân đôi quy tắc
    try { var c = r.getBooleanCondition(); return !(c && String(c.getCriteriaValues()[0]).indexOf('COUNTIF($' + L + '$3') >= 0); } catch (e) { return true; }
  });
  rules.push(rule); sh.setConditionalFormatRules(rules);
  return sh;
}
/** Tạo trang "Mã học sinh" để nhập danh sách học sinh. */
function taoTrangHocSinh() {
  dungHocSinh_();
  alert_('Đã tạo trang "Mã học sinh" (mã · tên · lớp).\nNhập từ dòng 3, giữ nguyên dòng 1–2. Mã trùng nhau sẽ tô đỏ.');
}
function dungGiaoTu_() { ensureSheet_(SH_ASSIGN, H_ASSIGN, H_ASSIGN_VN, [150, 180, 220, 150, 150, 220], '#ffe9c7'); }

/**
 * Tạo trang nếu chưa có; trang đã có thì chỉ BỔ SUNG các cột còn thiếu ở cuối (theo tên cột dòng 1) — không xoá, không đổi dữ liệu đã nhập.
 */
function ensureSheet_(name, head, vn, widths, bg) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName(name) || ss.insertSheet(name);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground(bg);
    sh.getRange(2, 1, 1, head.length).setValues([vn]).setFontStyle('italic').setFontColor('#666666').setBackground('#f6f6f6');
    sh.setFrozenRows(2);
    if (widths) {
      widths.forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });
      sh.getRange(1, 1, 999, head.length).setWrap(true).setVerticalAlignment('top');
    } else sh.setColumnWidths(1, head.length, 160);
    return sh;
  }
  var have = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0].map(function (h) { return String(h).trim(); });
  head.forEach(function (h, i) {
    if (have.indexOf(h) >= 0) return;
    var col = have.length + 1; have.push(h);
    sh.getRange(1, col).setValue(h).setFontWeight('bold').setBackground(bg);
    sh.getRange(2, col).setValue(vn[i]).setFontStyle('italic').setFontColor('#666666').setBackground('#f6f6f6');
    if (widths && widths[i]) sh.setColumnWidth(col, widths[i]);
  });
  if (sh.getFrozenRows() < 2) sh.setFrozenRows(2);
  return sh;
}
function colOf_(sh, name) {
  var h = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0];
  for (var i = 0; i < h.length; i++) if (String(h[i]).trim() === name) return i + 1;
  return 0;
}
function dropdown_(sh, name, list, strict) {
  var col = colOf_(sh, name); if (!col) return;
  sh.getRange(3, col, 997, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(list, true).setAllowInvalid(!strict).build());
}

function alert_(msg) { try { SpreadsheetApp.getUi().alert(msg); } catch (e) { /* chạy tự động: không có giao diện */ } }

function dungBaiDoc_() {
  var sr = ensureSheet_(SH_READ, H_READ, H_READ_VN, [190, 200, 130, 110, 100, 520, 110, 110, 130], '#dbf5e0');
  dropdown_(sr, 'program', PROGRAMS, false);
  dropdown_(sr, 'branch', ['homework', 'class'], false);
  ensureSheet_(SH_APPLY, H_APPLY, H_APPLY_VN, [170, 150, 170, 620], '#dbf5e0');
}
function dungDangNhap_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var newT = !ss.getSheetByName(SH_TEACH), newC = !ss.getSheetByName(SH_CLASS);
  var st = ensureSheet_(SH_TEACH, H_TEACH, H_TEACH_VN, [170, 200, 220, 200, 260], '#ffe9c7');
  var sc = ensureSheet_(SH_CLASS, H_CLASS, H_CLASS_VN, [170, 120, 200], '#ffe9c7');
  if (newT) st.getRange(3, 1, 2, 5).setValues([['GVIERB', 'IELTS', 'IE9.0', 'Mẫu — sửa lại', ''], ['GVPET72', 'PET', '72GRADEBPET', 'Mẫu — sửa lại', '']]);
  if (newC) sc.getRange(3, 1, 2, 3).setValues([['IERB', 'IELTS', 'Lớp IELTS (mẫu)'], ['72PETRB', 'PET', 'Lớp PET 7/2 (mẫu)']]);
  dropdown_(st, 'program', ['PET', 'IELTS', 'PET;IELTS'], true);
  dropdown_(sc, 'program', PROGRAMS, true);
}
function dungBangTu_() {
  var sw = ensureSheet_(SH_WORDS, H_WORDS, H_WORDS_VN, null, '#dbe8ff');
  dropdown_(sw, 'type', ['core', 'topic'], true);
  var ss = SpreadsheetApp.getActiveSpreadsheet(), c = ss.getSheetByName(SH_CORE) || ss.insertSheet(SH_CORE);
  c.clear();
  var head = ['Từ', 'Phiên âm', 'Loại từ', 'Nghĩa tiếng Anh', 'Nghĩa tiếng Việt', 'Bài Reading chứa từ'];
  c.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#dbe8ff');
  var last = colName_(H_WORDS.length);
  // Hàng 2 của "Bảng từ" là dòng chú thích tiếng Việt nên bắt đầu lọc từ hàng 3.
  c.getRange(2, 1).setFormula("=IFERROR(CHOOSECOLS(FILTER('" + SH_WORDS + "'!A3:" + last + ", '" + SH_WORDS + "'!A3:A<>\"\", NOT(REGEXMATCH(LOWER('" + SH_WORDS + "'!D3:D&\"\"), \"topic\"))), 1, 2, 3, 5, 6, 12), \"\")");
  c.getRange(1, 9).setValue('Tổng số từ core:').setFontWeight('bold');
  c.getRange(1, 10).setFormula('=COUNTA(A2:A)');
  c.setFrozenRows(1);
  c.setColumnWidths(1, head.length, 170);
}
function colName_(n) { var s = ''; while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }


/**
 * Tạo 2 trang NHÁP để nhập từ vựng mới (Speaking-Writing cho PET, từ vựng IELTS). Web KHÔNG đọc 2 trang này
 * (chỉ đọc "Bảng từ"), nên nhập dở dang không ảnh hưởng học sinh. Chạy lại không xoá dữ liệu đã nhập.
 */
var SH_DRAFTS = ['Nháp S-W (PET)', 'Nháp IELTS'];
function taoTrangNhap() {
  SH_DRAFTS.forEach(function (name) {
    var sh = ensureSheet_(name, H_WORDS, H_WORDS_VN, null, '#fff2cc');
    dropdown_(sh, 'type', ['core', 'topic'], true);
  });
  alert_('Đã tạo (hoặc cập nhật) 2 trang nháp: ' + SH_DRAFTS.join(', ') + '.\nWeb không đọc 2 trang này. Nhập xong chị báo Claude để kiểm tra và gộp vào trang chính.');
}

/** Tạo trang "Bài đọc" và "Đoạn vận dụng" (chạy lại không xoá dữ liệu đã nhập). */
function taoTrangBaiDoc() {
  dungBaiDoc_();
  alert_('Đã tạo/cập nhật trang "Bài đọc" (có cột program, branch, unit) và "Đoạn vận dụng".\nNhập từ dòng 3, giữ nguyên dòng 1–2.');
}
/** Tạo trang "Giáo viên" và "Lớp" (đăng nhập). Trang mới có sẵn vài dòng mẫu — sửa thành mã và mật khẩu thật. */
function taoTrangDangNhap() {
  dungDangNhap_();
  alert_('Đã tạo trang "Giáo viên" và "Lớp".\nLớp học sinh: chỉ cần mã lớp và chương trình.\nKhi hai trang có dữ liệu, web dùng chúng để đăng nhập (mã trong vocab-config.js chỉ còn là dự phòng).');
}
/**
 * ĐỔI MÃ BỘ TỪ (chạy MỘT lần, an toàn khi chạy lại): testN-partM → hw-testN-reading-partM.
 * Sửa đồng thời: "Bài đọc" (id; unit "Test N" → "HW Test N"; tên "Test N - Part M" → "HW Test N · Reading Part M"; xoá book và branch),
 * "Đoạn vận dụng" (reading), "Bảng từ" (readings và tiền tố mã trong ex_reading), "Giao từ" (set). Không đụng dữ liệu nào khác.
 */
function newSetId_(id) {
  var pm = /^(.*)(~p\d+)$/.exec(str_(id));   // mã phần: đổi phần đầu, giữ ~pK
  if (pm) { var b = newSetId_(pm[1]); return b ? b + pm[2] : ''; }
  var t = str_(id), m = /^test(\d+)-part(\d+)$/i.exec(t);
  if (m) return 'hw-test' + m[1] + '-reading-part' + m[2];
  var c = /^cw[\s-]*test[\s-]*(\d+)$/i.exec(t);   // "CW test1", "CW Test 1" → cw-test1
  return c ? 'cw-test' + c[1] : '';
}
function mapColumn_(sh, name, fn) {   // đổi từng ô của một cột (từ dòng 3); trả về số ô đã đổi
  if (!sh || sh.getLastRow() < 3) return 0;
  var col = colOf_(sh, name); if (!col) return 0;
  var rng = sh.getRange(3, col, sh.getLastRow() - 2, 1), vals = rng.getValues(), n = 0;
  var out = vals.map(function (r) { var o = fn(r[0]); if (o !== r[0]) n++; return [o]; });
  if (n) rng.setValues(out);
  return n;
}
function doiMaBoTu() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), n = { read: 0, apply: 0, words: 0, assign: 0 };
  var sr = ss.getSheetByName(SH_READ);
  if (sr && sr.getLastRow() >= 3) {
    var ci = colOf_(sr, 'id'), ct = colOf_(sr, 'title'), cb = colOf_(sr, 'book'), cu = colOf_(sr, 'unit'), cr = colOf_(sr, 'branch');
    var rng = sr.getRange(3, 1, sr.getLastRow() - 2, sr.getLastColumn()), v = rng.getValues();
    v.forEach(function (r) {
      var nid = newSetId_(r[ci - 1]); if (!nid) return;
      var before = JSON.stringify(r);
      var m = /^hw-test(\d+)-reading-part(\d+)$/.exec(nid);
      r[ci - 1] = nid;
      if (m && ct && /^Test \d+ - Part \d+$/i.test(str_(r[ct - 1]))) r[ct - 1] = 'HW Test ' + m[1] + ' · Reading Part ' + m[2];
      if (m && cu && /^Test \d+$/i.test(str_(r[cu - 1]))) r[cu - 1] = 'HW Test ' + m[1];
      if (cb) r[cb - 1] = '';
      if (cr) r[cr - 1] = '';
      if (JSON.stringify(r) !== before) n.read++;
    });
    if (n.read) rng.setValues(v);
  }
  n.apply = mapColumn_(ss.getSheetByName(SH_APPLY), 'reading', function (x) { return newSetId_(x) || x; });
  n.assign = mapColumn_(ss.getSheetByName(SH_ASSIGN), 'set', function (x) { return newSetId_(x) || x; });
  var sw = ss.getSheetByName(SH_WORDS);
  n.words = mapColumn_(sw, 'readings', function (x) {
    var t = String(x == null ? '' : x); if (!t) return x;
    var o = t.split(';').map(function (p) { return newSetId_(p) || p; }).join(';');
    return o === t ? x : o;
  }) + mapColumn_(sw, 'ex_reading', function (x) {
    var t = String(x == null ? '' : x); if (!t) return x;
    var o = t.replace(/(^|\s)test(\d+)-part(\d+)::/gi, function (a, sp, a1, b1) { return sp + 'hw-test' + a1 + '-reading-part' + b1 + '::'; });
    o = o.replace(/(^|\s)cw[\s-]*test[\s-]*(\d+)::/gi, function (a, sp, n1) { return sp + 'cw-test' + n1 + '::'; });
    return o === t ? x : o;
  });
  alert_('Đã đổi mã bộ từ sang kiểu HW.\nBài đọc: ' + n.read + ' dòng · Đoạn vận dụng: ' + n.apply + ' ô · Bảng từ: ' + n.words + ' ô · Giao từ: ' + n.assign + ' dòng.\nChạy lại cũng không sao (mã đã đổi sẽ được bỏ qua). Nhớ Triển khai → Phiên bản mới nếu vừa dán code.');
}

/** Chạy SAU KHI dán code mới: bổ sung cột/trang còn thiếu ở mọi trang, giữ nguyên dữ liệu đã nhập. */
function nangCapDinhDang() {
  dungBangTu_(); dungBaiDoc_(); dungDangNhap_(); dungGiaoTu_(); dungHocSinh_();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  [[SH_SUM, H_SUM], [SH_DET, H_DET]].forEach(function (x) { if (ss.getSheetByName(x[0])) sheetOf_(x[0], x[1]); });
  alert_('Đã cập nhật định dạng: "Bài đọc" có program/branch/unit · có trang "Giáo viên", "Lớp", "Giao từ" và "Mã học sinh" · trang kết quả có cột Chương trình.\nDữ liệu cũ giữ nguyên. Nhớ Triển khai → Phiên bản mới nếu vừa dán code.');
}

/** Xuất trang "Bảng từ" thành CSV (hàng 1 = tiêu đề tiếng Anh, hàng 2 = chú thích bị bỏ qua, từ hàng 3 là từ). */
function wordsCsv_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_WORDS);
  if (!sh || sh.getLastRow() < 3) return H_WORDS.join(',') + '\n';
  var vals = sh.getRange(1, 1, sh.getLastRow(), Math.max(H_WORDS.length, sh.getLastColumn())).getDisplayValues();
  var out = [];
  vals.forEach(function (r, i) {
    if (i === 1) return;                         // hàng 2 = dòng chú thích tiếng Việt
    if (i > 1 && !String(r[0]).trim()) return;   // bỏ dòng không có từ
    out.push(r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(','));
  });
  return out.join('\n') + '\n';
}

/**
 * Tạo (một lần) trang "Bảng từ" để nhập từ và trang "Core" tự lọc các từ core.
 * Chạy lại nhiều lần vẫn an toàn: không xoá dữ liệu đã nhập.
 */
function taoTrangTuVung() {
  dungBangTu_();
  var ss = SpreadsheetApp.getActiveSpreadsheet(); ss.setActiveSheet(ss.getSheetByName(SH_WORDS));
  alert_('Đã tạo trang "Bảng từ" (nhập từ từ dòng 3) và trang "Core" (tự cập nhật).\nLưu ý: dòng 2 của "Bảng từ" là dòng chú thích — giữ nguyên.');
}

/**
 * Tổng hợp "Từ khó" của cả lớp từ trang "Từ vựng - chi tiết".
 * Bỏ qua các dòng thử của giáo viên ([TEST]).
 * Chạy bằng menu "Ruby Từ vựng" hoặc đặt trigger theo giờ/ngày.
 */
function capNhatTuKho() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), det = ss.getSheetByName(SH_DET);
  if (!det || det.getLastRow() < 2) { SpreadsheetApp.getUi().alert('Chưa có dữ liệu chi tiết.'); return; }
  var data = det.getRange(2, 1, det.getLastRow() - 1, H_DET.length).getValues();
  var iName = 1, iLevel = 4, iWid = 5, iWord = 6, iType = 7, iWrong = 8, iFirst = 9;
  var agg = {};
  data.forEach(function (r) {
    if (String(r[iName]).indexOf('[TEST]') === 0) return;
    var k = r[iWid]; if (!k || k === '-') return;
    var a = agg[k] || (agg[k] = { word: r[iWord], type: r[iType], n: 0, students: {}, firstOk: 0, wrong: 0, lv: {} });
    a.n++; a.students[r[iName]] = 1; a.wrong += Number(r[iWrong]) || 0;
    if (r[iFirst] === 'Đúng') a.firstOk++;
    else a.lv[r[iLevel]] = (a.lv[r[iLevel]] || 0) + 1;
  });
  var out = Object.keys(agg).map(function (k) {
    var a = agg[k], worst = '', wmax = 0;
    Object.keys(a.lv).forEach(function (l) { if (a.lv[l] > wmax) { wmax = a.lv[l]; worst = l; } });
    return [a.word, a.type, Object.keys(a.students).length, a.n, Math.round(a.firstOk / a.n * 100), a.wrong, worst || '-'];
  });
  out.sort(function (x, y) { return x[4] - y[4] || y[5] - x[5]; });   // % đúng lần đầu thấp nhất lên đầu
  var sh = ss.getSheetByName(SH_HARD) || ss.insertSheet(SH_HARD);
  sh.clear();
  var head = ['Từ', 'Loại', 'Số học sinh', 'Số lượt làm', '% đúng ngay lần đầu', 'Tổng lần sai', 'Cấp sai nhiều nhất'];
  sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#ffe7b8');
  if (out.length) sh.getRange(2, 1, out.length, head.length).setValues(out);
  sh.setFrozenRows(1);
  sh.getRange(1, 9).setValue('Cập nhật lúc ' + nowVN_());
  sh.autoResizeColumns(1, head.length);
}

/** Bỏ dấu + chữ thường, để ghép tên học sinh giữa trang tiến độ và trang kết quả. */
function norm_(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/\s+/g, ' ').trim(); }
function dayKey_(d) { return Utilities.formatDate(d, TZ, 'dd/MM/yyyy'); }
function parseVN_(v) {   // "dd/mm/yyyy hh:mm:ss" hoặc Date → Date | null
  if (v instanceof Date) return v;
  var m = /^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(String(v || ''));
  return m ? new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)) : null;
}

/**
 * Trang "Ôn tập": mỗi học sinh một dòng — số từ đến hạn (core / topic), lần ôn gần nhất, số buổi ôn hôm nay, trạng thái.
 * Nguồn: "Từ vựng - tiến độ" (cần syncProgress:true) + "Từ vựng" (các buổi "Ôn cách quãng") + "Bảng từ" (loại từ).
 */
function capNhatOnTap() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), now = new Date(), today = dayKey_(now), stu = {};
  function st_(name, cls) { var k = norm_(cls) + '|' + norm_(name); return stu[k] || (stu[k] = { name: name, cls: cls, active: 0, due: 0, dueCore: 0, dueTopic: 0, last: null, sessions: 0, synced: '' }); }
  // loại từ theo "Bảng từ"
  var type = {}, wsh = ss.getSheetByName(SH_WORDS);
  if (wsh && wsh.getLastRow() > 2) wsh.getRange(3, 1, wsh.getLastRow() - 2, 4).getValues().forEach(function (r) {
    if (r[0]) type[String(r[0]).toLowerCase().replace(/\s+/g, '-')] = /topic/i.test(String(r[3])) ? 'topic' : 'core';
  });
  // 1) tiến độ đồng bộ
  var pro = ss.getSheetByName(SH_PRO);
  if (pro && pro.getLastRow() > 1) pro.getRange(2, 1, pro.getLastRow() - 1, 4 + MAX_CHUNKS).getValues().forEach(function (r) {
    if (!r[0]) return;
    var d; try { d = JSON.parse(r.slice(4).join('')); } catch (e) { return; }
    var s = st_(r[1], r[2]); s.synced = r[3];
    Object.keys(d.words || {}).forEach(function (id) {
      var rv = d.words[id].rev; if (!rv) return;
      if (rv.last && (!s.last || rv.last > s.last)) s.last = rv.last;
      if (!rv.active) return;
      s.active++;
      if (rv.next != null && rv.next <= now.getTime()) { s.due++; if (type[id] === 'topic') s.dueTopic++; else s.dueCore++; }
    });
  });
  // 2) các buổi ôn đã làm hôm nay (từ trang kết quả)
  var sum = ss.getSheetByName(SH_SUM);
  if (sum && sum.getLastRow() > 1) sum.getRange(2, 1, sum.getLastRow() - 1, H_SUM.length).getValues().forEach(function (r) {
    var name = String(r[2]), cls = r[3], kind = r[5];
    if (!name || name.indexOf('[TEST]') === 0 || kind !== 'Ôn cách quãng') return;
    var s = st_(name, cls), t = parseVN_(r[1] !== '-' && r[1] ? r[1] : r[0]);
    if (t && (!s.last || t.getTime() > s.last)) s.last = t.getTime();
    if (t && dayKey_(t) === today && String(r[1]) !== '-') s.sessions++;
  });
  var rows = Object.keys(stu).map(function (k) {
    var s = stu[k], status = s.sessions ? '✅ Đã ôn hôm nay' : s.due ? '⏰ CHƯA ôn (' + s.due + ' từ đến hạn)' : '— Không có từ đến hạn';
    return { o: s.sessions ? 1 : s.due ? 0 : 2, due: s.due, row: [s.name, s.cls, s.active, s.due, s.dueCore, s.dueTopic, s.last ? Utilities.formatDate(new Date(s.last), TZ, 'dd/MM/yyyy HH:mm') : '-', s.sessions, status, s.synced || '-'] };
  }).sort(function (a, b) { return a.o - b.o || b.due - a.due; });
  var sh = ss.getSheetByName(SH_REV) || ss.insertSheet(SH_REV);
  sh.clear();
  var head = ['Tên học sinh', 'Mã lớp', 'Từ đang trong lịch ôn', 'Đến hạn hôm nay', 'trong đó core', 'trong đó topic', 'Lần ôn gần nhất', 'Số buổi ôn hôm nay', 'Trạng thái', 'Tiến độ đồng bộ lúc'];
  sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#ffe7b8');
  if (rows.length) {
    sh.getRange(2, 1, rows.length, head.length).setValues(rows.map(function (x) { return x.row; }));
    rows.forEach(function (x, i) { sh.getRange(2 + i, 1, 1, head.length).setBackground(x.o === 0 ? '#ffe3e3' : x.o === 1 ? '#e3f6e8' : '#ffffff'); });
  }
  sh.setFrozenRows(1); sh.autoResizeColumns(1, head.length);
  sh.getRange(1, head.length + 2).setValue('Cập nhật lúc ' + nowVN_() + '. Cột "Đến hạn" chỉ có khi bật syncProgress.');
  try { SpreadsheetApp.getUi().alert('Đã cập nhật trang "Ôn tập" (' + rows.length + ' học sinh).'); } catch (e) { /* chạy tự động: không có giao diện */ }
}

/** Bật tự cập nhật trang "Ôn tập" mỗi giờ (chạy một lần; chạy lại không tạo trùng). */
function batTuDongOnTap() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'capNhatOnTap') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('capNhatOnTap').timeBased().everyHours(1).create();
  SpreadsheetApp.getUi().alert('Đã bật: trang "Ôn tập" tự cập nhật mỗi giờ.');
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Ruby Từ vựng')
    .addItem('Tạo trang Bảng từ & Core', 'taoTrangTuVung')
    .addItem('Tạo trang Bài đọc & Đoạn vận dụng', 'taoTrangBaiDoc')
    .addItem('Tạo trang Giáo viên & Lớp (đăng nhập)', 'taoTrangDangNhap')
    .addItem('Tạo trang Mã học sinh', 'taoTrangHocSinh')
    .addItem('Tạo 2 trang nháp (S-W PET, IELTS)', 'taoTrangNhap')
    .addItem('Cập nhật định dạng các trang (sau khi dán code mới)', 'nangCapDinhDang')
    .addItem('Đổi mã bộ từ sang kiểu HW (một lần)', 'doiMaBoTu')
    .addItem('Cập nhật bảng Từ khó', 'capNhatTuKho')
    .addItem('Cập nhật trang Ôn tập (ai đã ôn hôm nay)', 'capNhatOnTap')
    .addItem('Bật tự cập nhật trang Ôn tập mỗi giờ', 'batTuDongOnTap').addToUi();
}
