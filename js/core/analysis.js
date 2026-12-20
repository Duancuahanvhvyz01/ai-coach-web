// Phân tích một người chơi: chuỗi góc khớp, lần chuyền, số đo theo giai đoạn (chuyển từ core/analysis.py).
import { L } from "./landmarks.js";
import { computeFrameMetrics, confLevel, selectSources, VIEW_SIDE } from "./metrics.js";
import { ballContacts, poseContacts, segmentReps } from "./phases.js";
import { isNum, median, nanmax, nanmedian, std, argmin, argmax, round, mean } from "./stats.js";
import { extraMeasures, videoMeasures } from "./handball.js";

const BALL_D_CM_DEFAULT = 21.0;

function windowIdx(tt, a, b) {
  const out = [];
  for (let i = 0; i < tt.length; i++) if (tt[i] >= a && tt[i] <= b) out.push(i);
  return out;
}

function stat(series, name, tt, a, b, minConf, fn = "median") {
  const s = series[name];
  const w = windowIdx(tt, a, b);
  const c = w.map((i) => s.conf[i]);
  const okIdx = w.filter((i) => isNum(s.value[i]) && s.conf[i] >= minConf);
  if (!okIdx.length) {
    const best = c.length ? nanmax(c) : 0;
    return [null, Number.isNaN(best) ? 0 : best, w.length, 0];
  }
  const vals = okIdx.map((i) => s.value[i]);
  let val;
  if (fn === "median") val = median(vals);
  else if (fn === "max") val = Math.max(...vals);
  else if (fn === "min") val = Math.min(...vals);
  else if (fn === "std") val = vals.length >= 3 ? std(vals) : null;
  else if (fn === "p90" || fn === "p10") {
    // Bách phân vị: không để một khung hình đơn lẻ (rung điểm khớp) quyết định giá trị lớn/nhỏ nhất
    const s2 = vals.slice().sort((x, y) => x - y);
    const q = fn === "p90" ? 0.9 : 0.1, pos = q * (s2.length - 1), i0 = Math.floor(pos);
    val = s2.length === 1 ? s2[0] : s2[i0] + (s2[Math.min(i0 + 1, s2.length - 1)] - s2[i0]) * (pos - i0);
  }
  return [val, median(okIdx.map((i) => s.conf[i])), w.length, okIdx.length];
}

export function analyzeTrack(raw, info, trackId, technique, params) {
  const tr = raw.tracks[trackId];
  const tt = tr.k.map((k) => raw.times[k]);
  const img = tr.img, world = tr.world;
  const minVis = params.do_tin_cay_toi_thieu_phep_do ?? 0.5;
  const [rawM, refs] = computeFrameMetrics(img, world, params, [info.rong, info.cao]);
  const series = selectSources(rawM, tt, minVis);

  let contacts = ballContacts(technique, tt, img, tr.k, raw.ball);
  let contactSource = "bóng";
  if (!contacts.length) {
    contacts = poseContacts(technique, tt, series);
    contactSource = contacts.length ? "ước tính từ tư thế" : "không xác định";
  }
  const reps = segmentReps(technique, tt, series, contacts);
  const ballD = params.duong_kinh_bong_cm ?? BALL_D_CM_DEFAULT;
  const ctx = { technique, tt, img, hands: tr.hands || null, refs, ball: raw.ball, kIdx: tr.k, params };
  for (const rep of reps) {
    rep.so_do = measureRep(rep, technique, tt, img, series, refs, raw.ball, minVis, ballD, params);
    extraMeasures(rep.so_do, rep, ctx);
  }
  videoMeasures(reps, ctx, { dev: params.lech_huong_toi_da_deg ?? 15, net: params.chieu_cao_luoi_m ?? 2.24 });
  const nHand = (tr.hands || []).filter(Boolean).length;

  const viewCounts = {};
  for (const v of refs.views) viewCounts[v] = (viewCounts[v] || 0) + 1;
  let mainView = "Không xác định", best = -1;
  for (const [k, v] of Object.entries(viewCounts)) if (v > best) { best = v; mainView = k; }
  const quality = dataQuality(raw, info, tr, series, mainView);
  return {
    track_id: Number(trackId), technique, t: tt, series,
    refs: { views: refs.views, yaw: refs.yaw, facing: refs.facing },
    view_counts: viewCounts, main_view: mainView,
    yaw_median: refs.yaw.length && refs.yaw.some(isNum) ? nanmedian(refs.yaw) : null,
    contacts_source: contactSource, reps, quality,
    hand_source: nHand ? "MediaPipe Hands" : "điểm ngón tay của khung xương (dự phòng)",
    hand_ratio: round(nHand / Math.max(1, tr.k.length), 3),
  };
}

