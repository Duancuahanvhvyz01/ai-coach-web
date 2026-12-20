// Quy trình xử lý video trong trình duyệt: lấy mẫu khung hình → pose + ID → ứng viên bóng.
// Chỉ lưu tọa độ điểm khớp (33 × 3 số mỗi người mỗi khung), không giữ ảnh, nên bộ nhớ
// không tăng theo độ dài video. Khung hình được lấy bằng cách tua video tới từng thời điểm.
import { L } from "./landmarks.js";
import { createLandmarker, createHandLandmarker, detectHands, detect, PersonTracker } from "./pose.js";
import { BallDetector } from "./balldetect.js";
import { summarizeBall } from "./balltrack.js";
import { median } from "./stats.js";

export class Cancelled extends Error {}
export class VideoError extends Error {}

const MAX_SIDE = 1280;

/** Đọc thông tin video (thời lượng, kích thước, ước lượng fps) – tương đương ffprobe. */
export async function probeVideo(file) {
  const url = URL.createObjectURL(file);
  const v = document.createElement("video");
  v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = url;
  try {
    await new Promise((res, rej) => {
      v.onloadedmetadata = res;
      v.onerror = () => rej(new VideoError("Trình duyệt không giải mã được video này (định dạng/codec không hỗ trợ)."));
      setTimeout(() => rej(new VideoError("Không đọc được video (quá thời gian chờ).")), 20000);
    });
    if (!v.videoWidth || !v.videoHeight) throw new VideoError("File không có hình ảnh video hợp lệ.");
    let fps = null;
    if ("requestVideoFrameCallback" in v) {
      fps = await new Promise((res) => {
        const marks = [];
        let done = false;
        const finish = () => {
          if (done) return; done = true; v.pause();
          const d = [];
          for (let i = 1; i < marks.length; i++) {
            const dm = marks[i].mediaTime - marks[i - 1].mediaTime, df = marks[i].presentedFrames - marks[i - 1].presentedFrames;
            if (dm > 0 && df > 0) d.push(dm / df);
          }
          res(d.length >= 3 ? Math.round(10 / median(d)) / 10 : null);
        };
        const cb = (_, meta) => { marks.push(meta); if (marks.length >= 12) finish(); else v.requestVideoFrameCallback(cb); };
        v.requestVideoFrameCallback(cb);
        v.play().catch(() => finish());
        setTimeout(finish, 2500);
      });
    }
    return {
      ten_file: file.name, thoi_luong: Math.round(v.duration * 100) / 100,
      rong_goc: v.videoWidth, cao_goc: v.videoHeight, fps,
      dung_luong_mb: Math.round((file.size / 1048576) * 10) / 10, kieu: file.type || "",
    };
  } finally {
    v.removeAttribute("src"); v.load();
    URL.revokeObjectURL(url);
  }
}

export function scaledSize(w, h, maxSide = MAX_SIDE) {
  const s = Math.min(1, maxSide / Math.max(w, h));
  return [Math.round((w * s) / 2) * 2, Math.round((h * s) / 2) * 2];
}

/** Bộ đọc khung hình theo thời điểm (tua chính xác từng khung lấy mẫu). */
export class FrameReader {
  static async open(blob) {
    const r = new FrameReader();
    r.url = URL.createObjectURL(blob);
    const v = (r.video = document.createElement("video"));
    v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = r.url;
    await new Promise((res, rej) => {
      v.onloadeddata = res;
      v.onerror = () => rej(new VideoError("Trình duyệt không giải mã được video này."));
    });
    return r;
  }
  async seek(t) {
    const v = this.video;
    if (Math.abs(v.currentTime - t) < 1e-4 && v.readyState >= 2) return;
    await new Promise((res, rej) => {
      const to = setTimeout(() => rej(new VideoError(`Không tua được video tới ${t.toFixed(2)} s.`)), 15000);
      v.addEventListener("seeked", () => { clearTimeout(to); res(); }, { once: true });
      v.currentTime = t;
    });
  }
  close() { this.video.removeAttribute("src"); this.video.load(); URL.revokeObjectURL(this.url); }
}

