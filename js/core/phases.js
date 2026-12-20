// Thời điểm tiếp xúc bóng, các lần chuyền và 4 giai đoạn động tác (chuyển từ core/phases.py).
//   chuan_bi      – Tư thế chuẩn bị (trước khi bắt đầu duỗi gối)
//   tiep_xuc      – Tiếp xúc bóng (±0,15 giây quanh thời điểm tiếp xúc)
//   thuc_hien_luc – Thực hiện lực chuyền (từ lúc gối bắt đầu duỗi đến khi duỗi tối đa)
//   ket_thuc      – Kết thúc động tác
// Thời điểm tiếp xúc ưu tiên lấy từ quỹ đạo bóng. Khi không thấy bóng, hệ thống
// ƯỚC TÍNH từ chuyển động tay và ghi rõ nguồn "ước tính từ tư thế".
import { L } from "./landmarks.js";
import { findPeaks, interp, isNum, median, nanmean, searchsorted, gradient, argmax, argmin, round } from "./stats.js";
export { PHASE_NAMES } from "./texts.js";

function segDist(p, a, b) {
  const ab = [b[0] - a[0], b[1] - a[1]];
  const den = ab[0] * ab[0] + ab[1] * ab[1];
  if (den < 1e-9) return [Math.hypot(p[0] - a[0], p[1] - a[1]), 0];
  const u = ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1]) / den;
  const uc = Math.min(1, Math.max(0, u));
  const q = [a[0] + uc * ab[0], a[1] + uc * ab[1]];
  return [Math.hypot(p[0] - q[0], p[1] - q[1]), u];
}

function peaks(y, t, minProm, minSep) {
  const okIdx = [];
  y.forEach((v, i) => { if (isNum(v)) okIdx.push(i); });
  if (okIdx.length < 5) return [];
  const okV = okIdx.map((i) => y[i]);
  const yy = y.map((_, i) => interp(i, okIdx, okV));
  const diffs = [];
  for (let i = 1; i < t.length; i++) diffs.push(t[i] - t[i - 1]);
  const dt = t.length > 1 ? median(diffs) : 0.1;
  const idx = findPeaks(yy, minProm, Math.max(1, Math.floor(minSep / Math.max(dt, 1e-3))));
  return idx.filter((i) => isNum(y[i]));
}

