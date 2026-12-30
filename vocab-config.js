/* ============================================================
   vocab-config.js — Cấu hình hệ thống Từ vựng (chị chỉ cần sửa file này)
   ============================================================ */
window.VOCAB = window.VOCAB || {};
window.VOCAB.CONFIG = {
  appName: 'Ruby Từ vựng',

  /* ---- Đăng nhập ----
     Đăng nhập chính thức: trang "Giáo viên", "Lớp" và "Mã học sinh" trong Google Sheet (loginFromSheet), do Apps Script kiểm tra.
     KHÔNG ghi mã lớp, mã giáo viên hay mật khẩu vào file này: file nằm trên GitHub công khai. */
  loginFromSheet: true,
  studentCode: '',                               // để trống (không còn mã dự phòng)
  studentProgram: 'IELTS',
  teacher: null,                                 // để trống (không còn tài khoản giáo viên dự phòng)

  /* ---- Ghi kết quả sang Google Sheet RIÊNG (trang "Từ vựng") ----
     Dán địa chỉ /exec của Apps Script (file vocab-apps-script.gs) vào đây.
     Để trống '' = chưa ghi Sheet (chỉ lưu trên máy học sinh). */
  webhookUrl: 'https://script.google.com/macros/s/AKfycbxyScAU_fSRMa8AFbYfK8a4ua5SOzd4Mke9as2uD0q2gCksuO526mHCCGp8A4cYYFFl/exec',

  /* ---- Nguồn dữ liệu ---- */
  data: {
    words: 'vocab-data/words.json',              // bảng từ (nguồn duy nhất)
    readings: 'vocab-data/readings.json',        // bài đọc + đoạn văn vận dụng MỚI
    /* Nhập từ thẳng trên Google Sheet (trang "Bảng từ"): bật wordsFromSheet và dán webhookUrl ở trên. */
    readingsFromSheet: true,   // true: bài đọc + đoạn vận dụng đọc từ trang "Bài đọc" và "Đoạn vận dụng" trong Google Sheet (trống/lỗi → readings.json)
    wordsFromSheet: true,   // true: đọc bảng từ từ trang "Bảng từ" trong Google Sheet (cần webhookUrl); lỗi/trống → dùng words.json
    wordsCsvUrl: ''         // (tuỳ chọn) địa chỉ CSV khác, ưu tiên hơn wordsFromSheet
  },

  /* ---- Liên kết với hệ thống Reading ----
     Mỗi bài Reading mở: tu-vung.html?set=<mã bài>   (mã bài = id trong readings.json)
     Kho từ core tổng hợp:  tu-vung.html?set=core
     Ôn cách quãng:         tu-vung.html?mode=review
     Nút quay lại bài đọc (để '' nếu chưa cần). {id} sẽ được thay bằng mã bài. */
  readingUrl: '',

  /* ---- Mức đạt từng cấp (0.8 = 80%; đặc tả: 80–90%) ---- */
  passRate: { fc: 0.8, rec1: 0.8, rec1b: 0.8, rec2: 0.8, cmp1: 0.8, cmp2: 0.8,
              app1: 0.8, app2: 0.8, app3: 0.8, app4: 0.8, rev: 1 },

  /* ---- Chia phần (2026-12-26): bộ có nhiều hơn maxWords từ được chia đều thành các phần ≤ maxWords từ (theo thứ tự xuất hiện trong bài đọc).
     Phần k+1 chỉ mở khi xong Buổi 2 của phần k; Buổi 2 của mỗi phần mở từ ngày hôm sau (0h giờ Việt Nam) sau khi xong Buổi 1. ---- */
  parts: { maxWords: 20, tzHours: 7 },

  /* ---- Khóa tuần tự giữa các cấp (giáo viên luôn được mở) ----
     Cấp sau mở khi cấp trước đạt mức đạt, hoặc sau valveAttempts lượt làm (van an toàn). */
  sequentialLock: true,
  valveAttempts: 3,

  flashcard: {
    batchMin: 8, batchMax: 10,                   // 8–10 từ mỗi lượt
    audioPlays: 3,                               // nghe đủ 3 lần ở lần học đầu
    back: 'both'                                 // mặt nghĩa: 'both' = nghĩa Anh + Việt · 'en' = chỉ nghĩa Anh (học sinh đổi được ngay trên thẻ)
  },
  matching: { pairsOnScreen: 5 },                // ghép từ–nghĩa cuốn chiếu: luôn 5 cặp

  /* ---- Ôn cách quãng ---- */
  review: {
    // mốc ôn (ngày) theo loại từ. Sai → quay về mốc đầu; đúng → sang mốc kế; xong mốc cuối thì dừng.
    intervalsDays: { core: [1, 3, 7, 14], topic: [1, 3, 7] },
    goodStartStep: 1,                            // từ làm ĐÚNG ngay lần đầu ở cấp thông hiểu cũng vào lịch, bắt đầu từ mốc thứ 2 (3 ngày)
    maxWords: 12,                                // ~5 phút / buổi
    coreShare: 0.7                               // khi chọn "Cả hai": core chiếm tối thiểu 70% buổi, topic tối đa 30% (thiếu core thì topic bù)
  },


  /* ---- Kho từ core tổng hợp ----
     (mục "Còn mở" trong đặc tả — đây là mặc định tạm, đổi được) */
  core: { sessionSize: 10 },

  /* ---- Lưu tiến độ ôn cách quãng ----
     false = chỉ lưu trên trình duyệt của học sinh (mặc định)
     true  = đồng bộ qua Google Sheet (Apps Script) để dùng nhiều thiết bị */
  syncProgress: false,

  /* ---- Âm thanh ----
     mode 'auto': có file mp3 (trường audio trong bảng từ) thì dùng mp3, không có thì dùng giọng đọc của trình duyệt.
     'mp3': chỉ mp3.  'tts': luôn dùng giọng trình duyệt. */
  audio: { mode: 'auto', basePath: 'audio/vocab/', lang: 'en-GB', rate: 0.9, dictationRate: 0.8 },

  /* ---- Nhận biết 1 mức 2 (nghe cả bài, chọn từ) ---- */
  listen: { rate: 0.9, failLimit: 2, fullMaxWords: 450 },   // fullMaxWords: bài ≤ số từ này thì hiện và đọc ĐỦ cả bài; dài hơn thì chỉ các đoạn có từ cần chọn             // failLimit: số lần máy không phát được tiếng thì chuyển sang chế độ không âm thanh

  /* ---- Nhịp giao diện (mili-giây) ---- */
  ui: { advanceMs: 800, audioGapMs: 450 },

  /* ---- Nhận biết cấp 2 (nghe viết) ---- */
  nearMiss: true                                  // báo "gần đúng" khi sai đúng 1 chữ cái
};