function personScale(img) {
  const v = (i) => img[i][2];
  const out = {};
  if (Math.min(v(L.L_SHOULDER), v(L.R_SHOULDER), v(L.L_HIP), v(L.R_HIP)) > 0.5) {
    const sh = [(img[L.L_SHOULDER][0] + img[L.R_SHOULDER][0]) / 2, (img[L.L_SHOULDER][1] + img[L.R_SHOULDER][1]) / 2];
    const hp = [(img[L.L_HIP][0] + img[L.R_HIP][0]) / 2, (img[L.L_HIP][1] + img[L.R_HIP][1]) / 2];
    out.torso_px = Math.hypot(sh[0] - hp[0], sh[1] - hp[1]);
  }
  if (v(L.NOSE) > 0.5) {
    const ear = [(img[L.L_EAR][0] + img[L.R_EAR][0]) / 2, (img[L.L_EAR][1] + img[L.R_EAR][1]) / 2];
    const sw = Math.hypot(img[L.L_SHOULDER][0] - img[L.R_SHOULDER][0], img[L.L_SHOULDER][1] - img[L.R_SHOULDER][1]);
    const r = Math.max(Math.hypot(ear[0] - img[L.NOSE][0], ear[1] - img[L.NOSE][1]) * 1.3, sw * 0.25);
    out.head = [(img[L.NOSE][0] + ear[0]) / 2, (img[L.NOSE][1] + ear[1]) / 2, r];
  }
  return out;
}

function imageQuality(frameCanvas, W, H, qctx) {
  const w = 320, h = Math.round((320 * H) / W);
  qctx.canvas.width = w; qctx.canvas.height = h;
  qctx.drawImage(frameCanvas, 0, 0, w, h);
  const d = qctx.getImageData(0, 0, w, h).data;
  const g = new Float32Array(w * h);
  let s = 0;
  for (let i = 0; i < w * h; i++) { g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]; s += g[i]; }
  const at = (x, y) => g[Math.abs(y >= h ? 2 * h - 2 - y : y) * w + Math.abs(x >= w ? 2 * w - 2 - x : x)];
  let m = 0, m2 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const lap = at(x - 1, y) + at(x + 1, y) + at(x, y - 1) + at(x, y + 1) - 4 * g[y * w + x];
    m += lap; m2 += lap * lap;
  }
  const n = w * h;
  return [s / n, m2 / n - (m / n) ** 2];
}

/**
 * Xử lý video: settings = {fps_phan_tich, mo_hinh, chieu_rong_xu_ly, so_nguoi_toi_da, theo_doi_bong, thoi_luong_toi_da}
 * progress(frac, stats, stage); signal.cancelled = true để hủy.
 */
