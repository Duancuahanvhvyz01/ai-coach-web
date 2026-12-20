// Vẽ khung xương AI, góc khớp, giai đoạn và quỹ đạo bóng lên video (chuyển từ core/render.py).
// Trên website, lớp vẽ được chồng lên video gốc khi phát; ảnh minh chứng và video xuất ra
// (MP4/WebM) được dựng từ cùng hàm vẽ này.
import { L, CONNECTIONS, TRACKED } from "./landmarks.js";
import { PHASE_NAMES, phaseAt } from "./phases.js";
import { isNum } from "./stats.js";

export const PHASE_COLORS = { chuan_bi: "#257de2", tiep_xuc: "#f47230", thuc_hien_luc: "#00b894", ket_thuc: "#787878" };
const GREEN = "#3cc83c", GRAY = "#aaaaaa", BALL = "#ffd700";
const TRACKED_IDX = Object.keys(TRACKED).map(Number);
const HAND_COLOR = "#ff4fa3";
// Các đoạn nối 21 điểm bàn tay (MediaPipe Hands)
const HAND_LINKS = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];
function drawHand(ctx, P, thick) {
  ctx.strokeStyle = HAND_COLOR; ctx.lineWidth = Math.max(1, thick - 1);
  for (const [a, b] of HAND_LINKS) { ctx.beginPath(); ctx.moveTo(P[a][0], P[a][1]); ctx.lineTo(P[b][0], P[b][1]); ctx.stroke(); }
  ctx.fillStyle = HAND_COLOR;
  for (const p of P) { ctx.beginPath(); ctx.arc(p[0], p[1], Math.max(1.5, thick * 0.6), 0, 2 * Math.PI); ctx.fill(); }
}

/** Chỉ số mẫu gần nhất (không vượt quá t + nửa bước). */
export function sampleAt(times, t) {
  if (!times.length) return -1;
  let lo = 0, hi = times.length - 1;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (times[m] <= t + 1e-6) lo = m; else hi = m - 1;
  }
  if (lo + 1 < times.length && Math.abs(times[lo + 1] - t) < Math.abs(times[lo] - t)) return lo + 1;
  return lo;
}

/** Dữ liệu dựng sẵn cho việc vẽ nhanh từng khung. */
export function prepareOverlay(raw, analysis) {
  const tid = analysis.track_id;
  const tr = raw.tracks[tid];
  const kToI = new Map(tr.k.map((k, i) => [k, i]));
  const others = Object.entries(raw.tracks).filter(([id]) => Number(id) !== tid)
    .map(([, o]) => new Map(o.k.map((k, i) => [k, o.img[i]])));
  const ballByK = new Map((raw.ball.track || []).map((p) => [p.k, p]));
  const contactK = new Map(analysis.reps.map((r) => [tr.k[r.contact.i], r.lan]));
  return { tid, tr, kToI, others, ballByK, contactK, raw, analysis };
}

function skeleton(ctx, pts, color, thick) {
  ctx.strokeStyle = color;
  ctx.lineWidth = thick;
  ctx.lineCap = "round";
  for (const [a, b] of CONNECTIONS) {
    if (pts[a][2] >= 0.5 && pts[b][2] >= 0.5) {
      ctx.beginPath(); ctx.moveTo(pts[a][0], pts[a][1]); ctx.lineTo(pts[b][0], pts[b][1]); ctx.stroke();
    }
  }
  for (const i of TRACKED_IDX) {
    if (pts[i][2] < 0.5) continue;
    ctx.fillStyle = "#fff";
    ctx.beginPath(); ctx.arc(pts[i][0], pts[i][1], thick + 3, 0, 2 * Math.PI); ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(pts[i][0], pts[i][1], thick + 1, 0, 2 * Math.PI); ctx.fill();
  }
}

/**
 * Vẽ lớp chú thích cho mẫu k lên ctx (hệ tọa độ = kích thước phân tích W×H).
 * opts.banner / opts.disclaimer: có vẽ dải tiêu đề và dòng lưu ý không.
 */
