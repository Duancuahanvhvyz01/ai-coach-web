# Sửa lỗi "video nào cũng bị chấm Chưa đạt" – Giải thích thay đổi (phiên bản đánh giá 2)

Tài liệu này đi kèm mã nguồn AI Coach đã sửa. Nội dung: nguyên nhân gốc rễ, logic tổng hợp mới, bảng ngưỡng và dung sai, phân biệt phần AI / phần giáo viên, quy tắc xếp loại, kết quả kiểm thử và giới hạn còn lại.

## 1. Tóm tắt

- Lỗi chấm "Chưa đạt" hàng loạt **không do một ngưỡng sai mà do nhiều nguyên nhân cộng dồn**: quy tắc gộp "nghiêm ngặt" ở hai tầng, phần chờ giáo viên chặn mọi tiêu chí, dung sai đo bằng 0, một số phép đo lấy theo một khung hình, và một lỗi tính độ tin cậy khiến gối đang khuỵu bị đọc thành "đứng thẳng" khi quay chính diện.
- **Khoảng yêu cầu trong tài liệu được giữ nguyên** (ví dụ gối 120°–150°, khuỷu 165°–180°). Thay đổi nằm ở chỗ: thêm *dung sai sai số đo* riêng cho từng phép đo (có ghi lý do, giáo viên chỉnh được), thêm trạng thái **Cần cải thiện**, đánh giá **theo từng lần chuyền** rồi tổng hợp bằng **trung vị và tỷ lệ số lần đạt**, và chỉ kết luận **Chưa đạt** khi sai rõ, lặp lại, đủ độ tin cậy.
- **Chưa đủ dữ liệu** và **Chờ GV xác nhận** không bao giờ bị tính là Chưa đạt, cũng không bao giờ tự thành Đạt.
- Mâu thuẫn xếp loại 4/5 (Khá/Giỏi) và thiếu mức 5/5 **không bị tự ý giải quyết**: hệ thống báo rõ, có nút "Dùng phương án đề xuất" để giáo viên xem rồi tự xác nhận.
- Đã kiểm thử 8 tình huống (11 video mô phỏng) bằng `node tests/kiem_thu_danh_gia.mjs` (119/119 kiểm tra đạt) và chạy toàn bộ giao diện trên Chrome (Lịch sử → Kết quả → GV xác nhận → xuất PDF/Word → Cấu hình) **không có lỗi JavaScript**.

## 2. Đối chiếu tiêu chí gốc

Hai kỹ thuật, mỗi kỹ thuật 5 tiêu chí, giữ nguyên nguyên văn trong `config/tieu_chi.json`. Mỗi yêu cầu được tách thành phần AI đo được (`tu_dong`) và phần giáo viên quan sát (`gv`, `gv_so_lieu`).

**Chuyền bóng thấp tay**

| Tiêu chí | Yêu cầu | AI đo | Giáo viên xác nhận |
|---|---|---|---|
| 1. Tư thế chuẩn bị | 1.1 chân 1,0–1,3 lần vai · 1.2 gối 120–150° · 1.3 ngả thân 15–30° · 1.4 trọng tâm thấp, mắt nhìn bóng, di chuyển | 1.1, 1.2, 1.3 (ngưỡng tài liệu); 1.4 hạ hông (ngưỡng hệ thống) | Mắt hướng về bóng; chủ động di chuyển |
| 2. Tạo hình tay | 2.1 bàn tay chồng, ngón cái song song · 2.2 khuỷu 165–180° · 2.3 cẳng tay khép · 2.4 vai cân, tay ổn định | 2.2 (tài liệu); 2.3, 2.4 (hệ thống) | **2.1 toàn bộ** |
| 3. Điểm tiếp xúc | 3.1 1/3 cẳng tay gần cổ tay · 3.2 cân đối · 3.3 cẳng tay hướng mục tiêu · 3.4 không chạm bàn tay/cổ tay/khuỷu | 3.1 (tài liệu), 3.2, 3.4 (hệ thống) – cần thấy bóng | **3.3** |
| 4. Phối hợp lực | 4.1 đạp chân, duỗi gối, nâng hông · 4.2 gối thay đổi 20–40° · 4.3 tay không quá vai · 4.4 khuỷu gần thẳng khi chạm | 4.1 (hệ thống), 4.2, 4.3, 4.4 (tài liệu) | Hướng vung tay (4.3) |
| 5. Đường bóng | 5.1 đúng hướng, vòng cung ổn định · 5.2 vượt lưới · 5.3 lệch ≤ 15° · 5.4 ≥ 4/5 lần đến mục tiêu | Độ ổn định vòng cung (R², hệ thống) | **Hướng bóng, vượt lưới, độ lệch hướng, số lần đến mục tiêu** |

**Chuyền bóng cao tay**

