# AI Coach – Phiên bản 3: tự động đánh giá và nhận xét sau khi phân tích video

Luồng mới: **Tải video → AI phân tích → AI tự chấm 5 tiêu chí → AI tự viết nhận xét → hiển thị kết quả hoàn chỉnh và tự lưu.**
Không còn bước bắt buộc nào của giáo viên.

## 1. Vì sao bản trước chưa tự động được

1. **15 nội dung trong `tieu_chi.json` thuộc loại `gv` hoặc `gv_so_lieu`.** Các nội dung này gồm hướng mắt, ghép tay, ngón cái, tam giác tay, tiếp xúc ngón tay, hướng bóng, độ cao bóng, độ lệch, số lần trúng mục tiêu… AI không đo, nên chúng luôn nhận trạng thái "Chờ GV xác nhận".
2. **Một nội dung "chờ" làm cả tiêu chí bị treo.** Khi đó xếp loại chung cũng không được tính.
3. **Quy tắc xếp loại chưa được xác nhận.** Tài liệu gốc trùng mức 4/5 và chưa có mức 5/5, nên kết quả luôn có cảnh báo.
4. **Nhận xét chỉ là danh sách lỗi.** Không có đoạn nhận xét theo từng tiêu chí, không có nguyên nhân và không có kết luận chung.

## 2. Thay đổi chính

### 2.1 Trạng thái
- Chỉ còn bốn trạng thái: **Đạt · Cần cải thiện · Chưa đạt · Chưa đủ dữ liệu quan sát**.
- "Chưa đủ dữ liệu quan sát" chỉ gắn với nội dung hoặc tiêu chí thiếu bằng chứng. Nó **không khóa** xếp loại chung.
- Một tiêu chí chỉ được kết luận khi đo được **≥ 60%** yêu cầu của nó (ví dụ 3/4 hoặc 2/3; tham số `ty_le_yeu_cau_do_duoc_toi_thieu`).
  - Dưới mức đó, tiêu chí là "Chưa đủ dữ liệu quan sát".
  - Phần đã đo được vẫn hiện thành **kết quả sơ bộ** để tham khảo, và không được tính vào xếp loại.

### 2.2 AI tự đánh giá toàn bộ nội dung
- **Nhận diện bàn tay mới:** MediaPipe Hands, mô hình `models/hand_landmarker.task`, chạy trên vùng cắt quanh hai cổ tay. Kết quả được ghép với cổ tay của đúng học sinh.
- **Khi không thấy bàn tay:** dùng điểm ngón tay của khung xương, với độ tin cậy ×0,6. Mức này **không bao giờ đủ để kết luận Chưa đạt**.
- **Phép đo bóng mới:** đỉnh parabol, hướng bay, độ lệch giữa các lần, độ xoáy (gia tốc ngang).
- **Hệ số góc quay liên tục:** góc chính diện và góc nghiêng làm thay đổi độ tin cậy một cách liên tục, không còn kiểu bật/tắt.

| Kỹ thuật | Nội dung (tài liệu) | Phép đo AI | Khoảng yêu cầu | Hạn chế ghi trong cấu hình |
|---|---|---|---|---|
| Thấp tay | Mắt quan sát bóng | Góc đầu → bóng | ≤ 45° | Ước lượng hướng mặt từ mũi–tai, không đo được con ngươi |
| Thấp tay | Di chuyển đón bóng | Bóng lệch ngang thân; bóng trước thân | ≤ 0,5; 0,4–1,6 × chiều dài thân | Chỉ đo khi quay gần chính diện |
| Thấp tay | Hai bàn tay chồng, ngón cái song song | Khoảng cách hai bàn tay; góc hai ngón cái | ≤ 1 cỡ bàn tay; ≤ 20° | Bàn tay nhỏ, dễ che khuất |
| Thấp tay | Cẳng tay hướng mục tiêu, hướng vung tay | Góc mặt phẳng cẳng tay / hướng vung so với hướng bóng bay ra | ≤ 30°; ≤ 40° | Cần thấy được đường bóng |
| Thấp tay | Hướng bóng, độ cao qua lưới, độ lệch, trúng mục tiêu | Góc bay ra; đỉnh quỹ đạo (m); lệch hướng so với hướng chủ đạo; số lần đúng hướng + đủ cao | 20–88°; ≥ chiều cao lưới (2,24 m, tham số); ≤ 15°; ≥ 80% số lần | AI không thấy ô mục tiêu trên sân, nên đây là ước lượng từ đường bay |
| Cao tay | Chân linh hoạt | Biên độ di chuyển hai cổ chân | ≥ 0,04 × chiều dài chân | |
| Cao tay | Mắt quan sát bóng | Góc đầu → bóng | ≤ 45° | Như thấp tay |
| Cao tay | Tam giác tay, ngón xòe | Khoảng cách hai bàn tay; góc xòe ngón | ≤ 1,2; 15–75° | Góc xòe giảm tin cậy khi quay nghiêng |
| Cao tay | Tiếp xúc bằng ngón (không bằng lòng bàn tay) | Khoảng cách gần nhất lòng bàn tay – tâm bóng | ≥ 0,25 × đường kính bóng | Gián tiếp |
| Cao tay | Bóng ít xoáy, ổn định | Gia tốc ngang của quỹ đạo; độ lệch hướng | ≤ 0,15; ≤ 15° | Gián tiếp |

