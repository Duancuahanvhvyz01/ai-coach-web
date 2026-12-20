// Điều phối một lượt phân tích (tương đương core/service.py) – chạy ngay trong trình duyệt.
import * as C from "./config.js";
import { analyzeTrack } from "./core/analysis.js";
import { evaluate, EVAL_VERSION, fmt } from "./core/evaluator.js";
import { buildFeedback } from "./core/feedback.js";
import { processVideo, trackSummary, FrameReader, VideoError, Cancelled } from "./core/pipeline.js";
import { renderKeyframes, renderErrorFrames, errorFrameTime } from "./core/render.js";
import * as S from "./core/storage.js";

export { Cancelled, VideoError };

export function chooseTrack(raw, preferred) {
  const summ = trackSummary(raw);
  if (!summ.length) return [null, summ];
  if (preferred !== null && preferred !== undefined && raw.tracks[preferred]) return [Number(preferred), summ];
  return [summ[0].id, summ];
}

export function summarySnapshot(ev, analysis) {
  return { so_dat: ev.so_dat, so_can_cai_thien: ev.so_can_cai_thien, so_chua_dat: ev.so_chua_dat, so_thieu: ev.so_thieu,
    so_cho_gv: 0, xep_loai: ev.xep_loai.ket_luan, xep_loai_ngan: ev.xep_loai.xep_loai, muc_xep_loai: ev.xep_loai.muc, loai: ev.xep_loai.loai,
    tieu_chi: ev.tieu_chi.map((c) => c.ket_qua), diem_tong_hop: ev.diem_tong_hop, do_tin_cay_ai: ev.do_tin_cay_ai, muc_tin_cay_ai: ev.muc_tin_cay_ai,
    ty_le_hoan_thanh: ev.ty_le_hoan_thanh, so_tieu_chi_ket_luan: ev.so_tieu_chi_ket_luan, so_lan_dung_danh_gia: ev.so_lan_dung_danh_gia,
    so_lan_chuyen: analysis.reps.length, lan_chuyen: ev.lan_chuyen?.tong_hop || null, goc_quay: analysis.main_view,
    phien_ban: ev.phien_ban, cau_hinh: C.signature() };
}

/** Tóm tắt trong Lịch sử có còn khớp cách đánh giá và cấu hình hiện tại không. */
export const snapshotStale = (meta) => !meta.tom_tat || meta.tom_tat.phien_ban !== EVAL_VERSION || meta.tom_tat.cau_hinh !== C.signature();

/** Tính lại tóm tắt của một kết quả cũ theo cách đánh giá + cấu hình hiện tại (đồng bộ Lịch sử). */
export async function refreshSnapshot(id) {
  const { rec, analysis, ev } = await evaluateSaved(id);
  rec.meta.tom_tat = summarySnapshot(ev, analysis);
  await persist(rec);
  return rec.meta;
}

const cache = new Map(); // id -> bản ghi đã giải nén

export async function loadRecord(id) {
  if (cache.has(id)) return cache.get(id);
  const rec = await S.getResult(id);
  if (!rec) throw new Error("Không tìm thấy kết quả này trong trình duyệt.");
  const full = { ...rec, raw: S.unpackRaw(rec.raw) };
  cache.set(id, full);
  return full;
}

async function persist(full) {
  await S.saveResult({ ...full, raw: S.packRaw(full.raw) });
  cache.set(full.id, full);
}