export async function processVideo(blob, info, settings, progress = () => {}, signal = {}) {
  const [W, H] = scaledSize(info.rong_goc, info.cao_goc);
  const dur = Math.min(info.thoi_luong, settings.thoi_luong_toi_da || 180);
  const step = 1 / settings.fps_phan_tich;
  const times = [];
  for (let t = 0; t < dur - 1e-3; t += step) times.push(Math.round(t * 1e4) / 1e4);
  const notes = [];
  progress(0, {}, "Tải mô hình nhận diện khung xương");
  const lm = await createLandmarker(settings.mo_hinh, settings.so_nguoi_toi_da || 2, (n) => notes.push(n));
  let handLm = null;
  if (settings.nhan_dien_ban_tay !== false) {
    progress(0, {}, "Tải mô hình nhận diện bàn tay");
    handLm = await createHandLandmarker((n) => notes.push(n));
  }
  const handCtx = handLm ? new OffscreenCanvas(256, 256).getContext("2d") : null;
  let nHandFrames = 0;
  let ballDet = null;
  if (settings.theo_doi_bong !== false) {
    progress(0, {}, "Tải mô hình nhận diện bóng");
    try { ballDet = await BallDetector.create(W, H); } catch (e) { notes.push("Không khởi động được mô hình nhận diện bóng: " + e.message); }
  }
  const reader = await FrameReader.open(blob);
  const frame = new OffscreenCanvas(W, H), fctx = frame.getContext("2d", { willReadFrequently: true });
  const procW = Math.min(settings.chieu_rong_xu_ly, W), procH = Math.round((procW * H) / W);
  const proc = new OffscreenCanvas(procW, procH), pctx = proc.getContext("2d");
  const qctx = new OffscreenCanvas(320, 180).getContext("2d", { willReadFrequently: true });
  const tracker = new PersonTracker();
  const perTrack = new Map();
  const ballObs = [], bright = [], sharp = [];
  let nPeopleFrames = 0;
  const t0 = performance.now();
  let lastReport = 0;
  const timing = { tua: 0, khung_xuong: 0, ban_tay: 0, bong: 0 };
  // Tua trước tới khung kế tiếp trong lúc mô hình xử lý khung hiện tại (giấu thời gian giải mã)
  let pending = times.length ? reader.seek(times[0]) : null;
  try {
    for (let k = 0; k < times.length; k++) {
      if (signal.cancelled) throw new Cancelled();
      const ts = times[k];
      let tq = performance.now();
      await pending;
      fctx.drawImage(reader.video, 0, 0, W, H);
      pctx.drawImage(frame, 0, 0, procW, procH);
      pending = k + 1 < times.length ? reader.seek(times[k + 1]) : null;
      if (pending) pending.catch(() => {});
      timing.tua += performance.now() - tq; tq = performance.now();
      const people = detect(lm, proc, ts * 1000);
      timing.khung_xuong += performance.now() - tq;
      const assigned = tracker.update(people);
      const scales = [];
      for (const [tid, p] of assigned) {
        const img = p.norm.map(([x, y, v]) => [x * W, y * H, v]);
        if (!perTrack.has(tid)) perTrack.set(tid, { k: [], img: [], world: [], hands: [] });
        const d = perTrack.get(tid);
        d.k.push(k); d.img.push(img); d.world.push(p.world);
        scales.push(personScale(img));
        let hd = null;
        if (handLm) {
          const th = performance.now();
          try { hd = detectHands(handLm, frame, img, handCtx); } catch { hd = null; }
          timing.ban_tay += performance.now() - th;
          if (hd) nHandFrames++;
        }
        d.hands.push(hd);
      }
      if (assigned.length) nPeopleFrames++;
      if (k % 10 === 0) {
        const [b, s] = imageQuality(frame, W, H, qctx);
        bright.push(b); sharp.push(s);
      }
      if (ballDet) {
        tq = performance.now();
        const data = fctx.getImageData(0, 0, W, H);
        ballObs.push([ts, await ballDet.detect(frame, data, scales, ts)]);
        timing.bong += performance.now() - tq;
      }
      const now = performance.now();
      if (now - lastReport > 300) {
        lastReport = now;
        progress(Math.min(0.99, (k + 1) / times.length), {
          khung_da_xu_ly: k + 1, tong_khung_lay_mau: times.length, so_nguoi_khung_nay: assigned.length,
          ty_le_khung_co_nguoi: Math.round((nPeopleFrames / (k + 1)) * 1000) / 1000, so_id: perTrack.size,
          bong_khung_nay: Boolean(ballObs.length && ballObs[ballObs.length - 1][1].length),
          giay: Math.round((now - t0) / 100) / 10,
        }, "Nhận diện cơ thể và bóng");
        await new Promise((r) => setTimeout(r, 0)); // nhường luồng cho giao diện
      }
    }
  } finally {
    if (pending) await pending.catch(() => {});
    reader.close();
    lm.close();
    if (handLm) handLm.close();
  }
  const n = times.length;
  const tracks = {};
  for (const [tid, d] of perTrack) tracks[tid] = d;
  const ball = ballDet
    ? summarizeBall(ballObs, n, ballDet.seedThreshold, ballDet.name)
    : { status: "Không bật theo dõi bóng", track: [], flights: [], events: [], coverage: 0, n_points: 0, n_ballistic: 0 };
  return {
    times, frame_idx: times.map((t) => (info.fps ? Math.round(t * info.fps) : null)), fps_video: info.fps,
    W, H, tracks, ball, n_samples: n, people_frame_ratio: nPeopleFrames / Math.max(1, n),
    elapsed: Math.round((performance.now() - t0) / 100) / 10,
    image_quality: { brightness: bright.length ? Math.round(median(bright) * 10) / 10 : null, sharpness: sharp.length ? Math.round(median(sharp) * 10) / 10 : null },
    model: lm.modelName, notes, hand_model: handLm ? "MediaPipe Hand Landmarker" : null, hand_frames: nHandFrames,
    timing: Object.fromEntries(Object.entries(timing).map(([k, v]) => [k, Math.round(v / 100) / 10])),
  };
}