| Tiêu chí | Yêu cầu | AI đo | Giáo viên xác nhận |
|---|---|---|---|
| 1. Tư thế chuẩn bị | 1.1 chân 1,0–1,3 vai · 1.2 gối 120–150° · 1.3 ngả thân 10–25° · 1.4 trọng tâm thấp, chân linh hoạt, mắt quan sát | 1.1–1.3 (tài liệu); hạ hông (hệ thống) | Chân linh hoạt; mắt quan sát bóng |
| 2. Hình tay | 2.1 khuỷu 90–120° · 2.2 khuỷu mở sang hai bên · 2.3 tam giác ngón cái–trỏ, bàn tay hình túi | 2.1 (tài liệu), 2.2 (hệ thống) | **2.3 toàn bộ** |
| 3. Điểm tiếp xúc | 3.1 trước trán 15–20 cm · 3.2 tâm bóng trước trán · 3.3 khuỷu 90–120° khi chạm · 3.4 chạm bằng chai ngón tay | 3.1, 3.3 (tài liệu), 3.2 (hệ thống) | **3.4** |
| 4. Phối hợp lực | 4.1 gối 120–150° → 160–175° · 4.2 biên độ 20–40° · 4.3 khuỷu 90–120° → 150–175° · 4.4 cổ tay 10–30°, phối hợp | Tất cả (tài liệu; phối hợp: hệ thống). Cổ tay thường độ tin cậy thấp → Chưa đủ dữ liệu | – |
| 5. Đường bóng | 5.1 góc phóng 45–60° · 5.2 vòng cung ổn định, ít xoáy · 5.3 lệch ≤ 10–15° | 5.1 (tài liệu), vòng cung (hệ thống) | **Độ xoáy, độ lệch hướng** |

Các nội dung AI **không** tự kết luận (hai bàn tay chồng, ngón cái song song, tam giác ngón tay, chai ngón tay, mắt hướng về bóng, bóng đến đúng mục tiêu, bóng vượt lưới, độ xoáy, độ lệch hướng trên sân) luôn ở trạng thái **Chờ GV xác nhận** trong tab *Kết quả → Chi tiết & giáo viên xác nhận*. Giáo viên chọn Đạt / Cần cải thiện / Chưa đạt; khi chưa chọn, nội dung đó không ảnh hưởng tới kết quả.

## 3. Nguyên nhân gốc rễ

Đã tái hiện lỗi trên bản cũ bằng bộ dữ liệu khung xương mô phỏng (mục 8) trước khi sửa.

1. **Gộp "nghiêm ngặt" ở hai tầng** (`js/core/evaluator.js`, hàm `combine`, `quy_tac_gop_tieu_chi = "nghiem_ngat"`). Một thành phần Chưa đạt → cả yêu cầu Chưa đạt → cả tiêu chí Chưa đạt. Tiêu chí 2 thấp tay có 5 phép đo tự động, tiêu chí 4 cao tay có 7: chỉ cần 1 trong số đó lệch nhẹ là mất cả tiêu chí. Với khoảng 17 phép đo tự động mỗi video, xác suất "không phép đo nào lệch" là rất thấp.
2. **Phần chờ giáo viên chặn mọi tiêu chí.** Bản cũ coi "Chờ GV xác nhận" = "Chưa đủ dữ liệu" và yêu cầu *mọi* thành phần đều Đạt. Cả 5 tiêu chí thấp tay đều có ít nhất một nội dung giáo viên, nên AI **không bao giờ** kết luận được tiêu chí nào Đạt (số tiêu chí đạt luôn = 0). Khi đó chỉ cần 3 tiêu chí có một phép đo lệch là hàm xếp loại kết luận "Chưa đạt (dù N tiêu chí còn thiếu dữ liệu)".
3. **Dung sai đo bằng 0** (`dung_sai_nguong_do: 0`). "Vùng cận ngưỡng" chỉ thêm một câu cảnh báo, không đổi kết quả. Ví dụ trên video mô phỏng cao tay tốt: góc phóng 60,4° (yêu cầu 45–60°) → Chưa đạt; khuỷu 85° (yêu cầu 90–120°) → Chưa đạt, dù sai số đo của MediaPipe từ video một camera thường 5–10°.
4. **Lấy một khung hình cực trị.** "Biên độ nâng tay không vượt quá vai" lấy giá trị **lớn nhất** trong cả cửa sổ tới 1 giây sau khi chạm bóng – gồm cả lúc học sinh giơ tay bắt bóng hay chuẩn bị lần sau.
5. **Phối hợp lực chỉ 0/1.** Thiếu một yếu tố (ví dụ duỗi gối và nâng hông lệch nhau 0,27 s với ngưỡng 0,25 s, trong khi video 10–15 khung/giây có sai số thời gian ±0,1 s) là cả yêu cầu Chưa đạt.
6. **Lỗi độ tin cậy ở góc quay chính diện** (`js/core/metrics.js`, hàm `joint`). Bản cũ tăng độ tin cậy lên ≥ 0,85 cho mọi góc 2D > 165° ("chi thẳng nhìn góc nào cũng thẳng"). Nhưng gối đang khuỵu 135° nhìn từ trước mặt cũng hiện trên ảnh như ~175°. Kết quả: gối bị đọc là "đứng thẳng" với độ tin cậy cao → góc gối chuẩn bị, biên độ duỗi gối, phối hợp lực đều Chưa đạt. Video mô phỏng quay chính diện của học sinh làm tốt bị kết luận thẳng **"Chưa đạt"**.
7. **Mất lần chuyền / tính lần chuyền hỏng.** Khi bộ nhận diện bóng sót đúng khung hình chạm tay (thường gặp ở 10–15 khung/giây), lần chuyền đó bị mất hẳn. Ngược lại, lần chuyền sát đầu/cuối video (không thấy giai đoạn chuẩn bị/thực hiện lực) hoặc lần nhận diện sai vẫn được đưa vào tổng hợp.
8. **Tham số cũ lưu trong trình duyệt.** Trang Cấu hình lưu tham số vào `localStorage`; máy nào đã từng bấm "Lưu tham số" sẽ tiếp tục dùng quy tắc nghiêm ngặt + dung sai 0 dù sửa file `config/`.
9. **Lịch sử lệch giao diện.** Trang Lịch sử hiện tóm tắt lưu lúc phân tích, không cập nhật khi đổi cấu hình/quy tắc.

