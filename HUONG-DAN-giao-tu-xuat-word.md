# Hướng dẫn: Giao từ cho lớp và xuất bài kiểm tra Word

## A. Cài một lần (chị làm 5 bước)
1. Mở Google Sheet kết quả → **Tiện ích mở rộng → Apps Script**.
2. Xoá toàn bộ code cũ, **dán toàn bộ file `vocab-apps-script.gs` mới** → bấm **Lưu**.
3. **Triển khai → Quản lý bản triển khai → biểu tượng bút chì → Phiên bản: "Phiên bản mới" → Triển khai.** (Giữ nguyên đường dẫn /exec.)
4. Quay lại Sheet, tải lại trang → menu **Ruby Từ vựng → Cập nhật định dạng các trang**. Sheet sẽ có thêm trang **"Giao từ"**. Chị không cần nhập gì vào trang này.
5. Trang **"Lớp"** phải có đủ mã lớp, trang **"Giáo viên"** phải có mật khẩu của chị. Web chỉ cho giao từ khi đăng nhập bằng mã giáo viên và mật khẩu ở trang này.

(Web đã tự cập nhật trên Vercel; chị không cần làm gì thêm với GitHub.)

## B. Giao từ cho một lớp
1. Vào web → đăng nhập giáo viên (Họ tên = mã giáo viên, Mã lớp = mật khẩu) → nút **🛠 Công cụ giáo viên**.
2. Ở khung **"Chọn từ · Giao cho lớp"**: chọn **Lớp**, chọn **Test**, chọn **Part** (hoặc "Cả Test").
3. Cột cuối cho biết từ nào **Đã giao / Chưa giao** cho lớp đó. Có thể lọc Core / Topic, hoặc chỉ xem "Chưa giao".
4. Tích các từ muốn giao → bấm **✅ Giao các từ đã tích**. Thấy dòng xanh "✔ Đã lưu cho lớp …" là xong.
5. Muốn rút một từ: tích từ đó → **↩ Bỏ giao các từ đã tích**.

**Học sinh sẽ thấy gì?**
- Khi học theo Part, học sinh vẫn thấy **đủ từ** của Part.
- Kho từ core và thẻ "Ôn cả Test" chỉ gồm **các từ đã giao** cho lớp.
- Bộ nào chưa có dòng giao nào thì học sinh thấy **tất cả** từ của bộ đó.
- Giao từ hoặc bỏ giao xong, học sinh thấy thay đổi ở lần đăng nhập tiếp theo.

## C. Xuất đề kiểm tra (file Word)
1. Thanh bên trái → mục **Xuất đề kiểm tra** (hoặc nút "Xuất file Word…" ở trang Giao từ, nút này dẫn sang đây).
2. **Chọn từ:** tab *Theo bộ và phần* (chọn Bộ từ, rồi bấm chọn một hoặc nhiều Phần, hoặc "Chọn cả bộ") hoặc tab *Từ đã giao cho lớp* (chọn lớp rồi chọn bộ; chỉ lấy các từ lớp đó đã được giao).
3. **Loại từ:** Core / Topic / Cả hai. "Cả hai" lấy theo đúng tỉ lệ core/topic của phần (mỗi loại có thì ít nhất 1 từ). Chọn **Topic** thì Dịch nghĩa và Điền từ tự về 0 vì từ topic chỉ học ở mức nhận biết; chị có thể nhập lại số nếu muốn.
4. **Số câu từng dạng:** Dịch nghĩa · Sắp xếp chữ cái · Nối từ–nghĩa · Điền từ · Trắc nghiệm (0 = bỏ dạng đó). Web gợi ý sẵn theo số từ và báo "Cần x / có y từ".
5. **Xem trước ở bên phải và sửa trực tiếp:** bấm vào chữ để gõ sửa (câu hỏi, đáp án lựa chọn, đáp án ở cuối). Mỗi câu có **Đổi từ khác** (thay bằng từ chưa dùng) và **Xoá câu**. Câu đã sửa có nhãn "đã sửa" và đáp án sẽ nhắc kiểm tra lại. Nút **Xáo lại đề** tạo đề mới. Đổi cài đặt bên trái sẽ tạo lại đề (web hỏi trước nếu đã có chỗ sửa).
6. Bấm **Tải file Word**: file `.docx` đúng với những gì đang xem, có trang đáp án ở cuối (bỏ tích nếu không cần).

**Quy tắc để đề không lộ đáp án**
- Dịch nghĩa, Sắp xếp chữ cái và Nối từ–nghĩa dùng các từ **riêng**, không trùng nhau và không trùng với Điền từ / Trắc nghiệm.
- Chỉ Điền từ và Trắc nghiệm được dùng chung từ. Đáp án nhiễu của Trắc nghiệm cũng không lấy từ của ba dạng riêng.
- Vì vậy đề cần đủ từ: ví dụ 17 từ → 4 Dịch nghĩa + 3 Sắp xếp + 5 Nối + 5 Trắc nghiệm (3 câu Điền từ dùng chung từ với Trắc nghiệm). Thiếu từ thì web báo và rút bớt câu của các dạng sau.

**Lưu ý**
- Nối từ–nghĩa cần **ít nhất 5 từ riêng**.
- Điền từ: từ core dùng câu ví dụ mới (ex_new), từ topic dùng câu trong bài đọc. Từ nào không có câu thì bị bỏ qua và web có báo.
- Chỉ sửa được chữ; kiểu trình bày file Word giữ nguyên như cũ.

## D. Nếu "Giao" báo ⚠️ chưa thấy dữ liệu trên Sheet
- Chưa làm bước A.2–A.3 (dán code mới và triển khai phiên bản mới).
- Mã giáo viên hoặc mật khẩu không khớp trang "Giáo viên" (web đang dùng mã dự phòng trong vocab-config.js).
- Mạng yếu. Chờ vài giây, bấm lại, hoặc mở trang "Giao từ" trong Sheet xem đã có dòng chưa.
