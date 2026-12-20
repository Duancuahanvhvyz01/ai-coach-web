// Sinh nhận xét tiếng Việt từ kết quả đánh giá và các bảng dùng chung cho giao diện / báo cáo PDF / Word.
//
// PHIÊN BẢN 3: nhận xét sư phạm TỰ ĐỘNG theo từng tiêu chí, ghép từ chính số đo của video:
//   kết quả → số liệu thực tế → điểm mạnh → lỗi sai → nguyên nhân → cách khắc phục (bài tập) → hạn chế quan sát.
// Trang kết quả, Lịch sử, PDF và Word đều đọc từ các hàm ở đây nên nội dung luôn giống nhau.
import { PASS, FAIL, WARN, NODATA, isConclusive, fmt, rangeText } from "./evaluator.js";
import { confLevel } from "./metrics.js";
import { NODATA_HINT } from "./texts.js";
import { nameOf, strengthOf, errorOf, causeOf } from "./coaching.js";

const first = (s) => String(s || "").split(";")[0];
const lowerFirst = (s) => (s ? s[0].toLowerCase() + s.slice(1) : s);
const stripDot = (s) => String(s || "").replace(/[.\s]+$/, "");
const uniq = (a) => [...new Set(a.filter(Boolean))];
const techOf = (ev) => ev.ma_ky_thuat || (/cao tay/i.test(ev.ky_thuat) ? "cao_tay" : "thap_tay");

/** Một dòng số liệu ngắn của phép đo: "Góc gối tư thế chuẩn bị: 141° (yêu cầu 120–150°), 5/5 lần đạt". */
export function compLine(c) {
  const name = nameOf(c.ma);
  if (c.loai !== "tu_dong") return `${name}: ${c.ket_qua}${c.nguon_ket_qua ? " (" + c.nguon_ket_qua + ")" : ""}`;
  if (c.ket_qua === NODATA) return `${name}: chưa đủ dữ liệu quan sát`;
  if (c.phep_do === "hits_target") return `${name}: ${c.so_lan_dat}/${c.so_lan_hop_le} lần (yêu cầu ≥ 80%)`;
  if (c.phep_do === "kinetic_chain") return `${name}: mức ${(c.gia_tri ?? 0).toFixed(2)}/1, ${c.so_lan_dat}/${c.so_lan_hop_le} lần đạt`;
  const u = String(c.don_vi || "").replace(/\s*\(.*\)\s*/g, "").trim();
  const req = c.khoang ? rangeText(c.khoang[0], c.khoang[1], u) : c.khoang_text;
  return `${name}: ${fmt(c.gia_tri, u)} (yêu cầu ${req}), ${c.so_lan_dat}/${c.so_lan_hop_le} lần đạt`;
}

function errorItem(tech, crit, c) {
  const dir = c.huong_sai || (c.phep_do === "kinetic_chain" || c.phep_do === "hits_target" ? "thấp" : null);
  const hit = errorOf(tech, c.ma, dir);
  const cause = causeOf(tech, c.ma, dir);
  return {
    tieu_chi: crit.stt, ma: c.ma, muc: c.ket_qua, ten: nameOf(c.ma), giai_doan: c.giai_doan, don_vi_ngan: String(c.don_vi || "").replace(/\s*\(.*\)\s*/g, "").trim(),
    loi: hit ? hit[0] : `${nameOf(c.ma)} chưa đạt yêu cầu ${c.khoang_text || ""}.`.replace(/\s+\./, "."),
    so_lieu: compLine(c), nguyen_nhan: cause ? cause[0].toUpperCase() + cause.slice(1) + "." : "Cần xem lại video để xác định nguyên nhân cụ thể.",
    cach_sua: hit ? hit[1] : "Luyện tập lại động tác theo hướng dẫn của giáo viên, quay video kiểm tra sau mỗi buổi tập.",
    gian_tiep: Boolean(c.gian_tiep), lan_te_nhat: c.lan_te_nhat || null, do_tin_cay: c.do_tin_cay,
  };
}