## 4. Logic đánh giá mới

### 4.1 Năm trạng thái

| Trạng thái | Khi nào | Ảnh hưởng xếp loại |
|---|---|---|
| **Đạt** | Đủ dữ liệu tin cậy, phần lớn số lần đạt (trong dung sai đo) | Cộng vào số tiêu chí đạt |
| **Cần cải thiện** | Đủ dữ liệu tin cậy nhưng chưa ổn định / sai lệch nhỏ (vùng cận ngưỡng), hoặc sai nhưng chưa đủ bằng chứng (ít lần, độ tin cậy chưa cao) | Không cộng vào số tiêu chí đạt (đúng thang 3/5–4/5 của tài liệu), nhưng **không** ghi là Chưa đạt; hiện trong nhận xét chi tiết |
| **Chưa đạt** | Sai rõ ngoài dung sai + vùng cận ngưỡng, ở ≥ 50% số lần hợp lệ và ≥ 2 lần, trung vị cũng sai rõ, độ tin cậy ≥ 0,6 | Không cộng |
| **Chưa đủ dữ liệu** | Không thấy khớp/bóng, không xác định được lần chuyền, độ tin cậy < 0,5, sai góc quay | Không tính – xếp loại ghi "Chưa thể kết luận" nếu còn khả năng khác nhau |
| **Chờ GV xác nhận** | Nội dung AI không đo được, giáo viên chưa chọn | Như trên |

### 4.2 Tầng 1 – từng phép đo, từng lần chuyền

Mỗi giá trị được phân vùng so với khoảng yêu cầu `[a, b]`:

- **trong khoảng** → đạt;
- **lệch ≤ dung sai đo** → đạt (ghi "trong dung sai đo");
- **lệch trong vùng cận ngưỡng** (ngay sau dung sai) → cận ngưỡng;
- **lệch hơn nữa** → sai rõ.

Dung sai thực dùng = dung sai của phép đo × *hệ số dung sai chung* (mặc định 1, giáo viên chỉnh) × hệ số theo độ tin cậy (Cao 1,0 · Trung bình 1,1 · Thấp 1,2). Phép đo có độ tin cậy < 0,5 không dùng để kết luận.

Tổng hợp trên các **lần chuyền hợp lệ**:

- **Đạt** nếu ≥ 60% số lần đạt (ví dụ 3/5, 4/5).
- **Chưa đạt** nếu ≥ 50% số lần sai rõ, ít nhất 2 lần sai rõ, trung vị sai rõ và độ tin cậy trung vị ≥ 0,6. Nếu chỉ có 1 lần hợp lệ thì cần độ tin cậy Cao (≥ 0,75).
- Còn lại **Cần cải thiện** (kèm lý do, ví dụ "độ tin cậy 0,55 < 0,6 – sai lệch có thể do hạn chế nhận diện, giáo viên nên xem lại").

Ví dụ yêu cầu: 5 lần chuyền, 4 lần đạt, 1 lần chưa tốt → 80% ≥ 60% → **Đạt**; kết quả từng lần vẫn hiện riêng.

### 4.3 Tầng 2–3 – yêu cầu và tiêu chí

Điểm = trung bình các phần **đã có kết luận** (Đạt = 1, Cần cải thiện = 0,5, Chưa đạt = 0). Phần Chưa đủ dữ liệu / Chờ GV không được tính là 0.

- **Yêu cầu**: Đạt nếu điểm ≥ 0,75; Chưa đạt nếu ≤ 0,3; còn lại Cần cải thiện. (Ví dụ 2 phép đo "gối 120–150° → 160–175°": một Đạt, một Chưa đạt → Cần cải thiện, thay vì Chưa đạt như cũ.)
- **Tiêu chí**: cần ≥ 60% số yêu cầu có kết luận. Đạt nếu điểm ≥ 0,7; Chưa đạt nếu < 0,4 và có yêu cầu Chưa đạt; còn lại Cần cải thiện. Nếu chưa đủ 60%: ghi **Chờ GV xác nhận** khi phần còn thiếu là phần giáo viên (giáo viên xác nhận xong là kết luận được), ngược lại **Chưa đủ dữ liệu**.
- Tiêu chí có phần chờ giáo viên được đánh dấu "kết quả tạm thời cho tới khi giáo viên xác nhận".
- Quy tắc cũ vẫn chọn được ("Nghiêm ngặt – cách chấm cũ") nhưng không còn là mặc định.

### 4.4 Từng lần chuyền

