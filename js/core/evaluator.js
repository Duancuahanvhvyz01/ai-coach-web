// Đối chiếu số đo với tiêu chí trong tài liệu và tổng hợp xếp loại.
//
// PHIÊN BẢN 3 – tự động hoàn toàn: mọi nội dung của tài liệu đều có phép đo AI (trực tiếp hoặc gián
// tiếp, xem core/handball.js); không còn trạng thái "Chờ GV xác nhận" chặn kết quả. Nội dung AI không đo
// được ghi "Chưa đủ dữ liệu quan sát" ở đúng phép đo đó, không làm cả tiêu chí / cả bài bị khóa, không bị
// tính là Chưa đạt. Xếp loại tính trên các tiêu chí đủ bằng chứng và kèm mức độ tin cậy.
//
// PHIÊN BẢN 2 – thay cho quy tắc "nghiêm ngặt" cũ (một yêu cầu thành phần chưa đạt → cả tiêu chí
// chưa đạt; một phần chờ giáo viên → cả tiêu chí thiếu dữ liệu), vốn khiến gần như mọi video bị
// chấm "Chưa đạt" hoặc "Chưa thể kết luận".
//
// Năm trạng thái tách biệt, KHÔNG trạng thái nào bị quy đổi ngầm sang trạng thái khác:
//   Đạt              – đủ dữ liệu tin cậy và phần lớn số lần thực hiện đạt (trong dung sai đo).
//   Cần cải thiện    – đủ dữ liệu tin cậy nhưng kỹ thuật chưa ổn định / sai lệch nhỏ.
//   Chưa đạt         – đủ bằng chứng tin cậy, sai rõ ràng (ngoài dung sai + vùng cận ngưỡng) và lặp lại.
//   Chưa đủ dữ liệu quan sát – không đo được / độ tin cậy thấp / không xác định được lần chuyền.
//   (Chờ GV xác nhận – chỉ còn để đọc kết quả lưu từ bản cũ; phiên bản 3 không sinh trạng thái này.)
//
// Ba tầng tổng hợp:
//   1. Phép đo (thành phần) – xét TỪNG lần chuyền hợp lệ, phân vùng: trong khoảng / trong dung sai /
//      cận ngưỡng / sai rõ. Kết luận theo tỷ lệ số lần đạt và trung vị, không theo một khung hình.
//   2. Yêu cầu – điểm trung bình các thành phần đã kết luận (Đạt = 1, Cần cải thiện = 0,5, Chưa đạt = 0).
//   3. Tiêu chí – điểm trung bình các yêu cầu đã kết luận, chỉ khi đủ tỷ lệ yêu cầu có kết luận.
import { confLevel } from "./metrics.js";
import { median, round } from "./stats.js";

export const PASS = "Đạt", FAIL = "Chưa đạt", WARN = "Cần cải thiện", NODATA = "Chưa đủ dữ liệu quan sát", WAIT_GV = "Chờ GV xác nhận";
export const STATUSES = [PASS, WARN, FAIL, NODATA];
export const EVAL_VERSION = 3;
const SCORE = { [PASS]: 1, [WARN]: 0.5, [FAIL]: 0 };
export const isConclusive = (s) => s === PASS || s === WARN || s === FAIL;
const clone = (o) => JSON.parse(JSON.stringify(o));

// Vùng của một giá trị so với khoảng yêu cầu
export const Z_IN = "trong_khoang", Z_TOL = "trong_dung_sai", Z_NEAR = "can_nguong", Z_OUT = "sai_ro";
const ZONE_OK = new Set([Z_IN, Z_TOL]);
export const ZONE_TEXT = { [Z_IN]: "đạt", [Z_TOL]: "đạt (trong dung sai đo)", [Z_NEAR]: "cận ngưỡng", [Z_OUT]: "sai rõ" };

/** Dung sai mặc định theo đơn vị khi tiêu chí không ghi riêng (tham số phan_tich.json). */
function defaults(params, unit) {
  const d = params.dung_sai_mac_dinh || {};
  const v = params.vung_can_nguong_mac_dinh || {};
  return [d[unit] ?? d["*"] ?? 0, v[unit] ?? v["*"] ?? 0];
}