/** Nhận xét một tiêu chí (đối tượng có cấu trúc + đoạn văn). tech = "thap_tay" | "cao_tay". */
export function criterionFeedback(crit, tech) {
  const comps = crit.yeu_cau.flatMap((r) => r.thanh_phan.map((c) => ({ ...c, yeu_cau: r.ma })));
  const auto = comps.filter((c) => c.loai === "tu_dong");
  const ok = comps.filter((c) => c.ket_qua === PASS);
  const bad = comps.filter((c) => c.ket_qua === FAIL || c.ket_qua === WARN).sort((a, b) => (a.ket_qua === FAIL ? 0 : 1) - (b.ket_qua === FAIL ? 0 : 1));
  const miss = comps.filter((c) => c.ket_qua === NODATA);
  const strengths = uniq(ok.map((c) => strengthOf(tech, c.ma) || `${nameOf(c.ma)} đạt yêu cầu.`));
  const errors = bad.map((c) => errorItem(tech, crit, c));
  const numbers = auto.filter((c) => c.ket_qua !== NODATA && c.gia_tri !== null && c.gia_tri !== undefined).map(compLine);
  const limits = uniq([
    ...miss.map((c) => `${nameOf(c.ma)}: ${stripDot(first(c.minh_chung))}` + (NODATA_HINT[c.ma] ? ` (gợi ý quay: ${NODATA_HINT[c.ma]})` : "")),
    ...comps.filter((c) => c.gian_tiep && isConclusive(c.ket_qua) && c.han_che).map((c) => `${nameOf(c.ma)} là ước lượng gián tiếp – ${lowerFirst(stripDot(c.han_che))}`),
  ]);
  const nReq = crit.yeu_cau.length, nReqOk = crit.yeu_cau.filter((r) => isConclusive(r.ket_qua)).length;
  const head = { [PASS]: "ĐẠT", [WARN]: "CẦN CẢI THIỆN", [FAIL]: "CHƯA ĐẠT", [NODATA]: "CHƯA ĐỦ DỮ LIỆU QUAN SÁT" }[crit.ket_qua] || crit.ket_qua;
  const parts = [];
  if (isConclusive(crit.ket_qua)) {
    parts.push(`${head} – ${crit.so_yeu_cau_dat}/${nReq} yêu cầu đạt${crit.so_yeu_cau_can_cai_thien ? `, ${crit.so_yeu_cau_can_cai_thien} cần cải thiện` : ""}${crit.so_yeu_cau_chua_dat ? `, ${crit.so_yeu_cau_chua_dat} chưa đạt` : ""}${nReqOk < nReq ? ` (đánh giá trên ${nReqOk}/${nReq} yêu cầu có số đo)` : ""}.`);
  } else {
    parts.push(`${head} – AI chỉ đo được ${nReqOk}/${nReq} yêu cầu, chưa đủ để kết luận tiêu chí (không tính là chưa đạt).`);
    if (crit.so_bo) parts.push(`Kết quả sơ bộ từ phần đo được: ${crit.so_bo.ket_qua.toLowerCase()}.`);
  }
  if (numbers.length) parts.push(`Số đo: ${numbers.slice(0, 4).join("; ")}.`);
  if (strengths.length) parts.push(`Điểm mạnh: ${strengths.slice(0, 3).map((s) => lowerFirst(stripDot(s))).join("; ")}.`);
  if (errors.length) {
    const e = errors[0];
    parts.push(`${e.muc === FAIL ? "Lỗi cần sửa" : "Cần cải thiện"}: ${lowerFirst(stripDot(e.loi))}. Nguyên nhân thường gặp: ${lowerFirst(stripDot(e.nguyen_nhan))}. Cách khắc phục: ${lowerFirst(stripDot(e.cach_sua))}.`);
    if (errors.length > 1) parts.push(`Ngoài ra: ${errors.slice(1, 3).map((x) => lowerFirst(stripDot(x.loi))).join("; ")}.`);
  } else if (isConclusive(crit.ket_qua)) parts.push("Không phát hiện lỗi trong các nội dung đo được – cần duy trì.");
  if (crit.do_tin_cay !== null && crit.do_tin_cay !== undefined) parts.push(`Độ tin cậy: ${crit.muc_tin_cay.toLowerCase()}${crit.co_gian_tiep ? " (có nội dung ước lượng gián tiếp)" : ""}.`);
  return { stt: crit.stt, ten: crit.ten, ten_ngan: crit.ten_ngan, ket_qua: crit.ket_qua, muc_tin_cay: crit.muc_tin_cay,
    so_lieu: numbers, diem_manh: strengths, loi: errors, han_che: limits, doan_van: parts.join(" ") };
}

/**
 * Nhận xét toàn bài. extra: { ho_ten } (tên học sinh, nếu có).
 * Trả về: nhận xét từng tiêu chí, Ưu điểm / Hạn chế / Hướng cải thiện, kết luận chung, cùng các danh sách cũ (tương thích).
 */