export function drawOverlay(ctx, prep, k, opts = {}) {
  const { raw, analysis, tr, kToI, others, ballByK, contactK, tid } = prep;
  const W = raw.W, H = raw.H;
  if (k < 0) return;
  const t = raw.times[k];
  for (const o of others) { const p = o.get(k); if (p) skeleton(ctx, p, GRAY, 2); }
  const i = kToI.get(k);
  const [phase, lan] = phaseAt(analysis.reps, t);
  const color = PHASE_COLORS[phase] || GREEN;
  const labels = [];
  const thick = Math.max(2, Math.round(H / 240));
  if (i !== undefined) {
    const pts = tr.img[i];
    skeleton(ctx, pts, color, thick);
    const hd = tr.hands ? tr.hands[i] : null;
    if (hd && opts.hands !== false) for (const side of ["L", "R"]) if (hd[side]) drawHand(ctx, hd[side], thick);
    for (const [name, idx] of [["knee_angle_L", L.L_KNEE], ["knee_angle_R", L.R_KNEE], ["elbow_angle_L", L.L_ELBOW], ["elbow_angle_R", L.R_ELBOW]]) {
      const v = analysis.series[name].value[i];
      if (isNum(v) && pts[idx][2] >= 0.5) labels.push([pts[idx][0] + 12, pts[idx][1] - 12, `${v.toFixed(0)}°`]);
    }
  }
  // Quỹ đạo bóng (12 mẫu gần nhất) và vị trí bóng hiện tại
  const trail = [];
  for (let q = Math.max(0, k - 12); q <= k; q++) { const b = ballByK.get(q); if (b) trail.push(b); }
  ctx.strokeStyle = BALL; ctx.lineWidth = Math.max(2, thick - 1);
  for (let j = 1; j < trail.length; j++) {
    if (trail[j].k - trail[j - 1].k <= 3) { ctx.beginPath(); ctx.moveTo(trail[j - 1].x, trail[j - 1].y); ctx.lineTo(trail[j].x, trail[j].y); ctx.stroke(); }
  }
  const b = ballByK.get(k);
  if (b) { ctx.lineWidth = thick; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 2 * Math.PI); ctx.stroke(); }
  const fs = Math.max(13, Math.round(H * 0.026)), fb = Math.max(16, Math.round(H * 0.035));
  ctx.font = `600 ${fs}px 'Be Vietnam Pro', 'Segoe UI', sans-serif`;
  ctx.textBaseline = "top";
  for (const [x, y, txt] of labels) {
    const w = ctx.measureText(txt).width;
    ctx.fillStyle = "#fff"; ctx.fillRect(x - 2, y - 2, w + 6, fs + 6);
    ctx.fillStyle = "#142850"; ctx.fillText(txt, x + 1, y);
  }
  if (opts.banner !== false) {
    let banner = `ID ${tid}  |  t = ${t.toFixed(2)} s`;
    if (phase) banner += `  |  Lần ${lan}: ${PHASE_NAMES[phase]}`;
    if (contactK.has(k)) banner += "  |  TIẾP XÚC BÓNG";
    ctx.font = `700 ${fb}px 'Be Vietnam Pro', 'Segoe UI', sans-serif`;
    const bw = ctx.measureText(banner).width + 24;
    ctx.fillStyle = phase ? color : "#0d3b66";
    ctx.fillRect(0, 0, bw, fb + 18);
    ctx.fillStyle = "#fff"; ctx.fillText(banner, 12, 9);
  }
  if (opts.disclaimer !== false) {
    ctx.font = `500 ${fs}px 'Be Vietnam Pro', 'Segoe UI', sans-serif`;
    const txt = "Số đo trên hình là góc 2D/ước lượng 3D từ một camera – chỉ mang tính tham khảo";
    ctx.lineWidth = 3; ctx.strokeStyle = "#000"; ctx.strokeText(txt, 12, H - fs - 10);
    ctx.fillStyle = "#fff"; ctx.fillText(txt, 12, H - fs - 10);
  }
}

/** Chọn lần chuyền tiêu biểu (có bóng, nhiều số đo hợp lệ) và thời điểm 4 ảnh minh chứng. */
export function keyframeTimes(analysis) {
  const reps = analysis.reps;
  if (!reps.length) return {};
  const nValid = (r) => Object.values(r.so_do || {}).filter((m) => m.value !== null && m.conf >= 0.5).length;
  const best = reps.reduce((a, r) => {
    const ka = [a.nguon_tiep_xuc === "bóng", nValid(a), a.do_tin_cay_tiep_xuc];
    const kr = [r.nguon_tiep_xuc === "bóng", nValid(r), r.do_tin_cay_tiep_xuc];
    for (let q = 0; q < 3; q++) { if (kr[q] > ka[q]) return r; if (kr[q] < ka[q]) return a; }
    return a;
  });
  const g = best.giai_doan;
  return { chuan_bi: (g.chuan_bi[0] + g.chuan_bi[1]) / 2, tiep_xuc: best.t_tiep_xuc, thuc_hien_luc: g.thuc_hien_luc[1], ket_thuc: (g.ket_thuc[0] + g.ket_thuc[1]) / 2 };
}

/** Dựng 4 ảnh minh chứng (JPEG dataURL) từ video gốc + lớp chú thích. */
export async function renderKeyframes(reader, raw, analysis) {
  const prep = prepareOverlay(raw, analysis);
  const want = keyframeTimes(analysis);
  const c = document.createElement("canvas");
  c.width = raw.W; c.height = raw.H;
  const ctx = c.getContext("2d");
  const out = {};
  for (const [key, tw] of Object.entries(want)) {
    const k = sampleAt(raw.times, tw);
    const t = raw.times[k];
    await reader.seek(t);
    ctx.drawImage(reader.video, 0, 0, raw.W, raw.H);
    drawOverlay(ctx, prep, k);
    out[key] = { img: c.toDataURL("image/jpeg", 0.88), t: Math.round(t * 100) / 100 };
  }
  return out;
}