/** Dung sai thực dùng: theo tiêu chí × hệ số chung của giáo viên × hệ số theo độ tin cậy phép đo. */
export function tolerances(comp, params, conf = 1) {
  const unit = comp.don_vi || "";
  const [d0, b0] = defaults(params, unit);
  const k = params.he_so_dung_sai ?? 1;
  const byConf = params.he_so_dung_sai_theo_tin_cay || { cao: 1, trung_binh: 1.25, thap: 1.5 };
  const f = conf >= 0.75 ? byConf.cao ?? 1 : conf >= 0.6 ? byConf.trung_binh ?? 1.25 : byConf.thap ?? 1.5;
  return { tol: (comp.dung_sai ?? d0) * k * f, band: (comp.vung_can_nguong ?? b0) * k, tolBase: (comp.dung_sai ?? d0) * k };
}

/** Phân vùng giá trị v so với [lo, hi]. Trả [vùng, hướng sai ("thấp"/"cao"/null), độ lệch]. */
export function zoneOf(v, lo, hi, tol, band) {
  let d = 0, dir = null;
  if (lo !== null && v < lo) { d = lo - v; dir = "thấp"; }
  else if (hi !== null && v > hi) { d = v - hi; dir = "cao"; }
  if (d === 0) return [Z_IN, null, 0];
  if (d <= tol + 1e-9) return [Z_TOL, dir, d];
  if (d <= tol + band + 1e-9) return [Z_NEAR, dir, d];
  return [Z_OUT, dir, d];
}
const ZONE_RANK = { [Z_IN]: 0, [Z_TOL]: 1, [Z_NEAR]: 2, [Z_OUT]: 3 };

const gnum = (v) => String(+v.toPrecision(6));
export function fmt(v, unit) {
  if (v === null || v === undefined) return "—";
  if (unit === "°") return `${v.toFixed(0)}°`;
  if (unit === "cm") return `${v.toFixed(1)} cm`;
  return `${v.toFixed(2)} ${unit || ""}`.trim();
}
export function rangeText(lo, hi, unit) {
  const u = unit === "°" ? unit : unit ? " " + unit : "";
  if (lo !== null && hi !== null) return `${gnum(lo)}–${gnum(hi)}${u}`;
  if (lo !== null) return `≥ ${gnum(lo)}${u}`;
  return `≤ ${gnum(hi)}${u}`;
}
export const tolText = (t, unit) => (t > 0 ? ` (dung sai đo ±${unit === "°" ? t.toFixed(0) + "°" : gnum(+t.toFixed(3)) + (unit === "cm" ? " cm" : "")})` : "");

// ------------------------------------------------------------------ tầng 1: phép đo từng lần
function teacherComponent(comp, analysis, teacher) {
  const code = comp.ma;
  if (comp.loai === "gv") {
    const val = teacher[code];
    const given = val === PASS || val === FAIL || val === WARN;
    return { ma: code, loai: "gv", mo_ta: comp.mo_ta, ket_qua: given ? val : NODATA,
      nguon_ket_qua: given ? "Giáo viên" : "", minh_chung: given ? "Giáo viên quan sát trực tiếp hoặc xem lại video" : "AI chưa có phép đo cho nội dung này (giáo viên có thể bổ sung – không bắt buộc)" };
  }
  const n = teacher[code];
  const extra = { tong_so_lan: comp.tong_so_lan, toi_thieu: comp.toi_thieu };
  if (typeof n === "number" && n >= 0) {
    const ok = n >= comp.toi_thieu;
    return { ...extra, ma: code, loai: "gv_so_lieu", mo_ta: comp.mo_ta, ket_qua: ok ? PASS : FAIL,
      nguon_ket_qua: "Giáo viên nhập", gia_tri: n,
      minh_chung: `${Math.trunc(n)}/${comp.tong_so_lan} lần bóng đến đúng khu vực (yêu cầu ≥ ${comp.toi_thieu}/${comp.tong_so_lan})` };
  }
  return { ...extra, ma: code, loai: "gv_so_lieu", mo_ta: comp.mo_ta, ket_qua: NODATA, nguon_ket_qua: "",
    minh_chung: `Hệ thống phát hiện ${analysis.reps.length} lần chuyền; chưa có số liệu (giáo viên có thể nhập – không bắt buộc)` };
}

