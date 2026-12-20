// Phép đo bổ sung (phiên bản đánh giá 3): các nội dung trước đây chỉ giáo viên quan sát được, nay AI
// đo trực tiếp hoặc GIÁN TIẾP từ bàn tay (MediaPipe Hand Landmarker), khung xương và quỹ đạo bóng.
//
// Nguyên tắc:
//  - Mỗi phép đo trả {value, conf, note, gian_tiep, nguon}. Không đo được → value = null (không bịa số).
//  - Phép đo gián tiếp (chỉ số thay thế) luôn bị giảm độ tin cậy và ghi rõ hạn chế trong "note".
//  - Độ tin cậy phụ thuộc góc quay: nội dung nhìn rõ ở góc nghiêng (hướng bóng, mặt phẳng tay…) bị hạ
//    tin cậy khi quay chính diện, và ngược lại (hình bàn tay, độ lệch ngang…).
//  - Điểm ngón tay của mô hình khung xương (pose 17–22) chỉ là phương án dự phòng: tin cậy × 0,6, nên
//    không bao giờ đủ để kết luận "Chưa đạt" (ngưỡng tin cậy kết luận Chưa đạt là 0,6).
import { L } from "./landmarks.js";
import { isNum, median, round, deg } from "./stats.js";

const POSE_FALLBACK = 0.6;
const H = { WRIST: 0, THUMB_MCP: 2, THUMB_TIP: 4, INDEX_MCP: 5, INDEX_TIP: 8, MIDDLE_MCP: 9, RING_MCP: 13, PINKY_MCP: 17, PINKY_TIP: 20 };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const len = (v) => Math.hypot(v[0], v[1]);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
/** Góc (độ, 0–180) giữa hai vectơ 2D. */
function angleBetween(u, v) {
  const n = len(u) * len(v);
  if (n < 1e-9) return null;
  return deg(Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / n))));
}
const absDiffDeg = (a, b) => { let d = Math.abs(a - b) % 360; if (d > 180) d = 360 - d; return d; };
const missing = (note) => ({ value: null, conf: 0, note, gian_tiep: true });
const put = (value, conf, note, nguon, extra = {}) => ({ value: value === null ? null : round(value, 3), conf: round(Math.max(0, Math.min(1, conf)), 3), note, gian_tiep: true, nguon, ...extra });

function windowIdx(tt, a, b) { const out = []; for (let i = 0; i < tt.length; i++) if (tt[i] >= a && tt[i] <= b) out.push(i); return out; }

/** Hệ số tin cậy theo góc quay: "front" = nội dung cần nhìn chính diện/sau lưng, "side" = cần nhìn nghiêng. */
function viewFactor(yaw, need) {
  const y = isNum(yaw) ? yaw : 45;
  const lin = (a, fa, b, fb) => (y <= a ? fa : y >= b ? fb : fa + ((fb - fa) * (y - a)) / (b - a));
  if (need === "front") return lin(30, 1, 80, 0.5);
  if (need === "front_strict") return lin(20, 1, 40, 0); // độ lệch ngang: góc chéo trộn lẫn chiều trước–sau
  return lin(20, 0.45, 55, 1);
}

/**
 * Bàn tay ở khung i: ưu tiên Hand Landmarker (21 điểm), không có thì dùng điểm ngón của pose.
 * Trả {L, R} với mỗi tay {wrist, palm, thumbDir, thumbTip, indexTip, spread, size, conf, src} hoặc null.
 */