/** Tính lại số đo và đánh giá từ dữ liệu đã lưu (nhanh, không cần chạy lại AI). */
export async function evaluateSaved(id, trackId = null, teacher = null) {
  const rec = await loadRecord(id);
  const tid = Number(trackId ?? rec.meta.nguoi_duoc_chon);
  const params = C.params();
  const analysis = analyzeTrack(rec.raw, rec.meta.video, tid, rec.meta.ky_thuat, params);
  const t = teacher ?? rec.giao_vien?.[tid] ?? {};
  const ev = evaluate(analysis, C.criteria(), params, C.grading(), t);
  // Giữ tóm tắt trong Lịch sử khớp với kết quả đang hiển thị (cùng cách đánh giá, cùng cấu hình)
  if (tid === Number(rec.meta.nguoi_duoc_chon) && teacher === null && snapshotStale(rec.meta)) {
    rec.meta.tom_tat = summarySnapshot(ev, analysis);
    persist(rec).catch(() => {});
  }
  return { rec, meta: rec.meta, raw: rec.raw, analysis, ev, fb: buildFeedback(ev, { ho_ten: rec.meta.hoc_sinh?.ho_ten }), teacher: t };
}

export async function saveTeacher(id, tid, teacher) {
  const rec = await loadRecord(id);
  rec.giao_vien = { ...(rec.giao_vien || {}), [tid]: teacher };
  const { analysis, ev } = await evaluateSaved(id, tid, teacher);
  rec.meta.tom_tat = summarySnapshot(ev, analysis);
  await persist(rec);
}

export async function saveStudent(id, hs) {
  const rec = await loadRecord(id);
  rec.meta.hoc_sinh = hs;
  await persist(rec);
}

export async function ensureKeyframes(id, tid) {
  const rec = await loadRecord(id);
  if (rec.keyframes?.[tid]) return rec.keyframes[tid];
  const blob = await S.getVideo(id);
  if (!blob) return {};
  const { analysis } = await evaluateSaved(id, tid);
  const reader = await FrameReader.open(blob);
  try {
    const kf = await renderKeyframes(reader, rec.raw, analysis);
    rec.keyframes = { ...(rec.keyframes || {}), [tid]: kf };
    await persist(rec);
    return kf;
  } finally { reader.close(); }
}

/** Các lỗi cần ảnh minh chứng: tối đa 4 lỗi (Chưa đạt trước), mỗi lỗi lấy lần chuyền sai nhiều nhất. */
export function errorItems(analysis, fb, max = 4) {
  const out = [], seen = new Set();
  for (const e of fb.loi_chi_tiet || []) {
    if (out.length >= max || seen.has(e.ma) || !e.lan_te_nhat) continue;
    const rep = analysis.reps.find((r) => r.lan === e.lan_te_nhat.lan);
    if (!rep) continue;
    seen.add(e.ma);
    const t = errorFrameTime(rep, e.giai_doan);
    const v = e.lan_te_nhat.gia_tri;
    out.push({ ma: e.ma, ten: e.ten, tieu_chi: e.tieu_chi, muc: e.muc, lan: rep.lan, t, loi: e.loi,
      chu_thich: `${e.muc.toUpperCase()} – Tiêu chí ${e.tieu_chi}, lần ${rep.lan} (${t.toFixed(2)} s): ${e.ten}` + (v !== null && v !== undefined ? ` = ${fmt(v, e.don_vi_ngan || "")}` : "") + `. ${e.loi}` });
  }
  return out;
}

/** Ảnh minh chứng lỗi – dựng lại khi danh sách lỗi đổi (ví dụ sau khi chỉnh cấu hình). */
export async function ensureErrorFrames(id, tid, R) {
  const rec = await loadRecord(id);
  const items = errorItems(R.analysis, R.fb);
  const key = items.map((i) => `${i.ma}:${i.lan}:${i.t.toFixed(2)}`).join("|");
  const cached = rec.loi_minh_chung?.[tid];
  if (cached && cached.key === key) return cached.frames;
  if (!items.length) return [];
  const blob = await S.getVideo(id);
  if (!blob) return [];
  const reader = await FrameReader.open(blob);
  try {
    const frames = await renderErrorFrames(reader, rec.raw, R.analysis, items);
    rec.loi_minh_chung = { ...(rec.loi_minh_chung || {}), [tid]: { key, frames } };
    await persist(rec);
    return frames;
  } finally { reader.close(); }
}