/** Thời điểm minh họa cho một lỗi: theo giai đoạn của phép đo trong lần chuyền sai nhiều nhất. */
export function errorFrameTime(rep, giaiDoan) {
  const g = rep.giai_doan, tc = rep.t_tiep_xuc;
  if (giaiDoan === "chuan_bi") return (g.chuan_bi[0] + g.chuan_bi[1]) / 2;
  if (giaiDoan === "thuc_hien_luc") return (tc + g.thuc_hien_luc[1]) / 2;
  if (giaiDoan === "sau_tiep_xuc") return tc + 0.25;
  return tc;
}

/**
 * Ảnh minh chứng LỖI (phần E): mỗi lỗi một khung hình của lần chuyền sai nhiều nhất, có khung xương, góc khớp,
 * bàn tay và dòng chú thích số đo. items: [{ma, ten, lan, t, chu_thich}]. Trả [{...item, img, t}].
 */
export async function renderErrorFrames(reader, raw, analysis, items) {
  const prep = prepareOverlay(raw, analysis);
  const c = document.createElement("canvas");
  c.width = raw.W; c.height = raw.H;
  const ctx = c.getContext("2d");
  const out = [];
  for (const it of items) {
    const k = sampleAt(raw.times, it.t);
    const t = raw.times[k];
    await reader.seek(t);
    ctx.drawImage(reader.video, 0, 0, raw.W, raw.H);
    drawOverlay(ctx, prep, k, { disclaimer: false });
    const fs = Math.max(14, Math.round(raw.H * 0.03));
    ctx.font = `600 ${fs}px 'Be Vietnam Pro', 'Segoe UI', sans-serif`;
    const words = String(it.chu_thich).split(" ");
    const lines = [];
    let cur = "";
    for (const w of words) { const nx = cur ? cur + " " + w : w; if (ctx.measureText(nx).width > raw.W - 28 && cur) { lines.push(cur); cur = w; } else cur = nx; }
    if (cur) lines.push(cur);
    const bh = lines.length * (fs + 6) + 14;
    ctx.fillStyle = "rgba(198,40,40,0.88)";
    ctx.fillRect(0, raw.H - bh, raw.W, bh);
    ctx.fillStyle = "#fff"; ctx.textBaseline = "top";
    lines.forEach((ln, j) => ctx.fillText(ln, 14, raw.H - bh + 8 + j * (fs + 6)));
    out.push({ ...it, img: c.toDataURL("image/jpeg", 0.85), t: Math.round(t * 100) / 100 });
  }
  return out;
}

/** Xuất video có khung xương (ghi lại canvas khi phát video). Trả về {blob, ext}. */
export async function exportAnnotatedVideo(blob, raw, analysis, onProgress = () => {}, signal = {}) {
  const prep = prepareOverlay(raw, analysis);
  const url = URL.createObjectURL(blob);
  const v = document.createElement("video");
  v.muted = true; v.playsInline = true; v.src = url;
  await new Promise((res, rej) => { v.onloadeddata = res; v.onerror = () => rej(new Error("Không mở được video gốc.")); });
  const c = document.createElement("canvas");
  c.width = raw.W; c.height = raw.H;
  const ctx = c.getContext("2d");
  const types = ["video/mp4;codecs=avc1.42E01E", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
  const mime = types.find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m));
  if (!mime) throw new Error("Trình duyệt này không hỗ trợ ghi video (MediaRecorder).");
  const rec = new MediaRecorder(c.captureStream(30), { mimeType: mime, videoBitsPerSecond: 5e6 });
  const chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise((res) => { rec.onstop = res; });
  const endT = raw.times.length ? raw.times[raw.times.length - 1] + 0.2 : v.duration;
  const draw = () => {
    ctx.drawImage(v, 0, 0, raw.W, raw.H);
    drawOverlay(ctx, prep, sampleAt(raw.times, v.currentTime));
    onProgress(Math.min(1, v.currentTime / endT));
  };
  rec.start(500);
  await v.play();
  await new Promise((res) => {
    const tick = () => {
      if (signal.cancelled || v.ended || v.currentTime >= endT) { v.pause(); res(); return; }
      draw();
      if ("requestVideoFrameCallback" in v) v.requestVideoFrameCallback(tick); else requestAnimationFrame(tick);
    };
    tick();
  });
  rec.stop();
  await stopped;
  URL.revokeObjectURL(url);
  return { blob: new Blob(chunks, { type: mime.split(";")[0] }), ext: mime.startsWith("video/mp4") ? "mp4" : "webm" };
}