- Mỗi lần chuyền có kết quả riêng (điểm = tỷ lệ phép đo đạt): Đạt ≥ 0,75 · Chưa đạt < 0,55 · còn lại Cần cải thiện.
- **Tự động loại** khỏi tổng hợp: lần sát đầu video (< 0,5 s, không thấy chuẩn bị) hoặc sát cuối (< 0,3 s), và lần đo được < 40% số phép đo (nhận diện sai, khuất). Lý do được ghi rõ; giáo viên vẫn có thể loại thêm lần nhận nhầm.
- Nhận lại lần chuyền khi bóng sót đúng khung chạm tay: dùng điểm bóng đổi chiều (rơi xuống → bật lên) gần tay, độ tin cậy thấp hơn (`js/core/phases.js`).
- Giao diện, Word, PDF đều có bảng "Kết quả theo từng lần chuyền" và dòng tổng: số lần đạt / cần cải thiện / chưa đạt / không đủ dữ liệu / bị loại.

### 4.5 Sửa phép đo (`js/core/analysis.js`, `metrics.js`)

- Độ tin cậy góc 2D chỉ được nâng khi ước lượng 3D cũng xác nhận chi gần thẳng (sửa nguyên nhân 6).
- "Tay không vượt quá vai": chỉ xét giai đoạn thực hiện lực + 0,3 s, dùng **bách phân vị 90** thay cho giá trị lớn nhất.
- Phối hợp lực: giá trị = tỷ lệ yếu tố đạt (thấp tay 3 yếu tố, cao tay 5 yếu tố). Thiếu 1 yếu tố → Cần cải thiện; thiếu từ 2 → sai rõ. Ngưỡng lệch thời điểm 0,3 s (gối–hông) và 0,4 s (khuỷu–gối), chỉnh trong `phan_tich.json`, do sai số thời gian ±0,1 s ở 10–15 khung/giây.
- Các số đo theo giai đoạn vẫn là **trung vị** trên các khung hình đủ tin cậy; chuỗi góc đã được lọc điểm bất thường và làm mượt như trước.

## 5. Bảng ngưỡng và dung sai

"Tài liệu" = số lấy đúng từ tài liệu, **không bị thay đổi**. "Hệ thống đề xuất" = tài liệu chỉ mô tả bằng lời, hệ thống lượng hoá (giữ như bản trước). Dung sai đo và vùng cận ngưỡng đều là **đề xuất của hệ thống**, ghi trong `config/tieu_chi.json` (trường `dung_sai`, `vung_can_nguong`, `ly_do_dung_sai`), giáo viên chỉnh tại *Cấu hình đánh giá → Bộ tiêu chí*.

#### Chuyền bóng thấp tay

| Mã | Phép đo AI | Khoảng yêu cầu | Nguồn khoảng | Dung sai đo | Vùng cận ngưỡng | Lý do dung sai |
|---|---|---|---|---|---|---|
| 1.1 `stance` | Tỉ lệ khoảng cách hai cổ chân / chiều rộng hai vai | 1–1,3 lần | Tài liệu | ±0,1 | 0,15 | Điểm cổ chân dao động và phối cảnh camera làm tỉ lệ chân/vai lệch khoảng ±0,1–0,15 |
| 1.2 `knee_ready` | Góc khớp gối | 120–150° | Tài liệu | ±6 | 8 | Sai số góc khớp của mô hình khung xương MediaPipe từ video một camera thường khoảng 5–10° (hình chiếu, che khuất, rung điểm khớp) |
| 1.3 `lean_ready` | Góc giữa đoạn hông–vai và phương thẳng đứng, dương = ngả về trước | 15–30° | Tài liệu | ±5 | 6 | Sai số góc khớp của mô hình khung xương MediaPipe từ video một camera thường khoảng 5–10° (hình chiếu, che khuất, rung điểm khớp) |
| 1.4 `com_low` | Trọng tâm hạ thấp: hông ở giai đoạn chuẩn bị thấp hơn vị trí cao nhất của hông trong lần chuyền ít nhất 5% chiều dài chân | ≥ 0,05 × chiều dài chân | Hệ thống đề xuất | ±0,02 | 0,03 | Độ cao hông chuẩn hóa theo chiều dài chân có nhiễu khoảng ±0,02 |
| 2.2 `elbow_platform` | Góc khuỷu tay | 165–180° | Tài liệu | ±8 | 8 | Sai số góc khớp của mô hình khung xương MediaPipe từ video một camera thường khoảng 5–10° (hình chiếu, che khuất, rung điểm khớp) |
| 2.3 `forearms_close` | Khoảng cách hai cổ tay / chiều rộng vai quanh thời điểm tiếp xúc | ≤ 0,35 × chiều rộng vai | Hệ thống đề xuất | ±0,08 | 0,12 | Điểm cổ tay của hai tay đặt sát nhau thường bị nhận lệch vài cm |
| 2.4 `shoulder_level` | Độ nghiêng đường nối hai vai so với phương ngang | ≤ 10° | Hệ thống đề xuất | ±4 | 6 | Điểm vai dao động ±2–4° khi người xoay thân |
| 2.4 `arms_front` | Cổ tay nằm phía trước mặt phẳng thân người | ≥ 0 × chiều dài thân | Hệ thống đề xuất | ±0,05 | 0,1 | Ước lượng chiều sâu (3D) của cổ tay so với thân có nhiễu |
| 2.4 `arms_stable` | Hình tay giữ ổn định: độ dao động | ≤ 10° | Hệ thống đề xuất | ±4 | 6 | Rung điểm khớp làm độ lệch chuẩn góc khuỷu tăng thêm vài độ ngay cả khi tay giữ yên |
| 3.1 `contact_zone` | Vị trí hình chiếu tâm bóng lên cẳng tay tại khung hình bóng gần cẳng tay nhất | 0–0,334 phần cẳng tay (0 = cổ tay, 1 = khuỷu) | Tài liệu | ±0,06 | 0,1 | Tâm bóng chiếu lên cẳng tay lệch do bóng có bán kính ≈ 0,4 lần chiều dài cẳng tay và do thời điểm lấy mẫu |
| 3.2 `contact_center` | Độ lệch ngang của tâm bóng so với đường giữa hai cẳng tay | ≤ 0,25 × chiều rộng vai | Hệ thống đề xuất | ±0,1 | 0,1 | Độ lệch ngang chỉ đo được ở góc chính diện, sai số vị trí bóng ±0,1 vai |
| 3.4 `contact_not_joint` | Điểm tiếp xúc không rơi vào vùng bàn tay/cổ tay | 0,05–0,9 phần cẳng tay | Hệ thống đề xuất | ±0,05 | 0,1 | Như 3.1 |
| 4.1 `kinetic_chain` | Trong giai đoạn thực hiện lực: gối duỗi ra, hông nâng lên và hai chuyển động diễn ra đồng thời | ≥ 1 mức (0–1) | Hệ thống đề xuất | ±0 | 0,34 | Mức phối hợp = tỉ lệ yếu tố phối hợp đạt (duỗi gối, nâng hông, đồng thời…) |
| 4.2 `knee_change` | Biên độ duỗi gối = góc gối lớn nhất sau khi duỗi − góc gối nhỏ nhất trước khi duỗi | 20–40° | Tài liệu | ±5 | 6 | Biên độ là hiệu hai góc nên cộng dồn sai số đo của cả hai thời điểm |
| 4.3 `arms_below_shoulder` | Độ cao cổ tay so với đường ngang vai trong giai đoạn thực hiện lực đến 0,3 giây sau đó | ≤ 0 × chiều dài thân | Tài liệu | ±0,08 | 0,12 | Điểm vai của mô hình là tâm khớp vai (thấp hơn mỏm vai vài cm) |
| 4.4 `elbow_contact` | Góc khuỷu tay tại thời điểm tiếp xúc | 165–180° | Tài liệu | ±8 | 8 | Sai số góc khớp của mô hình khung xương MediaPipe từ video một camera thường khoảng 5–10° (hình chiếu, che khuất, rung điểm khớp) |
| 5.1 `arc_stable` | Độ khớp quỹ đạo bóng với đường parabol sau tiếp xúc | ≥ 0,95 R² | Hệ thống đề xuất | ±0,04 | 0,06 | Vị trí bóng rung vài pixel giữa các khung hình làm R² giảm dù quỹ đạo thật là parabol |