/** Kết quả từng lần chuyền của một phép đo tự động (chưa tổng hợp). */
export function repItems(comp, analysis, params) {
  const key = comp.phep_do;
  const [lo, hi] = comp.khoang;
  const minConf = params.do_tin_cay_toi_thieu_phep_do ?? 0.5;
  return analysis.reps.map((rep) => {
    const m = rep.so_do[key] || {};
    const v = m.value ?? null, c = m.conf ?? 0;
    const item = { lan: rep.lan, gia_tri: v, do_tin_cay: c, ghi_chu: m.note || "", nguon_tiep_xuc: rep.nguon_tiep_xuc,
      hop_le: v !== null && c >= minConf, vung: null, huong: null };
    if (v === null) return item;
    const { tol, band } = tolerances(comp, params, c);
    if (key === "elbow_angle_both") {
      // Cả hai tay phải nằm trong khoảng: xét riêng từng tay, lấy tay kém hơn
      const vals = [m.left, m.right].filter((x) => x !== null && x !== undefined);
      const zs = (vals.length ? vals : [v]).map((x) => zoneOf(x, lo, hi, tol, band));
      const worst = zs.reduce((a, b) => (ZONE_RANK[b[0]] > ZONE_RANK[a[0]] ? b : a));
      [item.vung, item.huong] = worst;
      item.gia_tri_hien_thi = m.note;
    } else {
      [item.vung, item.huong] = zoneOf(v, lo, hi, tol, band);
    }
    item.dat = ZONE_OK.has(item.vung);
    return item;
  });
}

/** Lần chuyền sai nhiều nhất của một phép đo (dùng cho ảnh minh chứng lỗi). */
function worstRep(valid, comp) {
  const bad = valid.filter((r) => !r.dat);
  if (!bad.length) return null;
  const [lo, hi] = comp.khoang;
  const off = (r) => (lo !== null && r.gia_tri < lo ? lo - r.gia_tri : hi !== null && r.gia_tri > hi ? r.gia_tri - hi : 0);
  const w = bad.reduce((a, b) => (ZONE_RANK[b.vung] > ZONE_RANK[a.vung] || (b.vung === a.vung && off(b) > off(a)) ? b : a));
  return { lan: w.lan, gia_tri: w.gia_tri, vung: w.vung, huong: w.huong };
}

