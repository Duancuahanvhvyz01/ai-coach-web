// Kiểm thử toàn bộ luồng ĐÁNH GIÁ TỰ ĐỘNG (analyzeTrack → evaluate → feedback) – phiên bản 3.
// Chạy:  node tests/kiem_thu_danh_gia.mjs        (thêm -v để in chi tiết từng phép đo)
// Dữ liệu là khung xương + bàn tay + bóng TỔNG HỢP có nhiễu (tests/mo_phong_khung_xuong.mjs), KHÔNG phải dữ liệu
// học sinh thật. Mục đích: kiểm tra logic phân hóa đúng (tốt → Đạt, trung bình → phân hóa, sai rõ → Chưa đạt,
// thiếu dữ liệu → "Chưa đủ dữ liệu quan sát", không bị coi là Chưa đạt), không còn trạng thái "Chờ GV xác nhận",
// và nhận xét được sinh tự động cho từng tiêu chí.
import fs from "node:fs";
import { simulateVideo } from "./mo_phong_khung_xuong.mjs";
import { SCENARIOS } from "./tinh_huong.mjs";
import { analyzeTrack } from "../js/core/analysis.js";
import { evaluate, classify, zoneOf, isConclusive, PASS, FAIL, WARN, NODATA, WAIT_GV } from "../js/core/evaluator.js";
import { buildFeedback, criteriaRows, measurementRows, repRows, overviewRows } from "../js/core/feedback.js";

const cfg = (n) => JSON.parse(fs.readFileSync(new URL(`../config/${n}`, import.meta.url)));
const crit = cfg("tieu_chi.json"), grading = cfg("xep_loai.json"), params = cfg("phan_tich.json");
const goc = cfg("xep_loai.goc.json");
const verbose = process.argv.includes("-v");
let fails = 0, checks = 0;
const expect = (ok, msg) => { checks++; if (!ok) { fails++; console.log(`   ✗ ${msg}`); } else if (verbose) console.log(`   ✓ ${msg}`); };

// ---------------------------------------------------------------- cấu hình
{
  const notAuto = [];
  for (const [tk, t] of Object.entries(crit.ky_thuat)) for (const c of t.tieu_chi) for (const r of c.yeu_cau) for (const p of r.thanh_phan)
    if (p.loai !== "tu_dong") notAuto.push(`${tk}/${p.ma}`);
  expect(!notAuto.length, `Mọi nội dung đều được AI đánh giá tự động (còn lại: ${notAuto.join(", ") || "không"})`);
  expect(JSON.stringify(grading.nguyen_van_tai_lieu) === JSON.stringify(goc.nguyen_van_tai_lieu), "Nguyên văn tài liệu gốc về xếp loại không bị sửa");
  expect(grading.thieu_du_lieu?.cach_tinh === "ty_le", "Quy tắc thiếu dữ liệu (tính theo tỷ lệ) được ghi trong cấu hình");
}

// ---------------------------------------------------------------- kiểm thử đơn vị
expect(zoneOf(150, 120, 150, 6, 8)[0] === "trong_khoang", "150° nằm trong 120–150°");
expect(zoneOf(154, 120, 150, 6, 8)[0] === "trong_dung_sai", "154° trong dung sai ±6°");
expect(zoneOf(160, 120, 150, 6, 8)[0] === "can_nguong", "160° thuộc vùng cận ngưỡng");
expect(zoneOf(170, 120, 150, 6, 8)[0] === "sai_ro", "170° sai rõ");
{
  const c = (p, n) => classify(p, n, grading);
  expect(c(5, 5).xep_loai === "Đạt giỏi" && c(5, 5).muc === "chinh_thuc", "5/5 → Đạt giỏi (chính thức)");
  expect(c(4, 5).xep_loai === "Đạt khá", "4/5 → Đạt khá");
  expect(c(3, 5).xep_loai === "Đạt trung bình", "3/5 → Đạt trung bình");
  expect(c(2, 5).xep_loai === "Chưa đạt" && c(0, 5).xep_loai === "Chưa đạt", "2/5, 0/5 → Chưa đạt");
  expect(c(4, 4).xep_loai === "Đạt giỏi" && c(4, 4).muc === "tam_tinh", "4/4 tiêu chí đủ bằng chứng → Đạt giỏi (tạm tính), không tính thiếu = 0");
  expect(c(3, 4).xep_loai === "Đạt trung bình", "3/4 → quy đổi 3/5 → Đạt trung bình");
  expect(c(1, 2).muc === "so_bo", "Chỉ 2 tiêu chí đủ bằng chứng → sơ bộ, độ tin cậy thấp");
  expect(c(0, 0).xep_loai === null && /Chưa đủ dữ liệu quan sát/.test(c(0, 0).ket_luan), "0 tiêu chí đủ bằng chứng → không xếp loại, không gán Chưa đạt");
}