#### Chuyền bóng cao tay

| Mã | Phép đo AI | Khoảng yêu cầu | Nguồn khoảng | Dung sai đo | Vùng cận ngưỡng | Lý do dung sai |
|---|---|---|---|---|---|---|
| 1.1 `stance` | Tỉ lệ khoảng cách hai cổ chân / chiều rộng hai vai | 1–1,3 lần | Tài liệu | ±0,1 | 0,15 | Điểm cổ chân dao động và phối cảnh camera làm tỉ lệ chân/vai lệch khoảng ±0,1–0,15 |
| 1.2 `knee_ready` | Góc khớp gối | 120–150° | Tài liệu | ±6 | 8 | Sai số góc khớp của mô hình khung xương MediaPipe từ video một camera thường khoảng 5–10° (hình chiếu, che khuất, rung điểm khớp) |
| 1.3 `lean_ready` | Góc giữa đoạn hông–vai và phương thẳng đứng, dương = ngả về trước | 10–25° | Tài liệu | ±5 | 6 | Sai số góc khớp của mô hình khung xương MediaPipe từ video một camera thường khoảng 5–10° (hình chiếu, che khuất, rung điểm khớp) |
| 1.4 `com_low` | Trọng tâm hạ thấp: hông ở giai đoạn chuẩn bị thấp hơn vị trí cao nhất của hông trong lần chuyền ít nhất 5% chiều dài chân | ≥ 0,05 × chiều dài chân | Hệ thống đề xuất | ±0,02 | 0,03 | Độ cao hông chuẩn hóa theo chiều dài chân có nhiễu khoảng ±0,02 |
| 2.1 `elbow_shape` | Góc khuỷu tay của cả hai tay khi đón bóng | 90–120° | Tài liệu | ±8 | 8 | Sai số góc khớp của mô hình khung xương MediaPipe từ video một camera thường khoảng 5–10° (hình chiếu, che khuất, rung điểm khớp) |
| 2.2 `elbows_open` | Khoảng cách hai khuỷu tay / chiều rộng vai | ≥ 1 × chiều rộng vai | Hệ thống đề xuất | ±0,12 | 0,15 | Khoảng cách hai khuỷu trên hình phụ thuộc góc quay |
| 3.1 `contact_distance` | Khoảng cách từ trán đến mép bóng gần nhất tại thời điểm tiếp xúc, quy đổi cm theo đường kính bóng | 15–20 cm | Tài liệu | ±5 | 5 | Quy đổi cm theo đường kính bóng và điểm trán ước tính từ mắt–miệng, sai số khoảng ±5 cm |
| 3.2 `ball_front` | Tâm bóng nằm trước trán theo hướng mặt ít nhất một bán kính bóng | ≥ 1 × bán kính bóng | Hệ thống đề xuất | ±0,3 | 0,4 | Điểm trán ước tính từ mắt–miệng, sai số khoảng ±0,3 bán kính bóng |
| 3.3 `elbow_contact` | Góc khuỷu tay tại thời điểm tiếp xúc | 90–120° | Tài liệu | ±8 | 8 | Sai số góc khớp của mô hình khung xương MediaPipe từ video một camera thường khoảng 5–10° (hình chiếu, che khuất, rung điểm khớp) |
| 4.1 `knee_from` | Góc gối nhỏ nhất trước khi duỗi | 120–150° | Tài liệu | ±6 | 8 | Sai số góc khớp của mô hình khung xương MediaPipe từ video một camera thường khoảng 5–10° (hình chiếu, che khuất, rung điểm khớp) |
| 4.1 `knee_to` | Góc gối lớn nhất sau khi duỗi | 160–175° | Tài liệu | ±5 | 6 | Sai số góc khớp của mô hình khung xương MediaPipe từ video một camera thường khoảng 5–10° (hình chiếu, che khuất, rung điểm khớp) |
| 4.2 `knee_change` | Biên độ duỗi gối | 20–40° | Tài liệu | ±5 | 6 | Biên độ là hiệu hai góc nên cộng dồn sai số đo của cả hai thời điểm |
| 4.3 `elbow_from` | Góc khuỷu tay nhỏ nhất trước khi đẩy bóng | 90–120° | Tài liệu | ±8 | 8 | Sai số góc khớp của mô hình khung xương MediaPipe từ video một camera thường khoảng 5–10° (hình chiếu, che khuất, rung điểm khớp) |
| 4.3 `elbow_to` | Góc khuỷu tay lớn nhất sau khi đẩy bóng | 150–175° | Tài liệu | ±6 | 8 | Sai số góc khớp của mô hình khung xương MediaPipe từ video một camera thường khoảng 5–10° (hình chiếu, che khuất, rung điểm khớp) |
| 4.4 `wrist_ext` | Biên độ duỗi cổ tay | 10–30° | Tài liệu | ±6 | 8 | Điểm ngón tay của mô hình khung xương kém chính xác |
| 4.4 `kinetic_chain` | Duỗi gối, nâng hông và duỗi khuỷu tay diễn ra phối hợp | ≥ 1 mức (0–1) | Hệ thống đề xuất | ±0 | 0,34 | Mức phối hợp = tỉ lệ yếu tố phối hợp đạt (duỗi gối, nâng hông, đồng thời…) |
| 5.1 `launch_angle` | Góc bay ra của bóng so với phương ngang | 45–60° | Tài liệu | ±6 | 8 | Góc bay ra đo trên hình chiếu |
| 5.2 `arc_stable` | Độ khớp quỹ đạo bóng với đường parabol | ≥ 0,95 R² | Hệ thống đề xuất | ±0,04 | 0,06 | Vị trí bóng rung vài pixel giữa các khung hình làm R² giảm dù quỹ đạo thật là parabol |