/** Tổng hợp một phép đo tự động trên các lần chuyền hợp lệ (đã loại lần bị loại). */
export function aggregateComponent(comp, perRep, params, excluded = new Map()) {
  const key = comp.phep_do;
  const [lo, hi] = comp.khoang;
  const unit = comp.don_vi || "";
  const minConf = params.do_tin_cay_toi_thieu_phep_do ?? 0.5;
  const repRatio = comp.ty_le_dat_toi_thieu ?? params.ty_le_lan_chuyen_dat_toi_thieu ?? 0.6;
  const failRatio = params.ty_le_lan_sai_de_ket_luan_chua_dat ?? 0.5;
  const failConf = params.do_tin_cay_toi_thieu_ket_luan_chua_dat ?? 0.6;
  const minFailReps = params.so_lan_sai_toi_thieu_ket_luan_chua_dat ?? 2;
  const singleConf = params.do_tin_cay_ket_luan_tu_mot_lan ?? 0.75;
  const items = perRep.map((r) => ({ ...r, bi_loai: excluded.has(r.lan) ? excluded.get(r.lan) : null }));
  const valid = items.filter((r) => r.hop_le && !r.bi_loai);
  const { tolBase, band } = tolerances(comp, params, 1);
  const base = { ma: comp.ma, loai: "tu_dong", mo_ta: comp.mo_ta, phep_do: key, don_vi: unit, khoang: [lo, hi],
    khoang_text: rangeText(lo, hi, unit), dung_sai: round(tolBase, 3), vung_can_nguong: round(band, 3),
    nguon_nguong: comp.nguon_nguong, ly_do_dung_sai: comp.ly_do_dung_sai || "",
    gian_tiep: Boolean(comp.gian_tiep), han_che: comp.han_che || "", ty_le_dat_yeu_cau: repRatio, giai_doan: comp.giai_doan || "",
    theo_lan: items, so_lan_hop_le: valid.length, so_lan: items.length };
  const usable = items.filter((r) => !r.bi_loai);
  if (!usable.length) {
    return { ...base, ket_qua: NODATA, gia_tri: null, do_tin_cay: 0.0, muc_tin_cay: confLevel(0),
      minh_chung: items.length ? "Mọi lần chuyền đều bị loại (không hoàn chỉnh hoặc thiếu dữ liệu)" : "Không xác định được lần chuyền nào trong video",
      ly_do: "khong_co_lan_chuyen", loi_nhan_dien: true };
  }
  if (!valid.length) {
    const best = usable.reduce((a, b) => (b.do_tin_cay > a.do_tin_cay ? b : a));
    const why = best.gia_tri !== null
      ? `Độ tin cậy phép đo thấp (${best.do_tin_cay.toFixed(2)} < ${minConf}); giá trị tham khảo ${fmt(best.gia_tri, unit)} – không dùng để kết luận`
      : best.ghi_chu || "Không đo được";
    return { ...base, ket_qua: NODATA, gia_tri: best.gia_tri, do_tin_cay: best.do_tin_cay,
      muc_tin_cay: confLevel(best.do_tin_cay), minh_chung: why, ly_do: "do_tin_cay_thap", loi_nhan_dien: true };
  }
  const n = valid.length;
  const nOk = valid.filter((r) => r.dat).length;
  const nNear = valid.filter((r) => r.vung === Z_NEAR).length;
  const nOut = valid.filter((r) => r.vung === Z_OUT).length;
  const med = median(valid.map((r) => r.gia_tri));
  const conf = median(valid.map((r) => r.do_tin_cay));
  const { tol: tolMed, band: bandMed } = tolerances(comp, params, conf);
  const medZone = key === "elbow_angle_both"
    ? valid.map((r) => r.vung).sort((a, b) => ZONE_RANK[a] - ZONE_RANK[b])[Math.floor((n - 1) / 2)]
    : zoneOf(med, lo, hi, tolMed, bandMed)[0];
  const dirs = valid.filter((r) => !r.dat && r.huong).map((r) => r.huong);
  let direction = null;
  if (dirs.length) {
    const cnt = {};
    for (const d of dirs) cnt[d] = (cnt[d] || 0) + 1;
    direction = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
  }
  let status, ghichu = "";
  if (nOk / n >= repRatio - 1e-9) status = PASS;
  else {
    const enoughReps = nOut >= Math.min(minFailReps, n) && (n >= minFailReps || conf >= singleConf);
    const clear = nOut / n >= failRatio - 1e-9 && medZone === Z_OUT;
    if (clear && enoughReps && conf >= failConf) status = FAIL;
    else {
      status = WARN;
      if (clear && !enoughReps) ghichu = `chỉ có ${n} lần đo hợp lệ – chưa đủ để kết luận Chưa đạt`;
      else if (clear && conf < failConf) ghichu = `độ tin cậy ${conf.toFixed(2)} < ${failConf} – sai lệch có thể do hạn chế nhận diện, giáo viên nên xem lại`;
    }
  }
  const counts = `${nOk}/${n} lần đạt` + (nNear ? `, ${nNear} lần cận ngưỡng` : "") + (nOut ? `, ${nOut} lần sai rõ` : "");
  const excl = items.filter((r) => r.bi_loai).length;
  let ev;
  if (key === "hits_target") {
    ev = `${nOk}/${n} lần bóng đến đúng khu vực (${Math.round((nOk / n) * 100)}%; yêu cầu ≥ ${Math.round(repRatio * 100)}%, tức ≥ 4/5 lần)`;
  } else if (key === "kinetic_chain") {
    const txt = [...new Set(valid.map((r) => r.ghi_chu).filter(Boolean))].sort().join("; ");
    ev = `Mức phối hợp trung vị ${med.toFixed(2)} (1 = đủ các yếu tố phối hợp); ${counts}. ${txt}`;
  } else {
    ev = `Trung vị ${fmt(med, unit)} (yêu cầu ${rangeText(lo, hi, unit)}${tolText(tolBase, unit)}); ${counts}`;
  }
  if (n < usable.length) ev += `; ${usable.length - n} lần độ tin cậy thấp không dùng`;
  if (excl) ev += `; ${excl} lần bị loại`;
  if (ghichu) ev += `. Lưu ý: ${ghichu}`;
  return { ...base, ket_qua: status, gia_tri: round(med, 3), do_tin_cay: round(conf, 3),
    muc_tin_cay: confLevel(conf), minh_chung: ev, huong_sai: status === PASS ? null : direction,
    can_nguong: nNear > 0, so_lan_dat: nOk, so_lan_can_nguong: nNear, so_lan_sai: nOut, vung_trung_vi: medZone,
    ghi_chu_ket_luan: ghichu, lan_te_nhat: worstRep(valid, comp) };
}