// ---------------------------------------------------------------- tình huống
const st = (ev, i) => ev.tieu_chi[i - 1].ket_qua;
const RULES = {
  "1a": (ev) => [[ev.so_dat >= 4 && ev.so_chua_dat === 0, "Kỹ thuật tốt: ≥ 4 tiêu chí Đạt, không Chưa đạt"], [ev.xep_loai.loai === "Đạt", "Xếp loại thuộc loại Đạt"]],
  "1b": (ev) => [[ev.so_dat >= 4 && ev.so_chua_dat === 0, "Cao tay tốt: ≥ 4 tiêu chí Đạt"], [ev.xep_loai.loai === "Đạt", "Loại Đạt"]],
  "2": (ev) => [[ev.so_dat < 5 && ev.so_dat >= 1, "Trung bình: phân hóa, không 5/5"], [ev.so_can_cai_thien + ev.so_chua_dat >= 1, "Có tiêu chí cần cải thiện/chưa đạt"]],
  "3a": (ev) => [[ev.so_chua_dat >= 3, "Sai rõ: ≥ 3 tiêu chí Chưa đạt"], [ev.xep_loai.xep_loai === "Chưa đạt", "Xếp loại Chưa đạt"]],
  "3b": (ev) => [[ev.so_chua_dat >= 3, "Cao tay sai rõ: ≥ 3 tiêu chí Chưa đạt"], [ev.xep_loai.xep_loai === "Chưa đạt", "Xếp loại Chưa đạt"]],
  "4a": (ev) => [[ev.so_chua_dat === 0, "Quay nghiêng: không Chưa đạt"]],
  "4b": (ev) => [[ev.so_chua_dat === 0, "Quay chính diện: không Chưa đạt"]],
  "5": (ev) => [[ev.so_chua_dat === 0, "Video chất lượng thấp: không Chưa đạt"], [ev.so_thieu >= 3, "Phần lớn tiêu chí Chưa đủ dữ liệu quan sát"], [ev.xep_loai.muc !== "chinh_thuc", "Không xếp loại chính thức"]],
  "6": (ev) => [[ev.xep_loai.loai === "Đạt", "4/5 lần tốt → Đạt"], [ev.lan_chuyen.tong_hop.tong >= 4, "Phát hiện ≥ 4 lần chuyền"]],
  "7": (ev) => [[st(ev, 3) === NODATA, "Không thấy bóng → tiêu chí 3 Chưa đủ dữ liệu"], [ev.so_chua_dat === 0, "Không Chưa đạt"], [ev.xep_loai.xep_loai !== null && ev.xep_loai.muc !== "chinh_thuc", "Có xếp loại nhưng không chính thức"]],
  "8": (ev) => [[st(ev, 1) === NODATA && st(ev, 4) === NODATA, "Khuất chân → tiêu chí 1, 4 Chưa đủ dữ liệu"], [ev.tieu_chi[0].so_bo !== null, "Vẫn giữ kết quả sơ bộ để tham khảo"], [ev.so_chua_dat === 0, "Không Chưa đạt"]],
  "9": (ev) => [[ev.lan_chuyen.tong_hop.tong === 8, "Đủ 8 lần chuyền"], [ev.xep_loai.loai === "Đạt", "Loại Đạt"]],
  "10": (ev) => [[!ev.tieu_chi[1].yeu_cau.some((r) => r.ma === "2.1" && r.ket_qua === FAIL), "Thiếu bàn tay: yêu cầu 2.1 không bị Chưa đạt"], [ev.so_chua_dat === 0, "Không Chưa đạt"]],
};