/** Chạy toàn bộ: nhận diện → lưu → đánh giá → ảnh minh chứng. Trả về mã kết quả. */
export async function runAnalysis({ file, info, technique, speed, maxPeople, ball, student, preferredId }, onProgress, signal) {
  const params = C.params();
  const preset = params.toc_do_xu_ly[speed];
  const settings = { ...preset, toc_do: speed, so_nguoi_toi_da: maxPeople, theo_doi_bong: ball, thoi_luong_toi_da: params.thoi_luong_toi_da_giay ?? 180,
    nhan_dien_ban_tay: params.nhan_dien_ban_tay !== false };
  const log = [];
  if (info.thoi_luong > settings.thoi_luong_toi_da) log.push(`Video dài ${info.thoi_luong} s – chỉ phân tích ${settings.thoi_luong_toi_da} s đầu.`);
  const raw = await processVideo(file, info, settings, (frac, stats, stage) => onProgress(0.02 + 0.85 * frac, stage, stats), signal);
  if (!Object.keys(raw.tracks).length) throw new VideoError("Không phát hiện được người trong video. Hãy quay rõ toàn thân người tập, đủ ánh sáng.");
  log.push(...raw.notes);
  if (raw.hand_model) log.push(`Nhận diện bàn tay (MediaPipe Hands): thấy bàn tay ở ${raw.hand_frames} khung hình (tính trên mọi người trong video).`);
  const vinfo = { ...info, rong: raw.W, cao: raw.H };
  const [tid, summ] = chooseTrack(raw, preferredId);
  onProgress(0.88, "Tính góc khớp, giai đoạn và đối chiếu tiêu chí", {});
  const analysis = analyzeTrack(raw, vinfo, tid, technique, params);
  const ev = evaluate(analysis, C.criteria(), params, C.grading(), {});
  const id = S.newId();
  const d = new Date(), p = (n) => String(n).padStart(2, "0");
  const meta = {
    id, tao_luc: `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`,
    ky_thuat: technique, ten_ky_thuat: C.TECHNIQUES[technique], hoc_sinh: student, video: vinfo,
    thiet_lap: { ...settings, mo_hinh_da_dung: raw.model }, nguoi: summ, nguoi_duoc_chon: tid,
    bong: { status: raw.ball.status, coverage: raw.ball.coverage, n_points: raw.ball.n_points, n_ballistic: raw.ball.n_ballistic, detector: raw.ball.detector },
    thoi_gian_xu_ly_s: raw.elapsed, tom_tat: summarySnapshot(ev, analysis), nhat_ky: log,
  };
  const full = { id, meta, raw, giao_vien: {}, keyframes: {} };
  onProgress(0.9, "Lưu kết quả vào trình duyệt", {});
  try {
    await S.saveVideo(id, file);
  } catch {
    log.push("Không lưu được video gốc vào trình duyệt (bộ nhớ đầy) – vẫn lưu số đo và kết quả.");
  }
  await persist(full);
  onProgress(0.93, "Dựng ảnh minh chứng theo giai đoạn", {});
  const reader = await FrameReader.open(file);
  try {
    full.keyframes[tid] = await renderKeyframes(reader, raw, analysis);
    onProgress(0.96, "Dựng ảnh minh chứng lỗi kỹ thuật", {});
    const items = errorItems(analysis, buildFeedback(ev, { ho_ten: student?.ho_ten }));
    if (items.length) {
      const frames = await renderErrorFrames(reader, raw, analysis, items);
      full.loi_minh_chung = { [tid]: { key: items.map((i) => `${i.ma}:${i.lan}:${i.t.toFixed(2)}`).join("|"), frames } };
    }
  } finally { reader.close(); }
  await persist(full);
  onProgress(1, "Hoàn tất – đã lưu tự động", {});
  return id;
}