function measureRep(rep, technique, tt, img, series, refs, ball, minConf, ballD, params = {}) {
  const g = rep.giai_doan, tc = rep.t_tiep_xuc;
  const [w0, w1] = rep.cua_so;
  const out = {};
  const put = (key, val, conf, note = "", extra = {}) => {
    out[key] = { value: val === null || val === undefined ? null : round(val, 3), conf: round(conf || 0, 3), note, ...extra };
  };

  // --- Tư thế chuẩn bị
  for (const key of ["stance_ratio", "knee_angle", "torso_lean"]) {
    const [v, c, n, nv] = stat(series, key, tt, ...g.chuan_bi, minConf);
    put(key, v, c, `${nv}/${n} khung hình đủ tin cậy trong giai đoạn chuẩn bị`);
  }
  const [hipReady, c1] = stat(series, "hip_height", tt, ...g.chuan_bi, minConf);
  const [hipMax, c2] = stat(series, "hip_height", tt, w0, w1, minConf, "max");
  put("hip_drop", hipReady === null || hipMax === null ? null : hipMax - hipReady, Math.min(c1, c2),
    "Độ hạ hông = độ cao hông lớn nhất trong lần chuyền − độ cao hông khi chuẩn bị");

  // --- Quanh tiếp xúc
  const [a, b] = g.tiep_xuc;
  const [vl, cl] = stat(series, "elbow_angle_L", tt, a, b, minConf);
  const [vr, cr] = stat(series, "elbow_angle_R", tt, a, b, minConf);
  const vals = [vl, vr].filter((v) => v !== null);
  if (vals.length === 2) {
    put("elbow_angle_both", Math.min(...vals), Math.min(cl, cr), `Tay trái ${vl.toFixed(0)}°, tay phải ${vr.toFixed(0)}°`,
      { left: vl, right: vr, max_value: Math.max(...vals) });
  } else if (vals.length === 1) {
    put("elbow_angle_both", vals[0], (vl !== null ? cl : cr) * 0.8,
      "Chỉ đo được một tay (tay còn lại bị che hoặc ngoài khung hình)", { left: vl, right: vr, max_value: vals[0] });
  } else {
    put("elbow_angle_both", null, Math.max(cl, cr), "Không đo được góc khuỷu hai tay");
  }
  for (const key of ["wrist_gap", "shoulder_tilt", "arms_in_front", "elbow_spread"]) {
    const [v, c, n, nv] = stat(series, key, tt, a, b, minConf);
    put(key, v, c, `${nv}/${n} khung hình đủ tin cậy quanh tiếp xúc`);
  }
  {
    const [v, c, , nv] = stat(series, "elbow_angle", tt, tc - 0.3, tc + 0.15, minConf, "std");
    put("platform_std", v, v !== null ? c : 0, `Độ lệch chuẩn góc khuỷu trong 0,45 s quanh tiếp xúc (${nv} khung hình)`);
  }
  {
    const [v, c] = stat(series, "elbow_angle", tt, tc - 0.1, tc + 0.1, minConf);
    put("elbow_angle_at_contact", v, c * (rep.nguon_tiep_xuc === "bóng" ? 1.0 : 0.85),
      `Thời điểm tiếp xúc ${tc.toFixed(2)} s (${rep.nguon_tiep_xuc})`);
  }

  // --- Thực hiện lực
  const [fa, fb] = g.thuc_hien_luc;
  const [kmin, ck1] = stat(series, "knee_angle", tt, w0, tc + 0.1, minConf, "min");
  const [kmax, ck2] = stat(series, "knee_angle", tt, fa, w1, minConf, "max");
  put("knee_min_before", kmin, ck1);
  put("knee_max_after", kmax, ck2);
  put("knee_extension_range", kmin === null || kmax === null ? null : kmax - kmin, Math.min(ck1, ck2),
    kmin === null || kmax === null ? "" : `Từ ${kmin.toFixed(0)}° lên ${kmax.toFixed(0)}°`);
  const [emin, ce1] = stat(series, "elbow_angle", tt, w0, tc + 0.1, minConf, "min");
  const [emax, ce2] = stat(series, "elbow_angle", tt, tc, w1, minConf, "max");
  put("elbow_min_before", emin, ce1);
  put("elbow_max_after", emax, ce2);
  const [wmin, cw1] = stat(series, "wrist_ext", tt, fa, fb, minConf, "min");
  const [wmax, cw2] = stat(series, "wrist_ext", tt, fa, fb, minConf, "max");
  const wf = windowIdx(tt, fa, fb);
  const bestWc = wf.length ? nanmax(wf.map((i) => series.wrist_ext.conf[i])) : 0;
  put("wrist_extension_range", wmin === null || wmax === null ? null : wmax - wmin,
    wmin !== null ? Math.min(cw1, cw2) : bestWc, "Điểm ngón tay của mô hình khung xương kém chính xác");
  {
    // Chỉ xét giai đoạn thực hiện lực và 0,3 s sau đó (trước đây lấy tới hết cửa sổ lần chuyền, có thể
    // gồm cả lúc học sinh giơ tay bắt bóng / chuẩn bị lần sau) và dùng bách phân vị 90 thay cho max.
    const [v, c] = stat(series, "wrist_above_shoulder", tt, fa, Math.min(w1, fb + 0.3), minConf, "p90");
    put("wrist_above_shoulder_max", v, c, "Dương = cổ tay cao hơn đường ngang vai (bách phân vị 90 trong giai đoạn thực hiện lực)");
  }
  put("kinetic_chain", ...kineticChain(technique, tt, series, fa, fb, minConf, params));

  ballMeasures(out, rep, technique, img, refs, ball, tt, ballD);
  return out;
}