Tham số chung (`config/phan_tich.json`, *Cấu hình → Tham số phân tích*):

| Tham số | Cũ | Mới | Ý nghĩa |
|---|---|---|---|
| `quy_tac_gop_tieu_chi` | nghiem_ngat | **theo_ty_le** | Cách gộp yêu cầu → tiêu chí (mục 4.3) |
| `dung_sai_nguong_do` | 0 | thay bằng dung sai riêng từng phép đo + `he_so_dung_sai` = 1 | 0 = so khớp tuyệt đối với tài liệu |
| `do_tin_cay_toi_thieu_phep_do` | 0,5 | 0,5 | Dưới mức này: Chưa đủ dữ liệu |
| `do_tin_cay_toi_thieu_ket_luan_chua_dat` | – | 0,6 | Chưa đạt cần bằng chứng tin cậy hơn |
| `ty_le_lan_chuyen_dat_toi_thieu` | 0,6 | 0,6 | Tỷ lệ lần đạt để phép đo Đạt |
| `ty_le_lan_sai_de_ket_luan_chua_dat` / `so_lan_sai_toi_thieu_ket_luan_chua_dat` | – | 0,5 / 2 | Lỗi phải lặp lại |
| `ty_le_phep_do_toi_thieu_moi_lan` | – | 0,4 | Lần chuyền đo được ít hơn → tự loại |
| `nguong_diem_dat_yeu_cau` / `nguong_diem_dat_tieu_chi` / `nguong_diem_chua_dat_tieu_chi` | – | 0,75 / 0,7 / 0,4 | Ngưỡng điểm gộp |
| `ty_le_yeu_cau_do_duoc_toi_thieu` | 0,5 (chỉ ở chế độ phụ) | 0,6 | Tỷ lệ yêu cầu phải có kết luận |

Khi mở trang lần đầu sau khi cập nhật, tham số cũ lưu trong trình duyệt (không có `phien_ban: 2`) được bỏ và hiện thông báo; quy tắc xếp loại giáo viên đã lưu **được giữ nguyên**.

## 6. Quy tắc xếp loại

Tài liệu ghi cả "Mức 2: Đạt 4/5 tiêu chí → Đạt khá" và "Đạt 4/5 tiêu chí → Đạt giỏi", và không ghi trường hợp 5/5. Hệ thống **không tự sửa** tài liệu:

- `config/xep_loai.json` giữ nguyên các dòng của tài liệu, `da_xac_nhan: false`. Khi chưa xác nhận, mọi màn hình và báo cáo đều hiện cảnh báo.
- 4/5 tiêu chí đạt → "Đạt khá hoặc Đạt giỏi (tài liệu chưa thống nhất cho 4/5 – cần giáo viên xác nhận)".
- 5/5 tiêu chí đạt → "Loại Đạt (5/5 tiêu chí) – tài liệu chưa quy định mức xếp loại, cần giáo viên xác nhận". Việc ghi *Loại Đạt* suy ra trực tiếp từ dòng "Đạt dưới 3/5 tiêu chí → Chưa đạt" (`nguong_loai_dat: 3`), không tự đặt mức Khá/Giỏi.
- *Cấu hình → Quy tắc xếp loại* có nút **Dùng phương án đề xuất (3 → TB, 4 → Khá, 5 → Giỏi)**. Nút chỉ điền sẵn vào bảng; giáo viên phải nhập tên, tích "Tôi xác nhận" và bấm Lưu thì mới áp dụng.
- "Cần cải thiện" không cộng vào số tiêu chí đạt. Khi còn tiêu chí chưa kết luận, hệ thống chỉ đưa ra xếp loại nếu mọi khả năng đều cho cùng kết quả; ngược lại ghi "Chưa thể kết luận… Hiện đạt X/5; có thể: …".
- Giao diện, báo cáo Word, PDF và Lịch sử dùng chung một kết quả. Lịch sử tự tính lại tóm tắt từ số đo đã lưu khi cách đánh giá hoặc cấu hình thay đổi (không cần chạy lại video).

## 7. Giáo viên điều chỉnh ở đâu

| Việc | Nơi chỉnh |
|---|---|
| Dung sai / vùng cận ngưỡng từng phép đo | Cấu hình đánh giá → Bộ tiêu chí (để trống = giá trị đề xuất) |
| Hệ số dung sai chung, độ tin cậy, tỷ lệ số lần, ngưỡng điểm, tự loại lần chuyền, chế độ gộp | Cấu hình đánh giá → Tham số phân tích |
| Quy tắc xếp loại 4/5, 5/5 | Cấu hình đánh giá → Quy tắc xếp loại |
| Nội dung AI không đo được, điều chỉnh kết quả từng yêu cầu, loại lần chuyền nhận nhầm | Kết quả → Chi tiết & giáo viên xác nhận |
| Chuyển cấu hình sang máy khác | Cấu hình đánh giá → Sao lưu cấu hình (đã gồm cả dung sai) |

## 8. Kiểm thử

**Cách làm.** Không có video thật kèm theo, nên đã viết bộ mô phỏng khung xương (`tests/mo_phong_khung_xuong.mjs`): sinh chuỗi 33 điểm khớp 2D + 3D có nhiễu, độ hiển thị, góc quay, quỹ đạo bóng (đi qua đúng bộ bám vết bóng của website), rồi chạy **toàn bộ** `analyzeTrack → evaluate → feedback` như khi phân tích video thật. Đây là dữ liệu kiểm thử, **không** dùng trong website và không phải kết quả học sinh.

Chạy: `node tests/kiem_thu_danh_gia.mjs` (thêm `-v` để in từng phép đo). Kết quả: **119/119 kiểm tra đạt**.

Kết quả của AI (chưa có giáo viên xác nhận) và sau khi giáo viên xác nhận phần quan sát:

| # | Tình huống | Bản cũ (sau khi GV xác nhận) | Bản mới – AI | Bản mới – sau khi GV xác nhận |
|---|---|---|---|---|
| 1a | Thấp tay tốt, góc chéo | Chưa thể kết luận | 3 Đạt, 2 Chờ GV, 0 Chưa đạt; 5/5 lần chuyền đạt | Loại Đạt (5/5) |
| 1b | Cao tay tốt, góc chéo | Chưa thể kết luận (có thể Chưa đạt / TB) – góc phóng 60,4° và khuỷu 85° bị chấm trượt | 5/5 Đạt | Loại Đạt (5/5) |
| 2 | Thấp tay trung bình (lần tốt lần lệch) | **Chưa đạt** | 2 Đạt, 1 Cần cải thiện, 2 Chờ GV; 3/4 lần đạt | 4/5 (Khá hoặc Giỏi – chờ xác nhận quy tắc) |
| 3a | Thấp tay sai rõ | Chưa đạt | 2 Chưa đạt, 1 Cần cải thiện, 0 Đạt; 3/3 lần chưa đạt → **Chưa đạt** | Chưa đạt |
| 3b | Cao tay sai rõ | Chưa đạt | 3 Chưa đạt; 5/5 lần chưa đạt → **Chưa đạt** | Chưa đạt |
| 4a | Thấp tay tốt, quay nghiêng 90° | Chưa thể kết luận | 3 Đạt, 0 Chưa đạt | Loại Đạt (5/5) |
| 4b | Thấp tay tốt, quay chính diện | **Chưa đạt** (gối khuỵu bị đọc thành đứng thẳng) | 3 Đạt, 1 Chưa đủ dữ liệu (điểm chạm cẳng tay không đo được ở góc chính diện), 0 Chưa đạt | 4/5, còn 1 tiêu chí Chưa đủ dữ liệu |
| 5 | Thiếu sáng, độ hiển thị thấp, nhiễu lớn | Chưa thể kết luận | 4 Chưa đủ dữ liệu; 3 lần chuyền tự loại vì đo được quá ít | Vẫn Chưa thể kết luận (không bị kết luận Chưa đạt) |
| 6 | 5 lần: 4 tốt, 1 hỏng | Chưa thể kết luận | 3 Đạt; 4 lần đạt, 1 lần cần cải thiện được ghi riêng | Loại Đạt (5/5) |
| 7 | Không nhận diện được bóng | Chưa thể kết luận | Tiêu chí 3 Chưa đủ dữ liệu; 1, 2, 4 Đạt | 4/5, còn 1 tiêu chí Chưa đủ dữ liệu |
| 8 | Chỉ thấy nửa trên cơ thể | Chưa thể kết luận | Tiêu chí 1 và 4 Chưa đủ dữ liệu; 2 Đạt | 3/5, còn 2 tiêu chí Chưa đủ dữ liệu |