function handsAt(hands, img, i) {
  const out = { L: null, R: null };
  const h = hands ? hands[i] : null;
  const pts = img[i];
  for (const side of ["L", "R"]) {
    const P = h ? h[side] : null;
    if (P) {
      const size = dist(P[H.WRIST], P[H.MIDDLE_MCP]);
      if (size < 2) continue;
      const palm = [H.WRIST, H.INDEX_MCP, H.MIDDLE_MCP, H.RING_MCP, H.PINKY_MCP].map((j) => P[j]);
      out[side] = { wrist: P[H.WRIST], palm: [palm.reduce((s, p) => s + p[0], 0) / 5, palm.reduce((s, p) => s + p[1], 0) / 5],
        thumbDir: sub(P[H.THUMB_TIP], P[H.THUMB_MCP]), thumbTip: P[H.THUMB_TIP], indexTip: P[H.INDEX_TIP],
        spread: angleBetween(sub(P[H.INDEX_TIP], P[H.INDEX_MCP]), sub(P[H.PINKY_TIP], P[H.PINKY_MCP])),
        size, conf: h["s" + side] ?? 0.5, src: "MediaPipe Hands" };
      continue;
    }
    // Dự phòng: pose 15/16 cổ tay, 17/18 ngón út, 19/20 ngón trỏ, 21/22 ngón cái
    const [w, pk, ix, th] = side === "L" ? [L.L_WRIST, 17, 19, 21] : [L.R_WRIST, 18, 20, 22];
    const vis = Math.min(pts[w][2], pts[ix][2], pts[th][2], pts[pk][2]);
    if (vis < 0.5) continue;
    const size = dist(pts[w], pts[ix]);
    if (size < 2) continue;
    out[side] = { wrist: pts[w], palm: mid(pts[w], pts[ix]), thumbDir: sub(pts[th], pts[w]), thumbTip: pts[th], indexTip: pts[ix],
      spread: angleBetween(sub(pts[ix], pts[w]), sub(pts[pk], pts[w])), size, conf: vis * POSE_FALLBACK, src: "điểm ngón tay của khung xương" };
  }
  return out;
}

/** Gom một chỉ số theo các khung trong cửa sổ: trung vị giá trị, trung vị tin cậy, nguồn chủ đạo. */
function collect(idx, fn, need = 3) {
  const vals = [], confs = [], srcs = {};
  for (const i of idx) {
    const r = fn(i);
    if (!r || !isNum(r[0])) continue;
    vals.push(r[0]); confs.push(r[1]); srcs[r[2]] = (srcs[r[2]] || 0) + 1;
  }
  if (!vals.length) return null;
  const src = Object.keys(srcs).sort((a, b) => srcs[b] - srcs[a])[0];
  return { value: median(vals), conf: median(confs) * Math.min(1, vals.length / need), n: vals.length, src };
}