/** Giữ tương thích: đánh giá một phép đo trên mọi lần chuyền (không loại lần nào). */
export function evalComponent(comp, analysis, params, teacher = {}) {
  if (comp.loai !== "tu_dong") return teacherComponent(comp, analysis, teacher);
  return aggregateComponent(comp, repItems(comp, analysis, params), params);
}

// ------------------------------------------------------------------ tầng 2–3: gộp
function strictCombine(statuses) {
  if (statuses.some((s) => s === FAIL)) return FAIL;
  if (statuses.length && statuses.every((s) => s === PASS)) return PASS;
  if (statuses.some((s) => s === WARN) && statuses.every((s) => isConclusive(s))) return WARN;
  return NODATA;
}

/** Gộp theo điểm: chỉ tính các trạng thái đã kết luận; thiếu dữ liệu / chờ GV không bị tính là sai. */
function scoreCombine(statuses, passAt, failBelow, minCoverage = 0) {
  const done = statuses.filter(isConclusive);
  if (!done.length) return { status: NODATA, score: null, coverage: 0 };
  const score = done.reduce((s, x) => s + SCORE[x], 0) / done.length;
  let status;
  if (score >= passAt - 1e-9) status = PASS;
  else if (score < failBelow - 1e-9 && done.includes(FAIL)) status = FAIL;
  else status = WARN;
  const coverage = done.length / statuses.length;
  // Chưa đủ phần có bằng chứng: không kết luận chính thức, nhưng giữ kết quả sơ bộ để hiển thị
  if (coverage < minCoverage - 1e-9) return { status: NODATA, score: null, coverage, preliminary: { status, score } };
  return { status, score, coverage };
}

function autoExclusions(analysis, autoComps, perRepByComp, params) {
  const minShare = params.ty_le_phep_do_toi_thieu_moi_lan ?? 0.4;
  const out = new Map();
  for (const rep of analysis.reps) {
    if (rep.hoan_chinh === false) { out.set(rep.lan, `lần chuyền không hoàn chỉnh (${rep.ly_do_khong_hoan_chinh || "sát đầu/cuối video"})`); continue; }
    let nOk = 0;
    for (const c of autoComps) if (perRepByComp.get(c).find((r) => r.lan === rep.lan)?.hop_le) nOk++;
    if (autoComps.length && nOk / autoComps.length < minShare) {
      out.set(rep.lan, `chỉ đo được ${nOk}/${autoComps.length} phép đo đủ tin cậy (có thể nhận diện sai, bị khuất hoặc không phải lần chuyền thật)`);
    }
  }
  return out;
}