function onset(v, tt, a, b, rising = true, frac = 0.2) {
  const idx = [];
  for (let i = 0; i < tt.length; i++) if (tt[i] >= a && tt[i] <= b && isNum(v[i])) idx.push(i);
  if (idx.length < 3) return [null, null];
  const x = idx.map((i) => v[i]), ts = idx.map((i) => tt[i]);
  const lo = Math.min(...x), hi = Math.max(...x), amp = hi - lo;
  if (amp <= 0) return [null, 0.0];
  const j0 = rising ? argmin(x) : argmax(x);
  const thr = rising ? x[j0] + frac * amp : x[j0] - frac * amp;
  for (let j = j0; j < x.length; j++) if (rising ? x[j] >= thr : x[j] <= thr) return [ts[j], amp];
  return [null, amp];
}

// Mức phối hợp = tỉ lệ các yếu tố đạt (thấp tay: duỗi gối, nâng hông, đồng thời; cao tay thêm duỗi khuỷu
// và khuỷu–gối đồng thời). Trước đây chỉ 0/1 nên thiếu một yếu tố là cả yêu cầu chưa đạt.
function kineticChain(technique, tt, series, a, b, minConf, params = {}) {
  const lagMax = params.lech_thoi_gian_phoi_hop_toi_da_s ?? 0.3, lagElbow = params.lech_thoi_gian_khuyu_goi_toi_da_s ?? 0.4;
  const a2 = a - 0.1, b2 = b + 0.1;
  const w = windowIdx(tt, a2, b2);
  const kn = series.knee_angle, hp = series.hip_height;
  const medConf = (s) => median(w.map((i) => s.conf[i]));
  if (!w.length || medConf(kn) < minConf) return [null, 0.0, "Không đủ dữ liệu góc gối trong giai đoạn thực hiện lực", {}];
  const [tK, ampK] = onset(kn.value, tt, a2, b2, true);
  const [tH, ampH] = onset(hp.value, tt, a2, b2, true);
  let conf = Math.min(medConf(kn), medConf(hp));
  const detail = { duoi_goi_deg: ampK, nang_hong: ampH, t_goi: tK, t_hong: tH };
  const parts = [];
  let nOk = 0, nAll = 0;
  const check = (ok, msg) => { nAll++; if (ok) nOk++; else parts.push(msg); };
  const kneeOk = !(ampK === null || ampK < 5), hipOk = !(ampH === null || ampH < 0.02);
  check(kneeOk, "gối gần như không duỗi");
  check(hipOk, "hông chưa nâng lên rõ");
  if (kneeOk && hipOk && tK !== null && tH !== null) check(Math.abs(tK - tH) <= lagMax, `duỗi gối và nâng hông lệch nhau ${Math.abs(tK - tH).toFixed(2)} s`);
  else check(false, "không xác định được sự đồng thời gối – hông");
  if (technique === "cao_tay") {
    const el = series.elbow_angle;
    const [tE, ampE] = onset(el.value, tt, a2, b2, true);
    Object.assign(detail, { duoi_khuyu_deg: ampE, t_khuyu: tE });
    const elOk = !(ampE === null || ampE < 10);
    check(elOk, "khuỷu tay chưa duỗi khi đẩy bóng");
    if (elOk && kneeOk && tK !== null && tE !== null) check(Math.abs(tK - tE) <= lagElbow, `duỗi khuỷu và duỗi gối lệch ${Math.abs(tK - tE).toFixed(2)} s`);
    else check(false, "không xác định được sự đồng thời khuỷu – gối");
    conf = Math.min(conf, medConf(el));
  }
  Object.assign(detail, { so_yeu_to_dat: nOk, so_yeu_to: nAll });
  return [nOk / nAll, conf, nOk === nAll ? "Phối hợp đồng thời" : parts.join("; "), detail];
}

