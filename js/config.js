// Đọc cấu hình (tiêu chí, xếp loại, tham số). Giáo viên chỉnh xếp loại và tham số ngay
// trên website: bản chỉnh lưu trong trình duyệt (localStorage) và có thể xuất/nhập file JSON.
const KEY = { xep_loai: "aicoach.xep_loai", phan_tich: "aicoach.phan_tich", dung_sai: "aicoach.dung_sai" };
let base = null;
let merged = null; // bộ tiêu chí đã áp dung sai giáo viên chỉnh
/** Thông báo một lần khi tham số cũ (phiên bản đánh giá 1, quy tắc nghiêm ngặt) bị bỏ. */
export let migrationNote = null;

async function fetchJson(name) {
  const r = await fetch(new URL(`../config/${name}`, import.meta.url), { cache: "no-cache" });
  if (!r.ok) throw new Error(`Không đọc được config/${name}`);
  return r.json();
}

export async function loadBase() {
  if (!base) {
    const [tieu_chi, xep_loai, xep_loai_goc, phan_tich] = await Promise.all(
      ["tieu_chi.json", "xep_loai.json", "xep_loai.goc.json", "phan_tich.json"].map(fetchJson));
    base = { tieu_chi, xep_loai, xep_loai_goc, phan_tich };
    migrateParams();
  }
  return base;
}
const override = (k) => { try { return JSON.parse(localStorage.getItem(KEY[k]) || "null"); } catch { return null; } };

// Tham số lưu trong trình duyệt từ bản cũ (chưa có "phien_ban") chứa dung sai 0 và quy tắc gộp
// "nghiêm ngặt" – nguyên nhân chấm Chưa đạt hàng loạt. Khi phiên bản khác, bỏ bản lưu cũ.
function migrateParams() {
  const o = override("phan_tich");
  const notes = [];
  if (o && o.phien_ban !== base.phan_tich.phien_ban) {
    localStorage.removeItem(KEY.phan_tich);
    notes.push("Tham số phân tích lưu từ bản cũ trong trình duyệt này đã được thay bằng giá trị mặc định mới");
  }
  // Phiên bản 3: quy tắc xếp loại mặc định là quy tắc vận hành 5/4/3. Bản lưu cũ CHƯA được giáo viên xác nhận
  // (quy tắc tài liệu có xung đột 4/5) được bỏ; bản giáo viên đã xác nhận thì giữ nguyên.
  const g = override("xep_loai");
  if (g && !g.da_xac_nhan) {
    localStorage.removeItem(KEY.xep_loai);
    notes.push("quy tắc xếp loại chưa xác nhận đã được thay bằng quy tắc vận hành 5/5 Giỏi – 4/5 Khá – 3/5 Trung bình");
  }
  if (notes.length) migrationNote = `Đã chuyển sang đánh giá tự động hoàn toàn (phiên bản ${base.phan_tich.phien_ban}): ${notes.join("; ")}. Có thể chỉnh lại trong Cấu hình đánh giá.`;
}

/** Bộ tiêu chí + dung sai giáo viên chỉnh (khoảng "khoang" của tài liệu không bao giờ bị đổi ở đây). */
export function criteria() {
  if (!merged) {
    const ov = override("dung_sai") || {};
    merged = JSON.parse(JSON.stringify(base.tieu_chi));
    for (const [tk, tech] of Object.entries(merged.ky_thuat)) {
      for (const c of tech.tieu_chi) for (const r of c.yeu_cau) for (const comp of r.thanh_phan) {
        const o = ov[`${tk}.${comp.ma}`];
        if (!o || comp.loai !== "tu_dong") continue;
        if (typeof o.dung_sai === "number" && o.dung_sai >= 0) { comp.dung_sai_goc = comp.dung_sai; comp.dung_sai = o.dung_sai; comp.gv_chinh = true; }
        if (typeof o.vung_can_nguong === "number" && o.vung_can_nguong >= 0) { comp.vung_goc = comp.vung_can_nguong; comp.vung_can_nguong = o.vung_can_nguong; comp.gv_chinh = true; }
      }
    }
  }
  // Ngưỡng hệ thống lấy từ tham số (ví dụ chiều cao lưới) – tính lại mỗi lần vì tham số có thể đổi
  const p = params();
  for (const tech of Object.values(merged.ky_thuat)) {
    for (const c of tech.tieu_chi) for (const r of c.yeu_cau) for (const comp of r.thanh_phan) {
      if (comp.khoang_theo_tham_so && typeof p[comp.khoang_theo_tham_so] === "number") comp.khoang = [p[comp.khoang_theo_tham_so], comp.khoang[1]];
    }
  }
  return merged;
}
export const criteriaBase = () => base.tieu_chi;
export const toleranceOverrides = () => override("dung_sai") || {};
export function saveTolerances(o) { localStorage.setItem(KEY.dung_sai, JSON.stringify(o)); merged = null; }
export function resetTolerances() { localStorage.removeItem(KEY.dung_sai); merged = null; }
export function grading() {
  const o = override("xep_loai");
  if (!o) return base.xep_loai;
  // Bản giáo viên đã lưu giữ nguyên quy tắc + xác nhận; bổ sung các trường mới của bản cài đặt nếu thiếu
  return { ...o, nguong_loai_dat: o.nguong_loai_dat ?? base.xep_loai.nguong_loai_dat, thieu_du_lieu: o.thieu_du_lieu ?? base.xep_loai.thieu_du_lieu };
}
export const params = () => ({ ...base.phan_tich, ...(override("phan_tich") || {}), phien_ban: base.phan_tich.phien_ban });
/** Dấu vân tay cấu hình đang dùng – lịch sử tính lại kết quả khi cấu hình thay đổi. */
export function signature() {
  const txt = JSON.stringify([params(), grading(), toleranceOverrides()]);
  let h = 2166136261;
  for (let i = 0; i < txt.length; i++) { h ^= txt.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}
export const gradingOriginal = () => base.xep_loai_goc;
export function saveGrading(g) { localStorage.setItem(KEY.xep_loai, JSON.stringify(g)); }
export function resetGrading() { localStorage.removeItem(KEY.xep_loai); }
export function saveParams(p) { localStorage.setItem(KEY.phan_tich, JSON.stringify({ ...p, phien_ban: base.phan_tich.phien_ban })); }
export function resetParams() { localStorage.removeItem(KEY.phan_tich); }
export function exportConfig() { return { xep_loai: grading(), phan_tich: params(), dung_sai: toleranceOverrides(), xuat_luc: new Date().toISOString() }; }
export function importConfig(obj) {
  if (obj.phan_tich && obj.phan_tich.phien_ban !== base.phan_tich.phien_ban) {
    throw new Error("File cấu hình xuất từ phiên bản đánh giá cũ – tham số không còn phù hợp. Hãy chỉnh tham số lại trên trang này (quy tắc xếp loại có thể nhập riêng).");
  }
  if (obj.xep_loai) {
    if (!Array.isArray(obj.xep_loai.quy_tac)) throw new Error("File không đúng định dạng cấu hình AI Coach.");
    saveGrading(obj.xep_loai);
  }
  if (obj.phan_tich) saveParams(obj.phan_tich);
  if (obj.dung_sai) saveTolerances(obj.dung_sai);
}
export const TECHNIQUES = { thap_tay: "Chuyền bóng thấp tay", cao_tay: "Chuyền bóng cao tay" };