/** Thông tin từng ID để người dùng chọn: số khung, kích thước, độ hiển thị. */
export function trackSummary(raw) {
  const out = [];
  const n = Math.max(1, raw.n_samples);
  const key = [L.NOSE, L.L_SHOULDER, L.R_SHOULDER, L.L_ELBOW, L.R_ELBOW, L.L_WRIST, L.R_WRIST, L.L_HIP, L.R_HIP, L.L_KNEE, L.R_KNEE, L.L_ANKLE, L.R_ANKLE];
  const legs = [L.L_KNEE, L.R_KNEE, L.L_ANKLE, L.R_ANKLE];
  for (const [tid, tr] of Object.entries(raw.tracks)) {
    const hs = tr.img.map((fr) => { const ys = fr.filter((p) => p[2] > 0.5).map((p) => p[1]); return ys.length ? Math.max(...ys) - Math.min(...ys) : NaN; }).filter((v) => !Number.isNaN(v));
    const meanVis = (idx) => tr.img.reduce((s, fr) => s + idx.reduce((a, i) => a + fr[i][2], 0), 0) / Math.max(1, tr.img.length * idx.length);
    out.push({ id: Number(tid), so_khung: tr.k.length, ty_le_xuat_hien: Math.round((tr.k.length / n) * 1000) / 1000,
      chieu_cao_px: Math.round((hs.length ? median(hs) : 0) * 10) / 10,
      do_hien_thi_tb: Math.round(meanVis(key) * 1000) / 1000, do_hien_thi_chan: Math.round(meanVis(legs) * 1000) / 1000 });
  }
  out.sort((a, b) => b.so_khung * Math.max(1, b.chieu_cao_px) - a.so_khung * Math.max(1, a.chieu_cao_px));
  return out;
}

/** Quét nhanh vài giây đầu để hiển thị các ID người trong video. Trả về {anh (dataURL), ids}. */
export async function quickScan(blob, info, seconds, model, fps, procWidth, numPoses) {
  const [W, H] = scaledSize(info.rong_goc, info.cao_goc);
  const lm = await createLandmarker(model, numPoses);
  const reader = await FrameReader.open(blob);
  const frame = new OffscreenCanvas(W, H), fctx = frame.getContext("2d");
  const procW = Math.min(procWidth, W), procH = Math.round((procW * H) / W);
  const proc = new OffscreenCanvas(procW, procH), pctx = proc.getContext("2d");
  const tracker = new PersonTracker();
  const counts = new Map();
  let lastPeople = null, lastT = null;
  try {
    for (let t = 0; t <= Math.min(seconds, info.thoi_luong - 0.01); t += 1 / fps) {
      await reader.seek(t);
      fctx.drawImage(reader.video, 0, 0, W, H);
      pctx.drawImage(frame, 0, 0, procW, procH);
      const assigned = tracker.update(detect(lm, proc, t * 1000));
      for (const [tid] of assigned) counts.set(tid, (counts.get(tid) || 0) + 1);
      if (assigned.length) { lastPeople = assigned; lastT = t; }
    }
    if (!lastPeople) return { anh: null, ids: [] };
    await reader.seek(lastT);
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const ctx = c.getContext("2d");
    ctx.drawImage(reader.video, 0, 0, W, H);
    ctx.lineWidth = 3;
    ctx.font = "bold 22px 'Be Vietnam Pro', sans-serif";
    for (const [tid, p] of lastPeople) {
      const [x0, y0, x1, y1] = [p.bbox[0] * W, p.bbox[1] * H, p.bbox[2] * W, p.bbox[3] * H];
      ctx.strokeStyle = "#1d6fd8"; ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
      ctx.fillStyle = "#1d6fd8"; ctx.fillRect(x0, Math.max(0, y0 - 32), 96, 32);
      ctx.fillStyle = "#fff"; ctx.fillText(`ID ${tid}`, x0 + 10, Math.max(24, y0 - 8));
    }
    return { anh: c.toDataURL("image/jpeg", 0.82), ids: [...counts.entries()].sort((a, b) => a[0] - b[0]).map(([id, so_khung]) => ({ id, so_khung })) };
  } finally {
    reader.close();
    lm.close();
  }
}