function ballMeasures(out, rep, technique, img, refs, ball, tt, ballD) {
  const c = rep.contact;
  const names = ["ball_forearm_position", "ball_lateral_offset", "ball_forehead_distance_cm",
    "ball_forward_offset", "ball_arc_fit", "ball_launch_angle"];
  if (c.nguon !== "bóng") {
    for (const k of names) out[k] = { value: null, conf: 0.0, note: "Không xác định được bóng tại thời điểm tiếp xúc" };
    return;
  }
  const i = c.i, bp = c.ball, pts = img[i];
  const bc = [bp.x, bp.y], r = Number(bp.r), det = bp.score ?? 0.5;
  let yaw = refs.yaw[i];
  yaw = Number.isNaN(yaw) ? 45.0 : yaw;
  // Vị trí dọc cẳng tay chỉ đo được khi nhìn nghiêng; độ lệch ngang chỉ khi nhìn chính diện
  // Hệ số góc quay liên tục (phiên bản 3; trước đây là bậc thang nên góc 59° và 61° cho độ tin cậy chênh nhau 30%)
  const lin = (a, fa, b, fb) => (yaw <= a ? fa : yaw >= b ? fb : fa + ((fb - fa) * (yaw - a)) / (b - a));
  const fSag = yaw >= 35 ? lin(35, 0.7, 60, 1.0) : lin(20, 0.3, 35, 0.7);
  const fFront = yaw <= 30 ? lin(20, 1.0, 30, 0.5) : lin(30, 0.5, 45, 0.2);
  // Cao tay: bóng nằm trên các đầu ngón tay, cách cổ tay khoảng một bàn tay (≈ 0,4 chiều dài cẳng tay) – không phạt khoảng này
  const relOff = technique === "cao_tay" ? 0.4 : 0;
  const prox = Math.max(0.0, 1.0 - Math.max(0.0, (c.rel_dist ?? 0) - relOff) / 0.6);

  const us = [];
  for (const [w, e] of [[L.L_WRIST, L.L_ELBOW], [L.R_WRIST, L.R_ELBOW]]) {
    if (Math.min(pts[w][2], pts[e][2]) >= 0.4) {
      const ab = [pts[e][0] - pts[w][0], pts[e][1] - pts[w][1]];
      const den = ab[0] * ab[0] + ab[1] * ab[1];
      if (den > 1) us.push(((bc[0] - pts[w][0]) * ab[0] + (bc[1] - pts[w][1]) * ab[1]) / den);
    }
  }
  if (us.length) {
    out.ball_forearm_position = { value: round(median(us), 3), conf: round(det * fSag * (0.5 + 0.5 * prox), 3),
      note: `Khung hình ${tt[i].toFixed(2)} s; tâm bóng cách cẳng tay ${(c.rel_dist ?? 0).toFixed(2)} lần chiều dài cẳng tay` };
  } else {
    out.ball_forearm_position = { value: null, conf: 0.0, note: "Không thấy rõ cẳng tay tại thời điểm tiếp xúc" };
  }

  if (Math.min(pts[L.L_WRIST][2], pts[L.R_WRIST][2], pts[L.L_ELBOW][2], pts[L.R_ELBOW][2]) >= 0.4) {
    const midW = [(pts[L.L_WRIST][0] + pts[L.R_WRIST][0]) / 2, (pts[L.L_WRIST][1] + pts[L.R_WRIST][1]) / 2];
    const midE = [(pts[L.L_ELBOW][0] + pts[L.R_ELBOW][0]) / 2, (pts[L.L_ELBOW][1] + pts[L.R_ELBOW][1]) / 2];
    const d = [midW[0] - midE[0], midW[1] - midE[1]];
    const nd = Math.max(1e-6, Math.hypot(d[0], d[1]));
    const nrm = [-d[1] / nd, d[0] / nd];
    const sw = Math.hypot(pts[L.L_SHOULDER][0] - pts[L.R_SHOULDER][0], pts[L.L_SHOULDER][1] - pts[L.R_SHOULDER][1]);
    const off = Math.abs((bc[0] - midW[0]) * nrm[0] + (bc[1] - midW[1]) * nrm[1]) / Math.max(sw, 1.0);
    out.ball_lateral_offset = { value: round(off, 3), conf: round(det * fFront * (0.5 + 0.5 * prox), 3),
      note: "Cần góc quay chính diện hoặc sau lưng" };
  } else {
    out.ball_lateral_offset = { value: null, conf: 0.0, note: "Không thấy rõ hai cẳng tay" };
  }

  // Cao tay: khoảng cách tới trán (cm) và vị trí trước trán
  const eye = [(pts[L.L_EYE][0] + pts[L.R_EYE][0]) / 2, (pts[L.L_EYE][1] + pts[L.R_EYE][1]) / 2];
  const mouth = [(pts[L.MOUTH_L][0] + pts[L.MOUTH_R][0]) / 2, (pts[L.MOUTH_L][1] + pts[L.MOUTH_R][1]) / 2];
  const fh = [eye[0] + (eye[0] - mouth[0]) * 0.6, eye[1] + (eye[1] - mouth[1]) * 0.6];
  const visFace = Math.min(pts[L.L_EYE][2], pts[L.R_EYE][2], pts[L.MOUTH_L][2], pts[L.MOUTH_R][2]);
  const cmPerPx = ballD / (2 * r);
  const distCm = (Math.hypot(bc[0] - fh[0], bc[1] - fh[1]) - r) * cmPerPx;
  const confFh = det * fSag * Math.min(1.0, visFace / 0.6) * (0.5 + 0.5 * prox);
  out.ball_forehead_distance_cm = { value: round(distCm, 1), conf: round(confFh, 3),
    note: "Quy đổi cm theo đường kính bóng (giả định bóng và người cách camera như nhau)" };
  const fwd = (refs.facing * (bc[0] - fh[0])) / Math.max(r, 1.0);
  out.ball_forward_offset = { value: round(fwd, 2), conf: round(confFh, 3), note: "Dương = phía trước mặt" };

  // Quỹ đạo sau tiếp xúc
  const fl = (ball.flights || []).find((f) => c.t - 0.2 <= f.t_start && f.t_start <= c.t + 0.35);
  if (!fl) {
    for (const k of ["ball_arc_fit", "ball_launch_angle"]) {
      out[k] = { value: null, conf: 0.0, note: "Không theo dõi được đủ quỹ đạo bóng sau tiếp xúc (cần ≥ 5 điểm)" };
    }
    return;
  }
  const gOk = fl.g_est >= 6.0 && fl.g_est <= 14.0 ? 1.0 : fl.g_est >= 4.0 && fl.g_est <= 16.0 ? 0.5 : 0.2;
  const npt = Math.min(1.0, fl.n_points / 8);
  const note = `${fl.n_points} điểm quỹ đạo, gia tốc rơi ước tính ${fl.g_est} m/s² (chuẩn 9,8), bóng bay ${fl.direction} trên hình`;
  out.ball_arc_fit = { value: fl.r2, conf: round(npt * gOk * 0.9, 3), note, flight: fl };
  out.ball_launch_angle = { value: fl.launch_angle, conf: round(npt * gOk * 0.8, 3),
    note: note + ". Góc chỉ đúng khi camera vuông góc với hướng chuyền", flight: fl };
}

