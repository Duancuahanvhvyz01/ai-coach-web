# AI Coach – Phân tích kỹ thuật chuyền bóng chuyền (bản web HTML)

Bản này chạy **hoàn toàn trong trình duyệt** (HTML + JavaScript). Không cần Python, không cần máy chủ xử lý, video **không rời khỏi máy** người dùng.
Hai kỹ thuật: **chuyền bóng thấp tay** và **chuyền bóng cao tay**, mỗi kỹ thuật 5 tiêu chí lấy nguyên văn từ tài liệu *Tiêu chí đánh giá.docx*.

## 1. Cách mở

> **Không mở trực tiếp bằng cách bấm đúp `index.html`** (địa chỉ `file://`). Trình duyệt chặn việc tải mô hình AI ở chế độ này, trang sẽ báo lỗi.
> Hãy dùng một trong ba cách dưới đây.

### Cách A – Đưa lên GitHub Pages (khuyên dùng, có link cho cả lớp)
1. Tạo tài khoản GitHub, bấm **New repository**, đặt tên (ví dụ `ai-coach`), chọn **Public**, bấm **Create**.
2. Trong repository mới, bấm **Add file → Upload files**, kéo **toàn bộ nội dung** của thư mục giải nén (gồm `index.html`, `js/`, `css/`, `models/`, `vendor/`, `config/`, `coi-serviceworker.js`...) vào. Bấm **Commit changes**.
   - Nếu GitHub báo tệp quá lớn khi kéo cả thư mục, tải lên từng thư mục một (mỗi tệp đều nhỏ hơn 25 MB, nên tải được qua giao diện web).
3. Vào **Settings → Pages**, mục *Build and deployment* chọn **Deploy from a branch**, nhánh `main`, thư mục `/ (root)`, bấm **Save**.
4. Đợi 1–2 phút, link có dạng `https://<tên-tài-khoản>.github.io/ai-coach/`. Gửi link này cho học sinh.

Lần đầu mở, trang sẽ tự tải lại một lần (do `coi-serviceworker.js` bật chế độ đa luồng để phân tích nhanh gấp khoảng 2 lần). Đây là hành vi bình thường.

### Cách B – Chạy trên máy Windows
Bấm đúp **`CHAY_WEB_WINDOWS.bat`**. Một cửa sổ đen hiện ra và trình duyệt tự mở `http://localhost:8000`. Giữ cửa sổ đen mở trong lúc dùng, đóng nó để dừng. Không cần cài gì (dùng PowerShell có sẵn của Windows).
Nếu Windows SmartScreen cảnh báo, chọn *More info → Run anyway*.

### Cách C – Chạy trên macOS / Linux
Bấm đúp **`CHAY_WEB_MAC_LINUX.command`** (macOS) hoặc chạy `sh CHAY_WEB_MAC_LINUX.command`. Cần `python3` (macOS tự đề nghị cài nếu chưa có). Python ở đây **chỉ dùng làm máy chủ tĩnh** để phát tệp, toàn bộ phân tích vẫn chạy trong trình duyệt.
Nếu macOS chặn, chuột phải vào tệp → *Open*.

### Trình duyệt hỗ trợ
Chrome, Edge (bản mới) cho kết quả tốt nhất. Firefox và Safari mở được nhưng có thể chậm hơn hoặc không xuất được video có chú thích dạng MP4 (sẽ xuất WebM).

## 2. Video đầu vào
- Khuyên dùng **MP4 (H.264)**, quay ngang, thấy rõ toàn thân, camera đứng yên, góc quay **chính diện hoặc chéo 45°**, đủ sáng.
- MOV từ iPhone (HEVC) chỉ mở được trên Safari/Edge có hỗ trợ HEVC. Nếu báo lỗi, chuyển sang MP4 H.264 (ví dụ bằng *HandBrake* hoặc chọn "Tương thích nhất" trong cài đặt camera iPhone).
- **AVI không hỗ trợ** (trình duyệt không đọc được) – hãy chuyển sang MP4.
- Video nhiều người: dùng nút **Quét người** để chọn đúng ID học sinh cần chấm.

## 3. Hệ thống đo được gì – và không đo được gì
| Loại | Cách xử lý |
|---|---|
| Góc khớp, tư thế, chuỗi động tác, vị trí tay so với thân | Đo từ khung xương (MediaPipe Pose). Mỗi số đo ghi rõ **2D (ảnh) hay 3D (ước lượng)** và **độ tin cậy** Cao/Trung bình/Thấp. |
| Quỹ đạo bóng | Nhận diện bóng bằng mô hình YOLOX-tiny + bám vết. Chỉ báo kết quả khi thực sự thấy bóng; không thấy thì ghi **"Chưa đủ dữ liệu"**. |
| Hình bàn tay, ngón cái, ngón tay xòe | MediaPipe Hands (21 điểm mỗi bàn tay) trên vùng cắt quanh cổ tay. Không thấy bàn tay → dùng điểm ngón của khung xương, độ tin cậy giảm (không đủ để kết luận Chưa đạt). |
| Hướng mắt, điểm tiếp xúc tay–bóng, hướng/độ cao/độ lệch đường bóng, độ xoáy, số lần bóng đến mục tiêu | **AI ước lượng gián tiếp** (từ đầu–bóng, quỹ đạo bóng). Có ghi rõ hạn chế và độ tin cậy thấp hơn phép đo trực tiếp. |