const results = {};
for (const sc of SCENARIOS) {
  const { raw, info } = simulateVideo({ ...sc, seed: 7 });
  const a = analyzeTrack(raw, info, "1", sc.technique, params);
  const ev = evaluate(a, crit, params, grading, {});
  const fb = buildFeedback(ev, { ho_ten: "Nguyễn Văn A" });
  results[sc.id] = { ev, fb };
  console.log(`[${sc.id}] ${sc.ten}\n     ${ev.tieu_chi.map((c) => `${c.stt}:${c.ket_qua}`).join(" | ")}\n     => ${ev.xep_loai.ket_luan} | điểm ${ev.diem_tong_hop ?? "—"} | tin cậy ${ev.muc_tin_cay_ai ?? "—"}`);
  for (const [ok, msg] of (RULES[sc.id] || (() => []))(ev)) expect(ok, `[${sc.id}] ${msg}`);
  // chung
  expect(!JSON.stringify(ev).includes(WAIT_GV), `[${sc.id}] Không còn trạng thái "${WAIT_GV}"`);
  for (const c of ev.tieu_chi) for (const r of c.yeu_cau)
    if (r.thanh_phan.every((p) => p.ket_qua === NODATA)) expect(r.ket_qua === NODATA, `[${sc.id}] Yêu cầu ${r.ma} không có bằng chứng → không được gán kết quả`);
  expect(fb.nhan_xet_tieu_chi.length === 5 && fb.nhan_xet_tieu_chi.every((p) => p.doan_van.length > 20), `[${sc.id}] Có nhận xét cho đủ 5 tiêu chí`);
  fb.nhan_xet_tieu_chi.forEach((p, i) => { if (isConclusive(ev.tieu_chi[i].ket_qua)) expect(/Số đo:/.test(p.doan_van), `[${sc.id}] Nhận xét tiêu chí ${i + 1} có số liệu đo thực tế`); });
  expect(fb.ket_luan_chung.length > 80 && fb.ket_luan_chung.includes("Nguyễn Văn A"), `[${sc.id}] Có kết luận chung đầy đủ`);
  if (ev.so_chua_dat + ev.so_can_cai_thien > 0) expect(fb.han_che.length > 0 && fb.huong_cai_thien.length > 0, `[${sc.id}] Có hạn chế và hướng cải thiện`);
  if (ev.so_tieu_chi_ket_luan) expect(ev.diem_tong_hop !== null && ev.do_tin_cay_ai !== null, `[${sc.id}] Có điểm tổng hợp và độ tin cậy AI`);
  expect(criteriaRows(ev).length === 5 && overviewRows({ hoc_sinh: { ho_ten: "A" } }, a, ev).length === 9 && Array.isArray(measurementRows(ev)) && Array.isArray(repRows(ev)), `[${sc.id}] Bảng báo cáo tạo được`);
  if (verbose) for (const c of ev.tieu_chi) for (const r of c.yeu_cau) for (const p of r.thanh_phan) console.log(`        ${r.ma} ${p.ma}: ${p.ket_qua} | ${p.minh_chung}`);
}

// ---------------------------------------------------------------- toàn cục
const R = (id) => results[id].ev;
expect(results["1a"].fb.ket_luan_chung !== results["2"].fb.ket_luan_chung, "Nhận xét khác nhau giữa video tốt và trung bình (không dùng mẫu chung)");
expect(R("3a").diem_tong_hop < R("2").diem_tong_hop && R("2").diem_tong_hop < R("1a").diem_tong_hop, "Điểm tổng hợp phân hóa: sai rõ < trung bình < tốt");
expect(Object.values(results).some((r) => r.ev.xep_loai.xep_loai === "Chưa đạt") && Object.values(results).some((r) => r.ev.xep_loai.loai === "Đạt"), "Không phải video nào cũng cùng một kết quả");

console.log(`\n${checks - fails}/${checks} kiểm tra đạt${fails ? ` – ${fails} LỖI` : ""}.`);
process.exit(fails ? 1 : 0);
