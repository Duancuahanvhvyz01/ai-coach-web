// Ghép vị trí bóng thành quỹ đạo, tách các đường bay và khớp parabol (chuyển từ core/ball.py).
// Gia tốc rơi quy đổi theo đường kính bóng (m/s²) dùng để KIỂM CHỨNG đúng là bóng
// đang bay tự do (g thật ≈ 9,8 m/s²). Không đủ điểm quỹ đạo thì các tiêu chí liên quan
// bóng ghi "Chưa đủ dữ liệu" – hệ thống không giả lập vị trí bóng.
import { median, mean, polyfit, polyval, round, deg } from "./stats.js";

export const BALL_DIAMETER_M = 0.21;

/** obs: [[t, [ứng viên {x,y,r,score,dnn}]], ...] theo thời gian. */
export function buildTracklets(obs, maxMissed = 4, seedThreshold = 0.55) {
  let active = [];
  const done = [];
  obs.forEach(([t, cands], k) => {
    const used = new Set();
    for (const tr of active.slice().sort((a, b) => b.pts.length - a.pts.length)) {
      const last = tr.pts[tr.pts.length - 1];
      const dt = t - last.t;
      let vx = 0, vy = 0;
      if (tr.pts.length >= 2) {
        const p = tr.pts[tr.pts.length - 2];
        vx = (last.x - p.x) / Math.max(1e-6, last.t - p.t);
        vy = (last.y - p.y) / Math.max(1e-6, last.t - p.t);
      }
      const px = last.x + vx * dt, py = last.y + vy * dt;
      const gate = 3.0 * last.r + 0.6 * Math.hypot(vx, vy) * dt + 4 * last.r * (tr.pts.length < 2 ? 1 : 0);
      let best = null, bd = null;
      cands.forEach((c, i) => {
        if (used.has(i)) return;
        const d = Math.hypot(c.x - px, c.y - py);
        if (d <= gate && Math.abs(Math.log(c.r / last.r)) < 0.7 && (bd === null || d < bd)) { best = i; bd = d; }
      });
      if (best !== null) {
        used.add(best);
        tr.pts.push({ t, k, ...cands[best] });
        tr.missed = 0;
      } else tr.missed += 1;
    }
    const still = [];
    for (const tr of active) (tr.missed > maxMissed ? done : still).push(tr);
    active = still;
    cands.forEach((c, i) => {
      if (!used.has(i) && c.score >= seedThreshold) active.push({ pts: [{ t, k, ...c }], missed: 0 });
    });
  });
  done.push(...active);
  const good = [];
  for (const tr of done) {
    const pts = tr.pts;
    if (pts.length < 3) continue;
    let path = 0;
    for (let i = 1; i < pts.length; i++) path += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    if (path < 3 * median(pts.map((p) => p.r))) continue; // vật tròn đứng yên, không phải bóng đang bay
    tr.score = mean(pts.map((p) => p.score)) * Math.min(1.0, pts.length / 8);
    good.push(tr);
  }
  return good;
}

/** Chọn tối đa một vị trí bóng cho mỗi khung hình (ưu tiên đoạn dài, điểm cao). */
export function mergeTracklets(tracklets) {
  const chosen = new Map();
  for (const tr of tracklets.slice().sort((a, b) => b.score - a.score)) {
    const ks = tr.pts.map((p) => p.k);
    const hit = ks.filter((k) => chosen.has(k)).length;
    if (hit && hit > ks.length * 0.3) continue;
    for (const p of tr.pts) if (!chosen.has(p.k)) chosen.set(p.k, p);
  }
  return [...chosen.keys()].sort((a, b) => a - b).map((k) => chosen.get(k));
}