- **Đánh giá hoàn toàn tự động (phiên bản 3)**: không còn trạng thái "Chờ GV xác nhận". Bốn trạng thái: **Đạt · Cần cải thiện · Chưa đạt · Chưa đủ dữ liệu quan sát**. Trạng thái cuối chỉ áp dụng cho nội dung/tiêu chí thiếu bằng chứng và **không khóa** kết quả chung (xem `THAY_DOI_TU_DONG_V3.md`).
- Tiêu chí chưa đo được **không bao giờ** tự coi là Đạt hay Chưa đạt, và không bị tính 0 điểm.
- Mỗi phép đo được chấm **theo từng lần chuyền**, tổng hợp bằng trung vị và tỷ lệ số lần đạt; có **dung sai sai số đo** riêng (khoảng yêu cầu của tài liệu giữ nguyên). Chỉ kết luận **Chưa đạt** khi sai rõ, lặp lại và đủ độ tin cậy.
- Không có kết quả mẫu hay dữ liệu giả; mọi con số đều tính từ video được tải lên.
- Góc quay không phù hợp (ví dụ quay ngang thân khi cần chính diện) sẽ hiện cảnh báo và hạ độ tin cậy.
- Mỗi ngưỡng ghi rõ nguồn: **Tài liệu** (số lấy đúng từ tài liệu, ví dụ "gối 120–150°") hay **Hệ thống đề xuất** (tài liệu chỉ mô tả bằng lời). Dung sai đo và vùng cận ngưỡng là đề xuất của hệ thống, có ghi lý do; giáo viên sửa trong **Cấu hình → Bộ tiêu chí / Tham số phân tích** hoặc tệp `config/tieu_chi.json`, `config/phan_tich.json`.

## 4. Xếp loại tự động
Quy tắc vận hành ghi trong `config/xep_loai.json` (nguyên văn tài liệu gốc giữ nguyên trong cùng tệp và trong `xep_loai.goc.json`):
- **5/5 tiêu chí đạt → Đạt giỏi · 4/5 → Đạt khá · 3/5 → Đạt trung bình · dưới 3/5 → Chưa đạt.** "Cần cải thiện" không cộng vào số tiêu chí đạt.
- Có tiêu chí "Chưa đủ dữ liệu quan sát": tính **tỷ lệ đạt trên các tiêu chí có bằng chứng**, quy về thang 5 (làm tròn xuống) rồi tra bảng. Từ 3 tiêu chí có bằng chứng → **tạm tính**; 1–2 tiêu chí → **sơ bộ, độ tin cậy thấp**; không tiêu chí nào → không xếp loại.
- Mọi kết quả kèm **điểm tổng hợp /10** và **độ tin cậy của AI**.
- Giáo viên vẫn có thể sửa quy tắc trong **Cấu hình → Quy tắc xếp loại**, hoặc điều chỉnh kết quả trong tab *Điều chỉnh của giáo viên (không bắt buộc)*.

## 5. Dữ liệu và quyền riêng tư
- Video và kết quả lưu trong **IndexedDB của trình duyệt** trên chính máy đó (trang *Lịch sử*). Không gửi đi đâu.
- Xoá dữ liệu: trang *Lịch sử* → Xoá, hoặc xoá dữ liệu trang web trong cài đặt trình duyệt.
- Cấu hình giáo viên lưu trong trình duyệt; dùng **Cấu hình → Sao lưu** để xuất/nhập tệp JSON giữa các máy.
- Mô hình **Heavy** (chính xác nhất) tải từ máy chủ Google khi chọn, cần Internet. Mô hình Lite/Full có sẵn trong gói, chạy được không cần mạng (sau khi trang đã mở).

## 6. Xuất kết quả
Kết quả **tự động lưu** vào *Lịch sử* và *Bảng thống kê* (xuất CSV mở bằng Excel). PDF, Word (.docx) theo bố cục A–E (tổng quan, bảng 5 tiêu chí, ưu điểm/hạn chế/hướng cải thiện, kết luận, minh chứng có ảnh khung hình lỗi), video có khung xương và chú thích, bảng số đo CSV, dữ liệu khung xương JSON – trong tab **Xuất báo cáo** của trang *Kết quả*.