- **Các khoảng của tài liệu gốc không đổi.** Các khoảng mới cho những nội dung tài liệu chỉ mô tả bằng lời được ghi nguồn "Hệ thống đề xuất", và giáo viên sửa được trong *Cấu hình → Bộ tiêu chí*.
- **Mọi phép đo gián tiếp đều có nhãn "AI ước lượng gián tiếp".** Nhãn này đi kèm phần hạn chế, và độ tin cậy được hạ tương ứng.

### 2.3 Nhận xét sư phạm tự động
Mỗi tiêu chí có một đoạn nhận xét gồm:
- kết quả
- **số đo thực tế** kèm khoảng yêu cầu và số lần đạt
- điểm mạnh
- lỗi chính, nguyên nhân thường gặp và cách khắc phục (bài tập cụ thể)
- độ tin cậy

Ngoài nhận xét từng tiêu chí, hệ thống viết **kết luận chung** có tên học sinh, kèm các mục *Ưu điểm / Hạn chế / Hướng cải thiện*. Nội dung nhận xét nằm ở `js/core/coaching.js` và `js/core/feedback.js`. Mỗi video có nhận xét riêng, viết từ chính số đo của video đó.

### 2.4 Xếp loại (ghi trong `config/xep_loai.json`, tài liệu gốc không bị sửa)
- **5/5 → Đạt giỏi · 4/5 → Đạt khá · 3/5 → Đạt trung bình · dưới 3/5 → Chưa đạt.**
- **Có tiêu chí thiếu dữ liệu:** tỷ lệ đạt được tính trên các tiêu chí có bằng chứng, nhân 5 rồi làm tròn xuống, sau đó tra bảng. **Tiêu chí thiếu dữ liệu không tính 0 điểm.**
  - Từ 3 tiêu chí có bằng chứng: kết quả **tạm tính**.
  - 1–2 tiêu chí: kết quả **sơ bộ, độ tin cậy thấp**.
  - Không có tiêu chí nào: **không xếp loại**.
- **Điểm tổng hợp /10** là trung bình điểm các tiêu chí có bằng chứng.
- **Độ tin cậy AI** là độ tin cậy trung bình, nhân với hệ số theo số tiêu chí có bằng chứng.

### 2.5 Giao diện và báo cáo
- **Phân tích xong, trang chuyển thẳng sang Kết quả**, gồm 5 phần:
  - **A.** Tổng quan: tên, kỹ thuật, số lần chuyền, số lần đạt, tiêu chí đạt, điểm, xếp loại, độ tin cậy
  - **B.** Bảng 5 tiêu chí, có số đo và nhận xét
  - **C.** Ưu điểm / Hạn chế / Hướng cải thiện
  - **D.** Kết luận chung
  - **E.** Minh chứng: **ảnh khung hình tại lần chuyền sai nhiều nhất** (có khung xương, bàn tay, chú thích lỗi), ảnh 4 giai đoạn, bảng từng lần chuyền, hạn chế của video
- **Kết quả tự lưu** vào Lịch sử. Trang **Bảng thống kê** mới có lọc theo kỹ thuật và lớp, điểm trung bình, phân bố xếp loại, tỷ lệ đạt từng tiêu chí, và xuất CSV mở được bằng Excel.
- **PDF và Word dùng cùng bố cục A–E**, có ảnh lỗi, thêm phụ lục số đo.
- **Không còn nút xác nhận bắt buộc của giáo viên.** Tab *Điều chỉnh của giáo viên (không bắt buộc)* vẫn có cho trường hợp giáo viên muốn sửa.

## 3. Kiểm thử

### 3.1 Tình huống mô phỏng
Chạy bằng `node tests/kiem_thu_danh_gia.mjs`, với dữ liệu khung xương, bàn tay và bóng tổng hợp có nhiễu. **Đây không phải dữ liệu học sinh thật.** Kết quả: **218/218 kiểm tra đạt**.