export function buildFeedback(ev, extra = {}) {
  const tech = techOf(ev);
  const per = ev.tieu_chi.map((c) => criterionFeedback(c, tech));
  const allErr = per.flatMap((p) => p.loi);
  const fails = allErr.filter((e) => e.muc === FAIL), warns = allErr.filter((e) => e.muc === WARN);
  const strengths = uniq(per.flatMap((p) => p.diem_manh));
  const limits = [...fails, ...warns].map((e) => `Tiêu chí ${e.tieu_chi}: ${e.muc === WARN ? "cần cải thiện – " : ""}${stripDot(e.loi)} (${e.so_lieu}).`);
  const improve = uniq([...fails, ...warns].map((e) => `${e.ten}: ${e.cach_sua}`)).slice(0, 6);
  const missing = per.flatMap((p) => p.han_che.filter((h) => !/ước lượng gián tiếp/.test(h)).map((h) => `Tiêu chí ${p.stt} – ${h}`));
  const indirect = uniq(per.flatMap((p) => p.han_che.filter((h) => /ước lượng gián tiếp/.test(h))));

  const lc = ev.lan_chuyen?.tong_hop || { tong: 0, dat: 0 };
  const xl = ev.xep_loai;
  const s = [];
  const who = extra.ho_ten ? `Học sinh ${extra.ho_ten}` : "Học sinh";
  if (!lc.tong) s.push(`${who} – kỹ thuật ${ev.ky_thuat.toLowerCase()}: AI không xác định được lần chuyền nào trong video, nên các nội dung theo giai đoạn chưa đủ dữ liệu quan sát.`);
  else s.push(`${who} thực hiện kỹ thuật ${ev.ky_thuat.toLowerCase()}: AI phát hiện ${lc.tong} lần chuyền, dùng ${ev.so_lan_dung_danh_gia} lần hợp lệ để đánh giá (${lc.dat} lần đạt${lc.can_cai_thien ? `, ${lc.can_cai_thien} lần cần cải thiện` : ""}${lc.chua_dat ? `, ${lc.chua_dat} lần chưa đạt` : ""}${lc.khong_du_du_lieu ? `, ${lc.khong_du_du_lieu} lần không đủ dữ liệu` : ""}).`);
  if (ev.so_tieu_chi_ket_luan) {
    s.push(`Kết quả: đạt ${ev.so_dat}/5 tiêu chí` + (ev.so_can_cai_thien ? `, ${ev.so_can_cai_thien} tiêu chí cần cải thiện` : "") + (ev.so_chua_dat ? `, ${ev.so_chua_dat} tiêu chí chưa đạt` : "")
      + (ev.so_thieu ? `, ${ev.so_thieu} tiêu chí chưa đủ dữ liệu quan sát (không tính là chưa đạt)` : "")
      + (ev.diem_tong_hop !== null ? `; điểm tổng hợp ${ev.diem_tong_hop.toFixed(1)}/10` : "") + `; xếp loại: ${xl.xep_loai || xl.ket_luan}${xl.muc === "tam_tinh" ? " (tạm tính)" : xl.muc === "so_bo" ? " (sơ bộ, độ tin cậy thấp)" : ""}.`);
  } else s.push("Video chưa cung cấp đủ dữ liệu quan sát để kết luận tiêu chí nào – đây không phải kết luận Chưa đạt. Các số đo đã có vẫn được hiển thị bên dưới.");
  if (strengths.length) s.push(`Điểm mạnh nổi bật: ${strengths.slice(0, 3).map((x) => lowerFirst(stripDot(x))).join("; ")}.`);
  const top = fails[0] || warns[0];
  if (top) s.push(`${fails.length ? "Lỗi cần ưu tiên khắc phục" : "Nội dung cần cải thiện trước"}: ${lowerFirst(stripDot(top.loi))} – nguyên nhân thường gặp: ${lowerFirst(stripDot(top.nguyen_nhan))}. Hướng tập luyện: ${lowerFirst(stripDot(top.cach_sua))}.`);
  else if (ev.so_tieu_chi_ket_luan) s.push("Không phát hiện lỗi kỹ thuật trong các nội dung đo được; tiếp tục duy trì và tăng độ khó bài tập (tăng khoảng cách, chuyền qua lưới).");
  if (ev.do_tin_cay_ai !== null && ev.do_tin_cay_ai !== undefined) {
    const why = [];
    if (ev.so_thieu) why.push(`${ev.so_thieu} tiêu chí thiếu dữ liệu`);
    if (indirect.length) why.push("một số nội dung (hình bàn tay, hướng mắt, hướng bóng, độ xoáy…) là ước lượng gián tiếp");
    s.push(`Độ tin cậy của đánh giá: ${ev.muc_tin_cay_ai.toLowerCase()}${why.length ? " – " + why.join("; ") : ""}.`);
  }
  const conclusion = s.join(" ");
  return {
    tom_tat: conclusion, ket_luan_chung: conclusion, nhan_xet_tieu_chi: per,
    uu_diem: strengths, han_che: limits, huong_cai_thien: improve,
    loi_can_khac_phuc: fails.map((e) => e.loi), can_cai_thien: warns.map((e) => e.loi), bai_tap: improve,
    chua_du_du_lieu: missing, uoc_luong_gian_tiep: indirect, cho_giao_vien: [], loi_chi_tiet: [...fails, ...warns],
  };
}