function fitSegment(pts) {
  const t = pts.map((p) => p.t), x = pts.map((p) => p.x), y = pts.map((p) => p.y);
  const r = median(pts.map((p) => p.r));
  const tt = t.map((v) => v - t[0]);
  const ay = polyfit(tt, y, 2), ax = polyfit(tt, x, 1);
  let ssRes = 0, ssTot = 0;
  const my = mean(y), mx = mean(x);
  for (let i = 0; i < tt.length; i++) {
    ssRes += (y[i] - polyval(ay, tt[i])) ** 2 + (x[i] - polyval(ax, tt[i])) ** 2;
    ssTot += (y[i] - my) ** 2 + (x[i] - mx) ** 2;
  }
  ssTot += 1e-9;
  const r2 = 1 - ssRes / ssTot;
  const mPerPx = BALL_DIAMETER_M / (2 * r);
  const gEst = 2 * ay[0] * mPerPx; // m/s², dương = hướng xuống
  const vx0 = ax[0], vy0 = ay[1];
  // Gia tốc ngang (px/s²) – độ cong ngang của đường bóng, dùng làm chỉ số gián tiếp của độ xoáy
  const axq = pts.length >= 6 ? polyfit(tt, x, 2) : null;
  const vertexY = ay[0] > 1e-9 ? ay[2] - (ay[1] * ay[1]) / (4 * ay[0]) : Math.min(...y);
  return {
    t_start: t[0], t_end: t[t.length - 1], n_points: pts.length,
    r2: round(r2, 4), g_est: round(gEst, 2), launch_angle: round(deg(Math.atan2(-vy0, Math.abs(vx0) + 1e-9)), 1),
    vx0, vy0, radius_px: round(r, 1), apex_y: Math.min(...y), direction: vx0 > 0 ? "sang phải" : "sang trái",
    rmse_ball_diam: round(Math.sqrt(ssRes / pts.length) / (2 * r), 3),
    x0: round(ax[1], 1), y0: round(ay[2], 1), vertex_y: round(vertexY, 1), ax_px: axq ? round(2 * axq[0], 1) : null,
    m_per_px: round(mPerPx, 5),
  };
}

/** Tách quỹ đạo tại điểm bóng đổi chiều đột ngột từ đi xuống sang đi lên (va chạm). */
export function splitFlights(track, minPoints = 5) {
  if (track.length < minPoints) return [[], []];
  const events = [], flights = [];
  let segStart = 0;
  for (let i = 1; i < track.length - 1; i++) {
    const a = track[i - 1], b = track[i], c = track[i + 1];
    const dt1 = b.t - a.t, dt2 = c.t - b.t;
    if (dt1 <= 0 || dt2 <= 0) continue;
    const vy1 = (b.y - a.y) / dt1, vy2 = (c.y - b.y) / dt2;
    const thr = 2.0 * b.r; // px/s, tránh nhiễu khi bóng gần đỉnh quỹ đạo
    const gap = dt1 > 0.4 || dt2 > 0.4;
    if ((vy1 > thr && vy2 < -thr) || gap) {
      const seg = track.slice(segStart, i + 1);
      if (seg.length >= minPoints) flights.push(fitSegment(seg));
      if (!gap) events.push({ t: b.t, x: b.x, y: b.y, r: b.r, k: b.k });
      segStart = i;
    }
  }
  const seg = track.slice(segStart);
  if (seg.length >= minPoints) flights.push(fitSegment(seg));
  for (const f of flights) f.ballistic = f.g_est >= 4.0 && f.g_est <= 16.0 && f.r2 >= 0.8;
  return [flights, events];
}

export function summarizeBall(obs, nFrames, seedThreshold = 0.55, detectorName = "") {
  const track = mergeTracklets(buildTracklets(obs, 4, seedThreshold));
  const [flights, events] = splitFlights(track);
  const ballistic = flights.filter((f) => f.ballistic);
  const status = track.length >= 8 && ballistic.length ? "Đủ dữ liệu" : track.length >= 4 ? "Dữ liệu hạn chế" : "Chưa đủ dữ liệu";
  const r2 = (v) => (typeof v === "number" && !Number.isInteger(v) ? round(v, 2) : v);
  return {
    status, coverage: round(track.length / Math.max(1, nFrames), 3), n_points: track.length,
    track: track.map((p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, r2(v)]))),
    flights, events, n_ballistic: ballistic.length, detector: detectorName,
  };
}