| # | Tình huống | 5 tiêu chí | Xếp loại | Điểm |
|---|---|---|---|---|
| 1a | Thấp tay tốt (chéo 60°) | Đ Đ Đ Đ Đ | Đạt giỏi | 10 |
| 1b | Cao tay tốt | Đ Đ Đ Đ Đ | Đạt giỏi | 9,4 |
| 2 | Thấp tay trung bình | Đ Đ CCT CCT Đ | Đạt trung bình | 8,1 |
| 3a | Thấp tay sai rõ | CĐ CĐ — CĐ CCT | Chưa đạt (tạm tính 0/4) | 3,5 |
| 3b | Cao tay sai rõ | CĐ CĐ CĐ CĐ CCT | Chưa đạt | 4,1 |
| 4a | Quay nghiêng 90° | Đ Đ Đ Đ Đ | Đạt giỏi | 10 |
| 4b | Quay chính diện | Đ Đ — Đ Đ | Đạt giỏi (tạm tính 4/4) | 9,7 |
| 5 | Video kém chất lượng (thiếu sáng, nhiễu) | — — — — — | Chưa đủ dữ liệu để xếp loại | — |
| 6 | Nhiều lần chuyền: 4 tốt, 1 hỏng | Đ Đ Đ Đ Đ | Đạt giỏi | 10 |
| 7 | Không thấy bóng | Đ Đ — Đ — | Đạt giỏi (tạm tính 3/3) | 10 |
| 8 | Chỉ thấy nửa trên cơ thể | — Đ Đ — Đ | Đạt giỏi (tạm tính 3/3) | 10 |
| 9 | Cao tay, 8 lần chuyền, quay nghiêng | Đ Đ Đ Đ Đ | Đạt giỏi | 9,3 |
| 10 | Không nhận diện được bàn tay | Đ Đ Đ Đ Đ | Đạt giỏi (nội dung ghép tay: chưa đủ dữ liệu) | 10 |

Ký hiệu: Đ = Đạt, CCT = Cần cải thiện, CĐ = Chưa đạt, — = Chưa đủ dữ liệu quan sát.

### 3.2 Giao diện trên Chrome
- Lịch sử, Kết quả A–E (có 4 ảnh lỗi, 4 ảnh giai đoạn), tab điều chỉnh không bắt buộc, PDF (7 trang) và Word đều có đủ mục A–E.
- Bảng thống kê và CSV, Cấu hình, Tải video: **không có lỗi JavaScript**.

## 4. Giới hạn cần biết
- **Các ngưỡng mới chưa được hiệu chỉnh trên video học sinh thật.** Các phép đo gián tiếp (hướng mắt, tiếp xúc ngón tay, độ xoáy, trúng mục tiêu) đã được kiểm bằng mô phỏng. Nên chạy thử trên vài video thật của lớp và chỉnh khoảng trong *Cấu hình → Bộ tiêu chí* nếu cần.
- **Bàn tay chiếm ít điểm ảnh**, nên video xa hoặc mờ thường cho "Chưa đủ dữ liệu quan sát" ở nội dung hình tay. Đây là kết quả đúng: AI không đoán khi không thấy rõ.
- **AI không thấy ô mục tiêu và lưới.** "Bóng đến mục tiêu" được ước lượng từ hướng và độ cao đường bay. Chiều cao lưới là tham số (mặc định 2,24 m).

## 5. Tệp thay đổi
- **Mới:**
  - `js/core/handball.js`
  - `js/core/coaching.js`
  - `models/hand_landmarker.task`
  - `THAY_DOI_TU_DONG_V3.md`
- **Sửa:**
  - `js/core/pose.js`, `pipeline.js`, `storage.js`, `balltrack.js`, `analysis.js`, `evaluator.js`, `feedback.js`, `render.js`
  - `js/service.js`, `js/main.js`, `js/report.js`, `js/config.js`, `css/style.css`
  - `config/tieu_chi.json`, `config/xep_loai.json`, `config/phan_tich.json`
  - `tests/mo_phong_khung_xuong.mjs`, `tests/tinh_huong.mjs`, `tests/kiem_thu_danh_gia.mjs`
  - `README.md`
- **Không sửa:** `config/xep_loai.goc.json` (nguyên văn tài liệu gốc) và cách chạy trên Windows (`CHAY_WEB_WINDOWS.bat`).
- **Kết quả đã lưu từ bản cũ** được tính lại tự động theo phiên bản 3 khi mở.