/** Bảng kết quả từng lần chuyền (giao diện + báo cáo). */
export function repRows(ev) {
  return (ev.lan_chuyen?.danh_sach || []).map((r) => ({
    lan: String(r.lan), t: r.t_tiep_xuc !== undefined ? r.t_tiep_xuc.toFixed(2) : "", nguon: r.nguon_tiep_xuc || "",
    ket_qua: r.ket_qua, chi_tiet: r.so_phep_do ? `${r.dat} đạt, ${r.can_nguong} cận ngưỡng, ${r.sai} sai rõ / ${r.so_phep_do} phép đo (điểm ${r.diem.toFixed(2)})` : "",
    ly_do: r.ly_do || "",
  }));
}

/** Bảng 5 tiêu chí: kết quả, số liệu đo, nhận xét – dùng chung cho giao diện, PDF, Word. */
export function criteriaRows(ev) {
  const tech = techOf(ev);
  return ev.tieu_chi.map((c) => {
    const f = criterionFeedback(c, tech);
    return { stt: c.stt, ten: c.ten, ket_qua: c.ket_qua, tam_thoi: c.tam_thoi, muc_tin_cay: c.muc_tin_cay,
      minh_chung: f.so_lieu.length ? f.so_lieu.join("\n") : "Không có số đo đủ tin cậy", nhan_xet: f.doan_van };
  });
}

/** Bảng tổng quan (phần A) – cùng nội dung trên trang kết quả và báo cáo. */
export function overviewRows(meta, analysis, ev) {
  const hs = meta.hoc_sinh || {};
  const lc = ev.lan_chuyen?.tong_hop || { tong: 0, dat: 0 };
  return [
    ["Tên học sinh", hs.ho_ten || "(chưa nhập)"],
    ["Kỹ thuật", ev.ky_thuat],
    ["Tổng số lần chuyền", `${lc.tong} lần phát hiện, ${ev.so_lan_dung_danh_gia} lần hợp lệ dùng để đánh giá`],
    ["Số lần thực hiện đạt", `${lc.dat}/${ev.so_lan_dung_danh_gia || 0}`],
    ["Tiêu chí", `Đạt ${ev.so_dat}/5 · Cần cải thiện ${ev.so_can_cai_thien} · Chưa đạt ${ev.so_chua_dat} · Chưa đủ dữ liệu ${ev.so_thieu}`
      + (ev.ty_le_hoan_thanh !== null ? ` · Tỷ lệ đạt ${ev.ty_le_hoan_thanh.toFixed(0)}% (trên ${ev.so_tieu_chi_ket_luan} tiêu chí đủ bằng chứng)` : "")],
    ["Điểm tổng hợp", ev.diem_tong_hop === null ? "—" : `${ev.diem_tong_hop.toFixed(1)}/10`],
    ["Xếp loại cuối cùng", ev.xep_loai.ket_luan],
    ["Độ tin cậy của AI", ev.do_tin_cay_ai === null ? "Không có" : `${ev.muc_tin_cay_ai} (${Math.round(ev.do_tin_cay_ai * 100)}%)`],
    ["Góc quay / nhận diện", `${analysis.main_view}; bàn tay: ${analysis.hand_source || "—"}${analysis.hand_ratio ? ` (${Math.round(analysis.hand_ratio * 100)}% khung)` : ""}; thời điểm chạm bóng: ${analysis.contacts_source}`],
  ];
}

export function measurementRows(ev) {
  const rows = [];
  for (const c of ev.tieu_chi) {
    for (const r of c.yeu_cau) {
      for (const comp of r.thanh_phan) {
        if (comp.loai !== "tu_dong") continue;
        const v = comp.gia_tri, unit = comp.don_vi || "";
        const vt = v === null || v === undefined ? "—" : unit === "°" ? `${v.toFixed(0)}°` : unit === "cm" ? `${v.toFixed(1)} cm` : v.toFixed(2);
        rows.push({ ma: `${c.stt}.${r.ma.split(".").pop()}`, mo_ta: comp.mo_ta + (comp.gian_tiep ? " [ước lượng gián tiếp]" : ""), ten: nameOf(comp.ma), gia_tri: vt,
          yeu_cau: (comp.khoang_text || "") + (comp.dung_sai ? ` (±${unit === "°" ? comp.dung_sai.toFixed(0) + "°" : comp.dung_sai})` : ""),
          so_lan: comp.so_lan_hop_le !== undefined ? `${comp.so_lan_dat ?? 0}/${comp.so_lan_hop_le}` : "",
          nguon_nguong: comp.nguon_nguong === "tai_lieu" ? "Tài liệu" : "Hệ thống đề xuất",
          tin_cay: comp.muc_tin_cay || confLevel(comp.do_tin_cay), ket_qua: comp.ket_qua, gian_tiep: Boolean(comp.gian_tiep) });
      }
    }
  }
  return rows;
}