/** Ghép các điểm bóng với tay của người được chọn. */
export function ballContacts(technique, tt, img, kIdx, ball) {
  if (!ball.track || !ball.track.length) return [];
  const track = ball.track;
  const kToI = new Map();
  kIdx.forEach((k, i) => kToI.set(k, i));
  const cands = [];
  for (const p of track) {
    const i = kToI.get(p.k);
    if (i === undefined) continue;
    const pts = img[i];
    const bc = [p.x, p.y];
    let best = null;
    for (const [w, e] of [[L.L_WRIST, L.L_ELBOW], [L.R_WRIST, L.R_ELBOW]]) {
      if (Math.min(pts[w][2], pts[e][2]) < 0.4) continue;
      let [d, u] = segDist(bc, pts[w], pts[e]);
      const fl = Math.hypot(pts[w][0] - pts[e][0], pts[w][1] - pts[e][1]);
      if (technique === "cao_tay") d = Math.hypot(bc[0] - pts[w][0], bc[1] - pts[w][1]);
      const rel = (d - p.r) / Math.max(fl, 1.0);
      if (best === null || rel < best[0]) best = [rel, u, fl];
    }
    if (best !== null) cands.push({ i, t: tt[i], rel: best[0], u: best[1], ball: p, forearm_px: best[2] });
  }
  if (!cands.length) return [];
  const eventsT = (ball.events || []).map((e) => e.t);
  const lim = technique === "cao_tay" ? 0.9 : 0.6;
  const near = [];
  for (const c of cands) {
    if (c.rel > lim) continue;
    const pts = img[c.i];
    const shY = (pts[L.L_SHOULDER][1] + pts[L.R_SHOULDER][1]) / 2;
    const hipY = (pts[L.L_HIP][1] + pts[L.R_HIP][1]) / 2;
    const torso = Math.max(1.0, Math.abs(hipY - shY));
    const by = c.ball.y, br = c.ball.r;
    // Bóng ở cùng khoảng cách tới camera với người: bán kính ≈ 0,21 lần chiều dài thân
    if (!(br / torso >= 0.11 && br / torso <= 0.40)) continue;
    const noseY = pts[L.NOSE][1];
    if (technique === "thap_tay" && by + br < noseY) continue;
    if (technique === "cao_tay" && by > shY) continue;
    // Dấu hiệu chuyền thật: bóng rơi xuống tới tay rồi bật lên lại
    const before = track.filter((p) => c.t - 0.6 <= p.t && p.t < c.t);
    const after = track.filter((p) => c.t < p.t && p.t <= c.t + 0.5);
    if (!before.length || !after.length) continue;
    const cameDown = Math.min(...before.map((p) => p.y)) < by - 1.0 * br;
    const wentUp = Math.min(...after.map((p) => p.y)) < by - 1.0 * br;
    if (!(cameDown && wentUp)) continue;
    near.push(c);
  }
  const contacts = [];
  for (const c of near.slice().sort((a, b) => a.rel - b.rel)) {
    if (contacts.some((o) => Math.abs(c.t - o.t) < 0.5)) continue;
    contacts.push({ ...c, has_reversal: eventsT.some((et) => Math.abs(c.t - et) <= 0.25) });
  }
  // Bổ sung: điểm bóng đổi chiều (rơi xuống → bật lên) ở sát tay nhưng khung hình đúng lúc chạm bị
  // mất (nhận diện bóng sót 1 khung, video 10–15 khung/giây) → trước đây mất cả lần chuyền.
  // Chỉ nhận khi bóng vẫn ở gần tay (≤ 2 lần ngưỡng thường) và đúng vùng cơ thể; độ tin cậy thấp hơn.
  for (const e of ball.events || []) {
    if (contacts.some((o) => Math.abs(e.t - o.t) < 0.5)) continue;
    const c = cands.find((x) => x.ball.k === e.k);
    if (!c || c.rel > 2 * lim) continue;
    const pts = img[c.i];
    const shY = (pts[L.L_SHOULDER][1] + pts[L.R_SHOULDER][1]) / 2;
    const hipY = (pts[L.L_HIP][1] + pts[L.R_HIP][1]) / 2;
    const torso = Math.max(1.0, Math.abs(hipY - shY));
    if (!(c.ball.r / torso >= 0.11 && c.ball.r / torso <= 0.40)) continue;
    if (technique === "thap_tay" && c.ball.y + c.ball.r < pts[L.NOSE][1]) continue;
    if (technique === "cao_tay" && c.ball.y > shY) continue;
    contacts.push({ ...c, has_reversal: true, from_event: true });
  }
  contacts.sort((a, b) => a.t - b.t);
  return contacts.map((c) => ({
    t: c.t, i: c.i, nguon: "bóng",
    do_tin_cay: round(Math.min(1.0, (c.ball.score ?? 0.5) * (c.has_reversal ? 1.0 : 0.7) * (c.from_event ? 0.8 : 1.0)), 2),
    ball: c.ball, u_forearm: c.u, rel_dist: round(c.rel, 3), co_doi_chieu: c.has_reversal, tu_diem_doi_chieu: Boolean(c.from_event),
  }));
}

/** Ước tính thời điểm tiếp xúc khi không có dữ liệu bóng. */
export function poseContacts(technique, tt, series) {
  const out = [];
  if (technique === "thap_tay") {
    const wa = series.wrist_above_shoulder.value;
    for (const i of peaks(wa, tt, 0.25, 0.8)) {
      const lo = searchsorted(tt, tt[i] - 0.6);
      const seg = wa.slice(lo, i + 1);
      let j = i;
      if (seg.length >= 3 && seg.some(isNum)) {
        const m = nanmean(seg);
        const v = gradient(seg.map((x) => (isNum(x) ? x : m)), tt.slice(lo, i + 1));
        j = lo + argmax(v);
      }
      out.push({ t: tt[j], i: j, nguon: "ước tính từ tư thế", do_tin_cay: 0.4 });
    }
  } else {
    const el = series.elbow_angle.value, wa = series.wrist_above_shoulder.value;
    for (const i of peaks(el.map((v) => -v), tt, 15, 0.8)) {
      if (isNum(wa[i]) && wa[i] > 0) out.push({ t: tt[i], i, nguon: "ước tính từ tư thế", do_tin_cay: 0.4 });
    }
  }
  return out;
}