function repSummaries(analysis, autoComps, perRepByComp, excludedGv, excludedAuto, params) {
  const passAt = params.nguong_diem_dat_lan_chuyen ?? 0.75, failBelow = params.nguong_diem_chua_dat_lan_chuyen ?? 0.55;
  const list = [];
  for (const rep of analysis.reps_all || analysis.reps) {
    const row = { lan: rep.lan, t_tiep_xuc: rep.t_tiep_xuc, nguon_tiep_xuc: rep.nguon_tiep_xuc };
    if (excludedGv.has(rep.lan)) { list.push({ ...row, ket_qua: "Bị loại", ly_do: "giáo viên loại" }); continue; }
    if (excludedAuto.has(rep.lan)) { list.push({ ...row, ket_qua: NODATA, ly_do: excludedAuto.get(rep.lan), tu_dong_loai: true }); continue; }
    let s = 0, n = 0, nIn = 0, nNear = 0, nOut = 0;
    const loi = [];
    for (const c of autoComps) {
      const it = perRepByComp.get(c).find((r) => r.lan === rep.lan);
      if (!it || !it.hop_le) continue;
      n++;
      if (ZONE_OK.has(it.vung)) { s += 1; nIn++; } else if (it.vung === Z_NEAR) { s += 0.5; nNear++; } else { nOut++; loi.push(c.mo_ta.split(/[(:]/)[0].trim()); }
    }
    const score = n ? s / n : null;
    const st = score === null ? NODATA : score >= passAt - 1e-9 ? PASS : score < failBelow - 1e-9 ? FAIL : WARN;
    list.push({ ...row, ket_qua: st, diem: score === null ? null : round(score, 2), so_phep_do: n, dat: nIn, can_nguong: nNear, sai: nOut,
      ly_do: loi.length ? "Sai rõ: " + [...new Set(loi)].slice(0, 4).join("; ") : "" });
  }
  const cnt = (k) => list.filter((r) => r.ket_qua === k).length;
  return { danh_sach: list, tong_hop: { tong: list.length, dat: cnt(PASS), can_cai_thien: cnt(WARN), chua_dat: cnt(FAIL),
    khong_du_du_lieu: cnt(NODATA), bi_loai: cnt("Bị loại"), tu_dong_loai: excludedAuto.size } };
}

export function evaluate(analysisIn, criteriaCfg, params, grading, teacher = {}) {
  teacher = teacher || {};
  const excludedGv = new Set((teacher.loai_lan || []).map(Number));
  const analysis = { ...analysisIn, reps_all: analysisIn.reps, reps: analysisIn.reps.filter((r) => !excludedGv.has(r.lan)) };
  const tech = criteriaCfg.ky_thuat[analysis.technique];
  const compsT = teacher.thanh_phan || {}, reqT = teacher.yeu_cau || {};
  let mode = params.quy_tac_gop_tieu_chi || "theo_ty_le";
  if (mode === "theo_phan_do_duoc") mode = "theo_ty_le";
  const strict = mode === "nghiem_ngat";
  const minMeasured = params.ty_le_yeu_cau_do_duoc_toi_thieu ?? 0.6;
  const reqPass = params.nguong_diem_dat_yeu_cau ?? 0.75, reqFail = params.nguong_diem_chua_dat_yeu_cau ?? 0.3;
  const critPass = params.nguong_diem_dat_tieu_chi ?? 0.7, critFail = params.nguong_diem_chua_dat_tieu_chi ?? 0.4;

  // Bước 1: số đo từng lần cho mọi phép đo tự động, rồi tự động loại lần chuyền không hợp lệ
  const autoComps = [];
  for (const crit of tech.tieu_chi) for (const req of crit.yeu_cau) for (const c of req.thanh_phan) if (c.loai === "tu_dong") autoComps.push(c);
  const perRepByComp = new Map(autoComps.map((c) => [c, repItems(c, analysis, params)]));
  // Tự loại lần chuyền chỉ dựa trên phép đo trực tiếp từ khung xương (phép đo gián tiếp hay thiếu do góc quay)
  const coreComps = autoComps.filter((c) => !c.gian_tiep);
  const excludedAuto = params.tu_dong_loai_lan_khong_hop_le === false ? new Map() : autoExclusions(analysis, coreComps.length ? coreComps : autoComps, perRepByComp, params);

  const criteria = [];
  for (const crit of tech.tieu_chi) {
    const reqs = [];
    for (const req of crit.yeu_cau) {
      const comps = req.thanh_phan.map((c) => (c.loai === "tu_dong"
        ? aggregateComponent(c, perRepByComp.get(c), params, excludedAuto) : teacherComponent(c, analysis, compsT)));
      const sts = comps.map((c) => c.ket_qua);
      let st = strict ? strictCombine(sts) : scoreCombine(sts, reqPass, reqFail).status;
      const aiStatus = st;
      let src = "AI";
      if (comps.some((c) => (c.nguon_ket_qua || "").startsWith("Giáo viên"))) {
        src = comps.some((c) => c.loai === "tu_dong" && isConclusive(c.ket_qua)) ? "AI + Giáo viên" : "Giáo viên";
      } else if (!comps.some((c) => c.loai === "tu_dong")) src = "Giáo viên";
      const ov = reqT[`${crit.stt}.${req.ma}`];
      if (ov === PASS || ov === FAIL || ov === WARN) { st = ov; src = "Giáo viên điều chỉnh"; }
      const partial = isConclusive(st) && src !== "Giáo viên điều chỉnh" && comps.some((c) => !isConclusive(c.ket_qua));
      const confs = comps.filter((c) => c.loai === "tu_dong" && isConclusive(c.ket_qua)).map((c) => c.do_tin_cay);
      reqs.push({ ma: req.ma, noi_dung: req.noi_dung, thanh_phan: comps, ket_qua: st, ket_qua_ai: aiStatus, nguon: src,
        cho_gv: [], mot_phan: partial, do_tin_cay: confs.length ? round(median(confs), 3) : null,
        gian_tiep: comps.some((c) => c.gian_tiep && isConclusive(c.ket_qua)) });
    }
    const statuses = reqs.map((r) => r.ket_qua);
    let cst, score = null, coverage = null, prelim = null;
    if (strict) cst = strictCombine(statuses);
    else ({ status: cst, score, coverage, preliminary: prelim } = scoreCombine(statuses, critPass, critFail, minMeasured));
    if (strict) coverage = statuses.filter(isConclusive).length / statuses.length;
    if (strict && isConclusive(cst)) score = statuses.filter(isConclusive).reduce((a, x) => a + SCORE[x], 0) / Math.max(1, statuses.filter(isConclusive).length);
    const count = (s) => statuses.filter((x) => x === s).length;
    const provisional = isConclusive(cst) && reqs.some((r) => !isConclusive(r.ket_qua) || r.mot_phan);
    const rc = reqs.filter((r) => isConclusive(r.ket_qua) && r.do_tin_cay !== null).map((r) => r.do_tin_cay);
    const critConf = rc.length ? median(rc) * (0.6 + 0.4 * (coverage ?? 0)) : null;
    criteria.push({ stt: crit.stt, ten: crit.ten, ten_ngan: crit.ten_ngan || crit.ten, yeu_cau: reqs, ket_qua: cst,
      diem: score === null ? null : round(score, 2), tam_thoi: provisional, do_phu: coverage === null ? null : round(coverage, 2),
      do_tin_cay: critConf === null ? null : round(critConf, 3), muc_tin_cay: critConf === null ? "Không có" : confLevel(critConf),
      so_bo: prelim ? { ket_qua: prelim.status, diem: round(prelim.score, 2) } : null,
      co_gian_tiep: reqs.some((r) => r.gian_tiep),
      so_yeu_cau_dat: count(PASS), so_yeu_cau_can_cai_thien: count(WARN), so_yeu_cau_chua_dat: count(FAIL),
      so_yeu_cau_thieu: count(NODATA), so_yeu_cau_cho_gv: 0 });
  }
  const n = (s) => criteria.filter((c) => c.ket_qua === s).length;
  const nPass = n(PASS), nWarn = n(WARN), nFail = n(FAIL), nNodata = n(NODATA);
  const measured = nPass + nWarn + nFail;
  const reps = repSummaries(analysis, autoComps, perRepByComp, excludedGv, excludedAuto, params);
  const concl = criteria.filter((c) => isConclusive(c.ket_qua));
  const composite = concl.length ? concl.reduce((a, c) => a + (c.diem ?? SCORE[c.ket_qua]), 0) / concl.length : null;
  const confAll = concl.length ? (concl.reduce((a, c) => a + (c.do_tin_cay ?? 0), 0) / concl.length) * (0.5 + 0.5 * (concl.length / criteria.length)) : null;
  return {
    phien_ban: EVAL_VERSION,
    ky_thuat: tech.ten, ma_ky_thuat: analysis.technique, tieu_chi: criteria,
    so_dat: nPass, so_can_cai_thien: nWarn, so_chua_dat: nFail, so_thieu: nNodata, so_cho_gv: 0,
    so_tieu_chi_ket_luan: measured,
    ty_le_hoan_thanh: measured ? round((nPass / measured) * 100, 1) : null,
    diem_tong_hop: composite === null ? null : round(composite * 10, 1),
    do_tin_cay_ai: confAll === null ? null : round(confAll, 3), muc_tin_cay_ai: confAll === null ? "Không có" : confLevel(confAll),
    xep_loai: classify(nPass, measured, grading, { total: criteria.length, nNodata, nWarn }),
    quy_tac_gop: mode,
    so_lan_dung_danh_gia: analysis.reps.filter((r) => !excludedAuto.has(r.lan)).length,
    lan_bi_loai: [...excludedGv].sort((a, b) => a - b),
    lan_tu_dong_loai: [...excludedAuto.entries()].map(([lan, ly_do]) => ({ lan, ly_do })),
    lan_chuyen: reps,
  };
}

// ------------------------------------------------------------------ xếp loại
function labelsFor(count, grading) {
  return grading.quy_tac.filter((r) => r.so_tieu_chi_dat.includes(count)).map((r) => r.xep_loai);
}
export function loaiFor(count, grading) {
  const rules = grading.quy_tac.filter((r) => r.so_tieu_chi_dat.includes(count));
  const guess = (r) => r.loai || (/^chưa đạt/i.test(r.xep_loai || "") ? "Chưa đạt" : /^đạt/i.test(r.xep_loai || "") ? "Đạt" : null);
  const kinds = [...new Set(rules.map(guess).filter(Boolean))];
  if (kinds.length === 1) return kinds[0];
  if (!rules.length && grading.nguong_loai_dat !== undefined && grading.nguong_loai_dat !== null) {
    return count >= grading.nguong_loai_dat ? "Đạt" : "Chưa đạt";
  }
  return null;
}

/**
 * Xếp loại tự động. nConcl = số tiêu chí ĐÃ có kết luận (đủ bằng chứng).
 *  - Đủ 5/5 tiêu chí: tra thẳng bảng quy tắc theo số tiêu chí đạt (chính thức).
 *  - Thiếu dữ liệu ở một số tiêu chí: KHÔNG tính tiêu chí thiếu là 0 điểm. Tỷ lệ đạt trên các tiêu chí đủ
 *    bằng chứng được quy về thang 5 (tỷ lệ × 5, làm tròn xuống) rồi tra bảng → "tạm tính" (≥ 3 tiêu chí)
 *    hoặc "sơ bộ, độ tin cậy thấp" (1–2 tiêu chí). Không có tiêu chí nào → chưa đủ dữ liệu để xếp loại.
 * "Cần cải thiện" không cộng vào số tiêu chí đạt.
 */
export function classify(nPass, nConcl, grading, extra = {}) {
  const total = extra.total ?? 5;
  const minProv = grading.thieu_du_lieu?.so_tieu_chi_toi_thieu_tam_tinh ?? 3;
  const base = { quy_tac_da_xac_nhan: Boolean(grading.da_xac_nhan), canh_bao_quy_tac: grading.da_xac_nhan ? null : grading.canh_bao || null,
    so_tieu_chi_dat: nPass, so_tieu_chi_ket_luan: nConcl, so_tieu_chi_chua_ket_luan: total - nConcl };
  if (!nConcl) {
    return { ...base, ket_luan: "Chưa đủ dữ liệu quan sát để xếp loại – xem phần hạn chế của video", xep_loai: null, loai: null,
      chinh_thuc: false, muc: "khong_xep_loai", quy_doi: null, co_xung_dot: false, chua_quy_dinh: false };
  }
  const equiv = nConcl === total ? nPass : Math.floor((nPass / nConcl) * total + 1e-9);
  const labels = labelsFor(equiv, grading);
  const conflict = labels.length > 1, undefinedRule = labels.length === 0;
  const loai = loaiFor(equiv, grading);
  let label;
  if (undefinedRule) label = loai === "Đạt" ? `Loại Đạt (${equiv}/5 – bảng quy tắc chưa có mức này)` : `Chưa quy định (${equiv}/5)`;
  else if (conflict) label = labels.join(" hoặc ") + ` (bảng quy tắc có hai mức cho ${equiv}/5 – cần sửa trong Cấu hình)`;
  else label = labels[0];
  const muc = nConcl === total ? "chinh_thuc" : nConcl >= minProv ? "tam_tinh" : "so_bo";
  let text = label;
  if (muc === "tam_tinh") text += ` – tạm tính: đạt ${nPass}/${nConcl} tiêu chí đủ bằng chứng (quy đổi ${equiv}/5); ${total - nConcl} tiêu chí chưa đủ dữ liệu quan sát`;
  else if (muc === "so_bo") text += ` – sơ bộ, độ tin cậy thấp: chỉ ${nConcl}/${total} tiêu chí đủ bằng chứng (đạt ${nPass}/${nConcl})`;
  return { ...base, ket_luan: text, xep_loai: label, loai, chinh_thuc: muc === "chinh_thuc" && !conflict && !undefinedRule, muc,
    quy_doi: equiv, co_xung_dot: conflict, chua_quy_dinh: undefinedRule };
}

export function teacherTemplate(criteriaCfg, technique) {
  const out = [];
  for (const crit of criteriaCfg.ky_thuat[technique].tieu_chi) {
    for (const req of crit.yeu_cau) {
      for (const c of req.thanh_phan) if (c.loai === "gv" || c.loai === "gv_so_lieu") out.push({ tieu_chi: crit.stt, yeu_cau: req.ma, ...clone(c) });
    }
  }
  return out;
}