## 7. Kiểm thử đã làm
- **Phiên bản 3** (tự động đánh giá và nhận xét): `node tests/kiem_thu_danh_gia.mjs` chạy 13 tình huống mô phỏng (khung xương + bàn tay + bóng) – 218/218 kiểm tra đạt; chạy thử giao diện trên Chrome (kết quả A–E, ảnh lỗi, thống kê, CSV, PDF, Word, cấu hình) không lỗi JavaScript. Chi tiết: `THAY_DOI_TU_DONG_V3.md`.
- **Phiên bản đánh giá 2** (sửa lỗi chấm Chưa đạt hàng loạt): `node tests/kiem_thu_danh_gia.mjs` chạy 8 tình huống trên khung xương mô phỏng (tốt, trung bình, sai rõ, quay nghiêng/chính diện, thiếu sáng, nhiều lần chuyền, không thấy bóng, mất phần chân) – 119/119 kiểm tra đạt. Chi tiết và giới hạn: `THAY_DOI_DANH_GIA.md`.
- (Bản trước) Lõi phân tích được chuyển từ bản Python v3 sang JavaScript từng dòng. So trên cùng dữ liệu khung xương: **550/550 số đo trùng khớp tuyệt đối** với Python. Phiên bản 2 cố ý sửa một số phép đo (độ tin cậy góc chính diện, nâng tay, phối hợp lực) nên sẽ không còn khớp tuyệt đối ở các phép đo đó (`node tests/compare_python.js <thư mục json xuất từ Python>`); phần bám vết bóng cũng khớp (`tests/compare_ball.js`).
- Chạy thử toàn bộ luồng trên Chrome: tải video → quét người → phân tích → kết quả → GV đánh giá → xuất PDF/Word/CSV → lịch sử → cấu hình, không lỗi.
- Trên **video thật**, kết quả trình duyệt có thể **khác nhẹ** so với bản Python (ví dụ phát hiện 73 điểm bóng thay vì 64, thêm 1 lần chạm) do bộ giải mã video và thư viện chạy mô hình khác nhau. Thuật toán và ngưỡng là như nhau.
- Tốc độ tham khảo: video 15 giây, chế độ *Nhanh*, có nhận diện bóng ≈ 1 phút trên máy 4 nhân. Tắt nhận diện bóng nhanh hơn nhiều.
- **Chưa có video thử cho kỹ thuật cao tay**; mới kiểm thử thực tế với thấp tay.
- Những pha tung bóng cận cảnh đầu video có thể bị đếm thành lần chuyền: giáo viên có thể loại các lần đó trong tab *Điều chỉnh của giáo viên (không bắt buộc)*.

## 8. Cấu trúc mã
```
index.html, css/style.css       giao diện
js/main.js                      các trang và điều hướng
js/service.js                   chạy phân tích, lưu/đọc kết quả
js/config.js                    tiêu chí, xếp loại, tham số (có thể sửa)
js/report.js, js/charts.js      báo cáo PDF/Word, biểu đồ
js/core/pipeline.js             đọc video, lấy mẫu khung hình
js/core/pose.js                 MediaPipe Pose + Hands, bám vết người
js/core/balldetect.js, balltrack.js   nhận diện + bám vết bóng
js/core/metrics.js, phases.js, analysis.js   số đo, pha động tác, lần chuyền
js/core/evaluator.js, feedback.js     chấm 5 tiêu chí (theo từng lần chuyền, dung sai, 4 trạng thái), xếp loại, nhận xét tự động
js/core/handball.js             phép đo bàn tay, hướng mắt, đường bóng (phiên bản 3)
js/core/coaching.js             kho nhận xét sư phạm: điểm mạnh, lỗi, nguyên nhân, cách sửa
js/core/render.js               vẽ khung xương, ảnh minh chứng, xuất video
js/core/storage.js              IndexedDB
config/                         tieu_chi.json, xep_loai.json (+ bản gốc), phan_tich.json
models/, vendor/                mô hình AI và thư viện (chạy offline)
tools/                          máy chủ tĩnh cho Windows (PowerShell) và macOS/Linux (Python)
tests/                          kiểm thử: kiem_thu_danh_gia.mjs (13 tình huống mô phỏng), compare_python.js, compare_ball.js
THAY_DOI_DANH_GIA.md            giải thích nguyên nhân lỗi và thay đổi ngưỡng/thuật toán (phiên bản 2)
THAY_DOI_TU_DONG_V3.md          nâng cấp tự động đánh giá và nhận xét (phiên bản 3)
```

## 9. Giấy phép thành phần
MediaPipe Tasks Vision (Apache-2.0) · ONNX Runtime Web (MIT) · YOLOX (Apache-2.0) · Plotly.js (MIT) · jsPDF, jspdf-autotable (MIT) · docx (MIT) · coi-serviceworker (MIT) · phông Be Vietnam Pro (SIL OFL 1.1) · phông DejaVu (Bitstream Vera/DejaVu licence). Tệp giấy phép nằm trong `vendor/`.