/** Phép đo bàn tay, đầu, chân và quỹ đạo bóng cho một lần chuyền; ghi vào out (rep.so_do). */
export function extraMeasures(out, rep, ctx) {
  const { technique, tt, img, hands, refs, ball, kIdx, params } = ctx;
  const tc = rep.t_tiep_xuc, g = rep.giai_doan;
  const yawAt = (i) => refs.yaw[i];
  const ballByK = new Map((ball.track || []).map((p) => [p.k, p]));
  const shoulderW = (i) => dist(img[i][L.L_SHOULDER], img[i][L.R_SHOULDER]);
  const torso = (i) => dist(mid(img[i][L.L_SHOULDER], img[i][L.R_SHOULDER]), mid(img[i][L.L_HIP], img[i][L.R_HIP]));
  const hipMid = (i) => mid(img[i][L.L_HIP], img[i][L.R_HIP]);
  const recv = windowIdx(tt, tc - (technique === "cao_tay" ? 0.3 : 0.25), tc + 0.05);
  const handSrcNote = (src) => (src === "MediaPipe Hands" ? "MediaPipe Hands (21 điểm bàn tay)" : "điểm ngón tay của khung xương (dự phòng, tin cậy thấp)");

  // ---- Hình bàn tay
  if (technique === "thap_tay") {
    const gap = collect(recv, (i) => {
      const hh = handsAt(hands, img, i);
      if (!hh.L || !hh.R) return null;
      return [dist(hh.L.palm, hh.R.palm) / ((hh.L.size + hh.R.size) / 2), Math.min(hh.L.conf, hh.R.conf) * viewFactor(yawAt(i), "front"), hh.L.src];
    });
    out.hands_join_gap = gap ? put(gap.value, gap.conf, `Khoảng cách hai lòng bàn tay quanh lúc chạm bóng (${gap.n} khung, nguồn ${handSrcNote(gap.src)}). Hai bàn tay đặt chồng thì gần 0`, gap.src)
      : missing("Không nhận diện được đủ hai bàn tay quanh thời điểm chạm bóng");
    const par = collect(recv, (i) => {
      const hh = handsAt(hands, img, i);
      if (!hh.L || !hh.R) return null;
      const a = angleBetween(hh.L.thumbDir, hh.R.thumbDir);
      return [a, Math.min(hh.L.conf, hh.R.conf) * viewFactor(yawAt(i), "front") * (hh.L.src === "MediaPipe Hands" ? 1 : 0.8), hh.L.src];
    });
    out.thumbs_parallel_deg = par ? put(par.value, par.conf, `Góc giữa hai ngón cái (${par.n} khung, ${handSrcNote(par.src)}); song song thì gần 0°`, par.src)
      : missing("Không nhận diện được hai ngón cái");
  } else {
    const tri = collect(recv, (i) => {
      const hh = handsAt(hands, img, i);
      if (!hh.L || !hh.R) return null;
      const s = (hh.L.size + hh.R.size) / 2;
      return [Math.max(dist(hh.L.thumbTip, hh.R.thumbTip), dist(hh.L.indexTip, hh.R.indexTip)) / s,
        Math.min(hh.L.conf, hh.R.conf) * viewFactor(yawAt(i), "front"), hh.L.src];
    });
    out.hand_triangle_gap = tri ? put(tri.value, tri.conf, `Khoảng hở lớn nhất giữa hai đầu ngón cái / hai đầu ngón trỏ khi đón bóng (${tri.n} khung, ${handSrcNote(tri.src)}). Tạo tam giác thì các đầu ngón ở gần nhau`, tri.src)
      : missing("Không nhận diện được đủ hai bàn tay khi đón bóng");
    const spr = collect(recv, (i) => {
      const hh = handsAt(hands, img, i);
      const hs = [hh.L, hh.R].filter((x) => x && isNum(x.spread));
      if (!hs.length) return null;
      return [hs.reduce((s, x) => s + x.spread, 0) / hs.length, Math.min(...hs.map((x) => x.conf)) * 0.85 * viewFactor(yawAt(i), "front"), hs[0].src];
    });
    out.finger_spread_deg = spr ? put(spr.value, spr.conf, `Góc xòe giữa ngón trỏ và ngón út (${spr.n} khung, ${handSrcNote(spr.src)}); ước lượng trên hình chiếu 2D`, spr.src)
      : missing("Không nhận diện được ngón tay khi đón bóng");
  }

  // ---- Đầu hướng về bóng (gián tiếp cho "mắt quan sát bóng")
  {
    const idx = windowIdx(tt, tc - 0.6, tc - 0.08);
    const r = collect(idx, (i) => {
      const b = ballByK.get(kIdx[i]);
      const p = img[i];
      const vis = Math.min(p[L.NOSE][2], Math.max(p[L.L_EAR][2], p[L.R_EAR][2]));
      if (!b || vis < 0.5) return null;
      const ears = [p[L.L_EAR], p[L.R_EAR]].filter((e) => e[2] >= 0.5);
      const ear = ears.length === 2 ? mid(ears[0], ears[1]) : ears[0];
      const face = sub(p[L.NOSE], ear);
      if (len(face) < 0.12 * Math.max(shoulderW(i), torso(i) * 0.5, 1)) return null; // nhìn thẳng vào camera: không xác định được hướng đầu
      const a = angleBetween(face, sub([b.x, b.y], p[L.NOSE]));
      return [a, vis * (b.score ?? 0.6) * viewFactor(yawAt(i), "side") * 0.85, "tư thế + bóng"];
    });
    out.head_ball_angle_deg = r ? put(r.value, r.conf, `Góc giữa hướng mặt (tai → mũi) và hướng tới bóng trước khi chạm bóng (${r.n} khung). Chỉ số gián tiếp: AI không thấy được con ngươi mắt`, r.src)
      : missing("Không thấy bóng trước lúc chạm, hoặc không xác định được hướng mặt (quay thẳng mặt vào camera)");
  }

  // ---- Vị trí đón bóng so với thân người (gián tiếp cho "chủ động di chuyển đến điểm rơi")
  {
    const idx = windowIdx(tt, tc - 0.08, tc + 0.08);
    const lat = collect(idx, (i) => {
      const b = ballByK.get(kIdx[i]);
      const p = img[i];
      if (!b || Math.min(p[L.L_HIP][2], p[L.R_HIP][2], p[L.L_SHOULDER][2], p[L.R_SHOULDER][2]) < 0.5) return null;
      const f = viewFactor(yawAt(i), "front_strict");
      if (f <= 0) return null;
      return [Math.abs(b.x - hipMid(i)[0]) / Math.max(shoulderW(i), 1), (b.score ?? 0.6) * f * 0.9, "tư thế + bóng"];
    }, 2);
    out.ball_lateral_body = lat ? put(lat.value, lat.conf, `Độ lệch ngang của bóng so với giữa thân lúc chạm bóng (${lat.n} khung). Người đã di chuyển đến điểm rơi thì bóng ở trước giữa thân`, lat.src)
      : missing("Chỉ đo được khi quay chính diện hoặc sau lưng và thấy bóng lúc chạm");
    const fwd = collect(idx, (i) => {
      const b = ballByK.get(kIdx[i]);
      const p = img[i];
      if (!b || Math.min(p[L.L_HIP][2], p[L.R_HIP][2], p[L.L_SHOULDER][2], p[L.R_SHOULDER][2]) < 0.5) return null;
      return [(refs.facing * (b.x - hipMid(i)[0])) / Math.max(torso(i), 1), (b.score ?? 0.6) * viewFactor(yawAt(i), "side") * 0.9, "tư thế + bóng"];
    }, 2);
    out.ball_forward_body = fwd ? put(fwd.value, fwd.conf, `Khoảng bóng ở phía trước hông lúc chạm bóng, tính theo chiều dài thân (${fwd.n} khung)`, fwd.src)
      : missing("Không thấy bóng tại thời điểm chạm");
  }

  // ---- Bàn chân linh hoạt (cao tay): biên độ điều chỉnh bàn chân trước khi chạm bóng
  if (technique === "cao_tay") {
    const idx = windowIdx(tt, rep.cua_so[0], tc);
    const xs = [], ys = [], vs = [], legs = [];
    for (const i of idx) {
      const p = img[i];
      const v = Math.min(p[L.L_ANKLE][2], p[L.R_ANKLE][2]);
      if (v < 0.5) continue;
      const a = mid(p[L.L_ANKLE], p[L.R_ANKLE]);
      xs.push(a[0]); ys.push(a[1]); vs.push(v);
      legs.push(dist(hipMid(i), a));
    }
    if (xs.length >= 6) {
      // lọc trung vị 5 điểm để không tính rung điểm khớp là chuyển động bàn chân
      const sm = (a) => a.map((_, j) => median(a.slice(Math.max(0, j - 2), j + 3)));
      const sx = sm(xs), sy = sm(ys);
      const span = (a) => { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(0.9 * (s.length - 1))] - s[Math.floor(0.1 * (s.length - 1))]; };
      const v = Math.hypot(span(sx), span(sy)) / Math.max(median(legs), 1);
      out.feet_activity = put(v, median(vs) * 0.75 * Math.min(1, xs.length / 8), `Biên độ điều chỉnh vị trí bàn chân trong ${xs.length} khung trước khi chạm bóng (theo chiều dài chân). Chỉ số gián tiếp, không đo được kiễng gót`, "tư thế");
    } else out.feet_activity = missing("Không thấy rõ cổ chân trước khi chạm bóng");
  }

  // ---- Bóng chạm ngón tay hay lòng bàn tay (cao tay): xét khung bóng gần bàn tay nhất (thời điểm chạm)
  if (technique === "cao_tay") {
    const idx = windowIdx(tt, tc - 0.15, tc + 0.1);
    const cand = [];
    for (const i of idx) {
      const b = ballByK.get(kIdx[i]);
      if (!b) continue;
      const hh = handsAt(hands, img, i);
      const hs = [hh.L, hh.R].filter(Boolean);
      if (!hs.length) continue;
      cand.push({ gap: Math.min(...hs.map((x) => (dist(x.palm, [b.x, b.y]) - b.r) / x.size)),
        conf: Math.min(...hs.map((x) => x.conf)) * (b.score ?? 0.6) * 0.85, src: hs[0].src, t: tt[i] });
    }
    if (cand.length) {
      const best = cand.reduce((a, b) => (b.gap < a.gap ? b : a));
      out.palm_ball_gap = put(best.gap, median(cand.map((c) => c.conf)) * Math.min(1, cand.length / 2),
        `Khoảng cách nhỏ nhất từ lòng bàn tay đến mặt bóng quanh lúc chạm (khung ${best.t.toFixed(2)} s), theo cỡ bàn tay; nguồn ${handSrcNote(best.src)}. Bóng chạm phần chai ngón tay thì lòng bàn tay còn cách bóng; ước lượng 2D`, best.src);
    } else out.palm_ball_gap = missing("Không thấy đồng thời bóng và bàn tay lúc chạm bóng");
  }

  // ---- Quỹ đạo bóng sau tiếp xúc
  const fl = (ball.flights || []).find((f) => tc - 0.2 <= f.t_start && f.t_start <= tc + 0.35);
  rep.flight = fl || null;
  const noFlight = "Không theo dõi được đường bay của bóng sau lần chạm này";
  if (!fl) {
    for (const k of ["ball_launch_dir_deg", "ball_apex_height_m", "platform_ball_angle_deg", "arm_swing_ball_angle_deg", "ball_spin_proxy"]) out[k] = missing(noFlight);
    return;
  }
  const iC = windowIdx(tt, tc - 0.05, tc + 0.05)[0] ?? windowIdx(tt, tc - 0.15, tc + 0.15)[0];
  const yawC = iC !== undefined ? yawAt(iC) : null;
  const gOk = fl.g_est >= 6 && fl.g_est <= 14 ? 1 : fl.g_est >= 4 && fl.g_est <= 16 ? 0.6 : 0.3;
  const npt = Math.min(1, fl.n_points / 8);
  const base = npt * gOk * (rep.nguon_tiep_xuc === "bóng" ? 1 : 0.85);
  const vel = [fl.vx0, fl.vy0]; // px/s, y hướng xuống
  const fwdUp = [refs.facing * fl.vx0, -fl.vy0];
  out.ball_launch_dir_deg = put(deg(Math.atan2(fwdUp[1], fwdUp[0])), base * viewFactor(yawC, "side") * 0.9,
    `Hướng bóng bay ra so với phía trước người tập (0° = ngang về trước, 90° = thẳng đứng, > 90° = bay ngược ra sau); ${fl.n_points} điểm quỹ đạo`, "bóng");
  {
    const p = iC !== undefined ? img[iC] : null;
    const footVis = p ? Math.max(p[L.L_ANKLE][2], p[L.R_ANKLE][2], p[L.L_HEEL][2], p[L.R_HEEL][2]) : 0;
    if (p && footVis >= 0.5 && fl.m_per_px) {
      const floorY = Math.max(...[L.L_ANKLE, L.R_ANKLE, L.L_HEEL, L.R_HEEL, L.L_FOOT, L.R_FOOT].filter((j) => p[j][2] >= 0.5).map((j) => p[j][1]));
      const h = (floorY - fl.vertex_y) * fl.m_per_px;
      out.ball_apex_height_m = put(h, base * Math.min(1, footVis) * 0.8,
        `Độ cao đỉnh đường bóng so với mặt sân, quy đổi theo đường kính bóng (giả định bóng và người cách camera như nhau)${fl.vertex_y < 0 ? "; đỉnh nằm ngoài khung hình – ngoại suy từ parabol" : ""}`, "bóng + tư thế");
    } else out.ball_apex_height_m = missing("Không thấy bàn chân (mặt sân) để quy đổi độ cao đường bóng");
  }
  if (technique === "thap_tay" && iC !== undefined) {
    const p = img[iC];
    const ok = Math.min(p[L.L_WRIST][2], p[L.L_ELBOW][2], p[L.R_WRIST][2], p[L.R_ELBOW][2]) >= 0.5;
    if (ok) {
      const d = sub(mid(p[L.L_WRIST], p[L.R_WRIST]), mid(p[L.L_ELBOW], p[L.R_ELBOW]));
      let nrm = [-d[1], d[0]];
      if (nrm[1] > 0) nrm = [-nrm[0], -nrm[1]]; // pháp tuyến hướng lên của mặt phẳng cẳng tay
      out.platform_ball_angle_deg = put(angleBetween(nrm, vel), base * viewFactor(yawC, "side") * 0.85,
        "Góc giữa hướng mặt phẳng hai cẳng tay (pháp tuyến) và hướng bóng bay ra; nhỏ = mặt phẳng tay hướng về phía bóng đi", "bóng + tư thế");
    } else out.platform_ball_angle_deg = missing("Không thấy rõ hai cẳng tay lúc chạm bóng");
  } else if (technique === "thap_tay") out.platform_ball_angle_deg = missing("Không xác định được khung hình chạm bóng");
  {
    const idx = windowIdx(tt, tc - 0.15, tc + 0.12);
    const pts = idx.map((i) => [i, img[i]]).filter(([, p]) => Math.min(p[L.L_WRIST][2], p[L.R_WRIST][2]) >= 0.5);
    if (pts.length >= 3) {
      const a = mid(pts[0][1][L.L_WRIST], pts[0][1][L.R_WRIST]), b = mid(pts[pts.length - 1][1][L.L_WRIST], pts[pts.length - 1][1][L.R_WRIST]);
      const sw = sub(b, a);
      const moved = len(sw) / Math.max(torso(pts[0][0]), 1);
      out.arm_swing_ball_angle_deg = moved < 0.05 ? missing("Hai tay gần như không di chuyển quanh lúc chạm bóng – không xác định được hướng vung tay")
        : put(angleBetween(sw, vel), base * viewFactor(yawC, "side") * 0.8, "Góc giữa hướng di chuyển của hai cổ tay (0,15 s trước → 0,12 s sau chạm) và hướng bóng bay ra", "bóng + tư thế");
    } else out.arm_swing_ball_angle_deg = missing("Không thấy rõ hai cổ tay quanh lúc chạm bóng");
  }
  if (fl.ax_px !== null && fl.ax_px !== undefined && fl.n_points >= 6 && fl.m_per_px) {
    out.ball_spin_proxy = put(Math.abs(fl.ax_px * fl.m_per_px) / 9.8, base * 0.65,
      "Độ cong ngang của đường bóng (gia tốc ngang / g). Bóng xoáy mạnh bị lực Magnus làm cong đường bay; chỉ số gián tiếp – video thường không đo được trực tiếp số vòng xoáy", "bóng");
  } else out.ball_spin_proxy = missing("Quỹ đạo bóng quá ngắn để ước lượng độ cong (cần ≥ 6 điểm)");
}