function dataQuality(raw, info, tr, series, mainView) {
  const warnings = [];
  const ratio = tr.k.length / Math.max(1, raw.n_samples);
  if (raw.people_frame_ratio < 0.3) warnings.push("Phát hiện người trong ít hơn 30% thời lượng video.");
  if (ratio < 0.5) warnings.push(`Người được chọn chỉ xuất hiện ${(ratio * 100).toFixed(0)}% thời lượng video.`);
  const legIdx = [L.L_KNEE, L.R_KNEE, L.L_ANKLE, L.R_ANKLE];
  const legs = mean(tr.img.flatMap((fr) => legIdx.map((i) => fr[i][2])));
  if (legs < 0.5) warnings.push("Không thấy rõ chân (đầu gối/cổ chân) – các tiêu chí về chân sẽ thiếu dữ liệu. Hãy quay toàn thân.");
  const heights = tr.img.map((fr) => {
    const ys = fr.filter((p) => p[2] > 0.5).map((p) => p[1]);
    return ys.length ? Math.max(...ys) - Math.min(...ys) : NaN;
  });
  const h = nanmedian(heights);
  if (isNum(h) && h < 0.35 * info.cao) {
    warnings.push(`Người trong video quá nhỏ (cao khoảng ${((h / info.cao) * 100).toFixed(0)}% khung hình). Nên đứng gần camera hơn (người chiếm 50–80% chiều cao khung hình).`);
  }
  if (info.fps && info.fps < 24) warnings.push(`Tốc độ khung hình thấp (${info.fps} fps) – khó bắt đúng thời điểm tiếp xúc bóng.`);
  if (mainView === "Chính diện" || mainView === "Sau lưng") {
    warnings.push("Góc quay chính diện/sau lưng: góc gối, góc khuỷu và độ ngả thân bị hình chiếu làm sai lệch; hệ thống dùng ước lượng 3D với độ tin cậy thấp hơn.");
  } else if (mainView === VIEW_SIDE) {
    warnings.push("Góc quay nghiêng: độ rộng chân và khoảng cách hai tay khó đo; nên quay thêm một video chính diện nếu cần đánh giá các yêu cầu này.");
  }
  const q = raw.image_quality || {};
  if (q.brightness !== null && q.brightness !== undefined && q.brightness < 60) warnings.push("Video thiếu sáng – độ chính xác nhận diện giảm.");
  if (q.sharpness !== null && q.sharpness !== undefined && q.sharpness < 40) {
    warnings.push("Video bị mờ/nhòe chuyển động – nên quay với ánh sáng tốt hơn hoặc tốc độ khung hình cao hơn.");
  }
  const kn = series.knee_angle, el = series.elbow_angle;
  return {
    warnings,
    ty_le_xuat_hien: round(ratio, 3),
    do_hien_thi_chan: round(legs, 3),
    ty_le_do_duoc_goc_goi: round(kn.valid_ratio, 3),
    ty_le_do_duoc_goc_khuyu: round(el.valid_ratio, 3),
    nguon_goc_goi: kn.source, nguon_goc_khuyu: el.source,
    do_tin_cay_goc_goi: confLevel(kn.median_conf), do_tin_cay_goc_khuyu: confLevel(el.median_conf),
    chenh_2d_3d_goc_goi: kn.agreement_2d_3d, chenh_2d_3d_goc_khuyu: el.agreement_2d_3d,
  };
}