Các kiểm tra tự động khác: kết quả không phải video nào cũng Đạt; yêu cầu không có số đo không bao giờ bị chấm Chưa đạt / Cần cải thiện; 4/5 theo tài liệu gốc báo xung đột chứ không tự chọn; phương án đề xuất khi được xác nhận cho kết quả nhất quán.

**Giao diện.** Chạy website trên Chrome (Playwright): nhập 3 kết quả mô phỏng vào trình duyệt với tóm tắt cũ → trang Lịch sử tự tính lại → mở Kết quả → tab GV xác nhận, lưu → Minh chứng → Nhận xét → xuất **PDF** và **Word** (mở lại kiểm tra bảng tóm tắt và bảng từng lần chuyền khớp giao diện) → Cấu hình: dùng phương án đề xuất + xác nhận, Bộ tiêu chí, Tham số, Sao lưu → các trang còn lại. Đã giả lập tham số cũ trong trình duyệt để kiểm tra chuyển đổi. **Không có lỗi JavaScript** (`pageerror`/`console.error`). Kiểm tra cú pháp `node --check` cho mọi tệp JS đã sửa.

## 9. Giới hạn còn lại – cần lưu ý

- Ngưỡng dung sai được đặt theo sai số đã biết của MediaPipe và kiểm chứng trên dữ liệu **mô phỏng**. Nên chạy thử 10–20 video thật đã được giáo viên chấm tay, rồi chỉnh *hệ số dung sai chung* hoặc dung sai từng phép đo nếu AI còn lệch có hệ thống so với giáo viên.
- Phần phân tích video thật (MediaPipe, YOLOX) không thay đổi và không chạy được trong môi trường kiểm thử này; bộ kiểm thử bắt đầu từ khung xương.
- `tests/compare_python.js` (so với bản Python v3) chưa chạy lại được vì không có tệp xuất từ Python kèm theo. Khi chạy, dự kiến sẽ khác ở các chỗ đã sửa có chủ đích: `wrist_above_shoulder_max`, `kinetic_chain`, độ tin cậy góc khi quay chính diện, và có thể thêm lần chuyền được nhận lại khi bóng sót khung chạm tay.
- Tiêu chí 5 thấp tay hầu như luôn cần giáo viên (hướng bóng, vượt lưới, số lần đến mục tiêu) vì một camera 2D không đo được.

## 10. Tệp đã thay đổi

| Tệp | Thay đổi |
|---|---|
| `js/core/evaluator.js` | Viết lại logic: 5 trạng thái, phân vùng dung sai, đánh giá từng lần chuyền, tự loại lần không hợp lệ, gộp theo điểm, xếp loại "Loại Đạt" khi 5/5 chưa quy định |
| `js/core/analysis.js` | Bách phân vị, cửa sổ đo nâng tay, phối hợp lực theo mức |
| `js/core/metrics.js` | Sửa độ tin cậy góc 2D ở góc chính diện |
| `js/core/phases.js` | Đánh dấu lần chuyền không hoàn chỉnh; nhận lại lần chuyền khi sót khung chạm bóng |
| `js/core/feedback.js` | Nhận xét cho "Cần cải thiện", bảng từng lần chuyền, minh chứng của giáo viên |
| `js/main.js`, `css/style.css` | KPI mới, bảng từng lần chuyền, ký hiệu vùng theo lần, chỉnh dung sai, tham số mới, phương án xếp loại đề xuất, đồng bộ Lịch sử |
| `js/report.js` | PDF/Word dùng chung bảng tóm tắt + bảng từng lần chuyền với giao diện |
| `js/config.js`, `js/service.js` | Phiên bản tham số, dung sai giáo viên, dấu vân tay cấu hình, tính lại Lịch sử |
| `config/tieu_chi.json` | Thêm `dung_sai`, `vung_can_nguong`, `ly_do_dung_sai` cho từng phép đo; khoảng yêu cầu giữ nguyên |
| `config/phan_tich.json` | Tham số phiên bản 2 |
| `config/xep_loai.json`, `xep_loai.goc.json` | Thêm `nguong_loai_dat`, `phuong_an_de_xuat` (không áp dụng tự động) |
| `tests/kiem_thu_danh_gia.mjs`, `tests/mo_phong_khung_xuong.mjs`, `tests/tinh_huong.mjs` | Bộ kiểm thử 8 tình huống |