function argext(v, tt, a, b, fn) {
  const idx = [];
  for (let i = 0; i < tt.length; i++) if (tt[i] >= a && tt[i] <= b && isNum(v[i])) idx.push(i);
  if (!idx.length) return null;
  const vals = idx.map((i) => v[i]);
  const j = idx[fn === "min" ? argmin(vals) : argmax(vals)];
  return [tt[j], v[j]];
}

export function segmentReps(technique, tt, series, contacts) {
  const reps = [];
  const knee = series.knee_angle.value, elbow = series.elbow_angle.value;
  const t0 = tt[0], tN = tt[tt.length - 1];
  contacts.forEach((c, n) => {
    const tc = c.t;
    const prevT = n > 0 ? contacts[n - 1].t : null;
    const nextT = n + 1 < contacts.length ? contacts[n + 1].t : null;
    let start = Math.max(t0, tc - 1.5, prevT !== null ? (prevT + tc) / 2 : -1e9);
    const end = Math.min(tN, tc + 1.0, nextT !== null ? (nextT + tc) / 2 : 1e9);
    const kmin = argext(knee, tt, start, tc + 0.1, "min");
    const extStart = kmin ? kmin[0] : tc - 0.3;
    if (extStart - start < 0.15) start = Math.max(t0, extStart - 0.5);
    const kmax = argext(knee, tt, extStart, end, "max");
    let forceEnd = Math.max(kmax ? kmax[0] : tc + 0.2, tc + 0.15);
    if (technique === "cao_tay") {
      const emax = argext(elbow, tt, tc, end, "max");
      if (emax) forceEnd = Math.max(forceEnd, emax[0]);
    }
    forceEnd = Math.min(forceEnd, end);
    // Lần chuyền không hoàn chỉnh: sát đầu video (không thấy giai đoạn chuẩn bị) hoặc sát cuối video
    // (không thấy thực hiện lực/kết thúc). Bộ đánh giá tự loại các lần này khỏi tổng hợp.
    const why = [];
    if (tc - t0 < 0.5) why.push("không thấy giai đoạn chuẩn bị – sát đầu video");
    if (tN - tc < 0.3) why.push("không thấy giai đoạn thực hiện lực – sát cuối video");
    reps.push({
      hoan_chinh: why.length === 0,
      ly_do_khong_hoan_chinh: why.join("; "),
      lan: n + 1,
      t_tiep_xuc: round(tc, 3),
      nguon_tiep_xuc: c.nguon,
      do_tin_cay_tiep_xuc: c.do_tin_cay,
      contact: c,
      giai_doan: {
        chuan_bi: [round(start, 3), round(Math.max(start + 0.1, Math.min(extStart, tc - 0.05)), 3)],
        tiep_xuc: [round(tc - 0.15, 3), round(tc + 0.15, 3)],
        thuc_hien_luc: [round(Math.min(extStart, tc - 0.05), 3), round(forceEnd, 3)],
        ket_thuc: [round(forceEnd, 3), round(Math.max(end, forceEnd + 0.1), 3)],
      },
      cua_so: [round(start, 3), round(end, 3)],
    });
  });
  return reps;
}

export function phaseAt(reps, t) {
  for (const r of reps) {
    for (const key of ["tiep_xuc", "chuan_bi", "thuc_hien_luc", "ket_thuc"]) {
      const [a, b] = r.giai_doan[key];
      if (a <= t && t <= b) return [key, r.lan];
    }
  }
  return [null, null];
}