/**
 * Phép đo cần cả video: độ lệch hướng bóng so với hướng chuyền chủ đạo, số lần bóng đến đúng khu vực.
 * Một camera không biết vị trí mục tiêu: hướng tham chiếu = trung vị hướng bay của các lần chuyền
 * (giả định học sinh chuyền về một mục tiêu cố định) – ghi rõ là ước lượng.
 */
export function videoMeasures(reps, ctx, comps) {
  const { refs, tt, technique } = ctx;
  const heads = reps.map((r) => (r.flight ? deg(Math.atan2(-r.flight.vy0, r.flight.vx0)) : null));
  const valid = heads.filter(isNum);
  const ref = valid.length >= 2 ? median(valid) : null;
  const tolDev = comps.dev ?? 15;
  reps.forEach((rep, j) => {
    const out = rep.so_do;
    const fl = rep.flight;
    if (!fl) { out.ball_dir_deviation_deg = missing("Không theo dõi được đường bay của bóng sau lần chạm này"); }
    else if (ref === null) { out.ball_dir_deviation_deg = missing("Cần ít nhất 2 lần chuyền có đường bay bóng để xác định hướng chuyền chủ đạo"); }
    else {
      const iC = windowIdx(tt, rep.t_tiep_xuc - 0.1, rep.t_tiep_xuc + 0.1)[0];
      const npt = Math.min(1, fl.n_points / 8);
      out.ball_dir_deviation_deg = put(absDiffDeg(heads[j], ref), npt * viewFactor(iC !== undefined ? refs.yaw[iC] : null, "front") * 0.85 * Math.min(1, valid.length / 3),
        `Lệch so với hướng chuyền chủ đạo của video (${ref.toFixed(0)}° trên hình, từ ${valid.length} đường bay). Một camera chỉ đo được độ lệch trên mặt phẳng hình ảnh`, "bóng");
    }
    if (technique !== "thap_tay") return;
    // Bóng đến đúng khu vực mục tiêu: đúng hướng chủ đạo (≤ ngưỡng lệch) + bay về phía trước + đủ độ cao (nếu đo được)
    const dev = out.ball_dir_deviation_deg, dir = out.ball_launch_dir_deg, hgt = out.ball_apex_height_m;
    if (!fl || dev.value === null) { out.hits_target = missing("Không đủ dữ liệu đường bay để xác định bóng có đến khu vực mục tiêu"); return; }
    const parts = [], confs = [dev.conf];
    let ok = dev.value <= tolDev;
    parts.push(`lệch hướng ${dev.value.toFixed(0)}°`);
    if (dir && dir.value !== null && dir.conf >= 0.5) { ok = ok && dir.value >= (comps.dirLo ?? 20) && dir.value <= (comps.dirHi ?? 88); parts.push(`hướng bay ${dir.value.toFixed(0)}°`); confs.push(dir.conf); }
    if (hgt && hgt.value !== null && hgt.conf >= 0.5) { ok = ok && hgt.value >= (comps.net ?? 2.24); parts.push(`đỉnh ${hgt.value.toFixed(2)} m`); confs.push(hgt.conf); }
    out.hits_target = put(ok ? 1 : 0, Math.max(...confs) * 0.9, `Ước lượng bóng đến đúng khu vực (${parts.join(", ")}). AI không thấy ô mục tiêu – dựa trên hướng chuyền chủ đạo và độ cao đường bóng`, "bóng");
  });
}
