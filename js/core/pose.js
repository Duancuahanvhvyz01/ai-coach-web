// Nhận diện tư thế bằng MediaPipe Pose Landmarker (bản JavaScript/WebAssembly) và gán ID người chơi.
// Thuật toán theo dõi ID giữ nguyên bản cũ: ghép theo tâm hông/vai và kích thước khung bao,
// loại khung trùng IoU > 0,7, giữ ID tối đa 240 lần phân tích vắng mặt.
import { PoseLandmarker, HandLandmarker } from "../../vendor/mediapipe/vision_bundle.mjs";

const FILESET = {
  wasmLoaderPath: new URL("../../vendor/mediapipe/vision_wasm_internal.js", import.meta.url).href,
  wasmBinaryPath: new URL("../../vendor/mediapipe/vision_wasm_internal.wasm", import.meta.url).href,
};
const LOCAL_MODELS = {
  lite: new URL("../../models/pose_landmarker_lite.task", import.meta.url).href,
  full: new URL("../../models/pose_landmarker_full.task", import.meta.url).href,
};
const HAND_MODEL = new URL("../../models/hand_landmarker.task", import.meta.url).href;
// Mô hình "heavy" (30 MB) không đóng gói sẵn; tải từ máy chủ chính thức của MediaPipe khi cần.
const REMOTE_HEAVY = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/1/pose_landmarker_heavy.task";

export async function createLandmarker(model = "lite", numPoses = 2, onNote = () => {}) {
  let path = LOCAL_MODELS[model];
  let used = model;
  if (model === "heavy") {
    try {
      const r = await fetch(REMOTE_HEAVY, { method: "HEAD" });
      if (!r.ok) throw new Error(String(r.status));
      path = REMOTE_HEAVY;
    } catch {
      path = LOCAL_MODELS.full;
      used = "full";
      onNote("Không tải được mô hình khung xương 'heavy' (cần Internet) – dùng mô hình 'full'.");
    }
  }
  const lm = await PoseLandmarker.createFromOptions(FILESET, {
    baseOptions: { modelAssetPath: path, delegate: "CPU" },
    runningMode: "VIDEO",
    numPoses: Number(numPoses),
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
  lm.modelName = used;
  return lm;
}

/**
 * MediaPipe Hand Landmarker (21 điểm mỗi bàn tay). Chạy ở chế độ ảnh đơn trên vùng cắt quanh hai cổ tay
 * của từng người (bàn tay trong video quay toàn thân thường chỉ cao 30–60 px – cắt và phóng to vùng tay
 * giúp mô hình nhận ra ngón tay). Trả về null nếu không khởi động được (khi đó dùng điểm ngón của pose).
 */
export async function createHandLandmarker(onNote = () => {}) {
  try {
    return await HandLandmarker.createFromOptions(FILESET, {
      baseOptions: { modelAssetPath: HAND_MODEL, delegate: "CPU" },
      runningMode: "IMAGE", numHands: 2,
      minHandDetectionConfidence: 0.4, minHandPresenceConfidence: 0.4, minTrackingConfidence: 0.4,
    });
  } catch (e) {
    onNote("Không khởi động được mô hình nhận diện bàn tay – hình tay/ngón tay được ước lượng từ điểm ngón của mô hình khung xương (độ tin cậy thấp hơn). " + (e.message || ""));
    return null;
  }
}

const HAND_CROP = 256;
/**
 * Nhận diện bàn tay của một người: cắt vùng vuông quanh hai cổ tay (theo điểm pose, pixel ảnh W×H),
 * phóng lên 256×256, chạy Hand Landmarker, đổi tọa độ về pixel ảnh gốc và gán trái/phải theo cổ tay pose gần nhất.
 * Trả về {L, R, sL, sR} (mỗi bàn tay 21 điểm [x, y, z]) hoặc null.
 */
export function detectHands(handLm, frame, img, cropCtx) {
  const lw = img[15], rw = img[16], le = img[13], re = img[14];
  const ok = (p) => p && p[2] >= 0.3;
  const wr = [lw, rw].filter(ok);
  if (!wr.length) return null;
  const fore = Math.max(...[[lw, le], [rw, re]].filter(([w, e]) => ok(w) && ok(e)).map(([w, e]) => Math.hypot(w[0] - e[0], w[1] - e[1])), 20);
  const cx = wr.reduce((s, p) => s + p[0], 0) / wr.length, cy = wr.reduce((s, p) => s + p[1], 0) / wr.length;
  const span = wr.length === 2 ? Math.hypot(lw[0] - rw[0], lw[1] - rw[1]) : 0;
  const side = Math.max(1.6 * fore, span + 1.2 * fore);
  const x0 = cx - side / 2, y0 = cy - side / 2;
  cropCtx.fillStyle = "#000";
  cropCtx.fillRect(0, 0, HAND_CROP, HAND_CROP);
  cropCtx.drawImage(frame, x0, y0, side, side, 0, 0, HAND_CROP, HAND_CROP);
  const res = handLm.detect(cropCtx.canvas);
  if (!res.landmarks || !res.landmarks.length) return null;
  const out = { L: null, R: null, sL: 0, sR: 0 };
  const lim = Math.max(0.6 * fore, 15);
  res.landmarks.forEach((pts, i) => {
    const P = pts.map((p) => [x0 + p.x * side, y0 + p.y * side, p.z * side]);
    const score = res.handedness?.[i]?.[0]?.score ?? 0.5;
    const dL = ok(lw) ? Math.hypot(P[0][0] - lw[0], P[0][1] - lw[1]) : Infinity;
    const dR = ok(rw) ? Math.hypot(P[0][0] - rw[0], P[0][1] - rw[1]) : Infinity;
    const sideKey = dL <= dR ? "L" : "R";
    if (Math.min(dL, dR) > lim) return; // bàn tay của người khác hoặc nhận nhầm
    if (!out[sideKey] || score > out["s" + sideKey]) { out[sideKey] = P.map((q) => q.map((v) => Math.round(v * 10) / 10)); out["s" + sideKey] = Math.round(score * 1000) / 1000; }
  });
  return out.L || out.R ? out : null;
}

/** Chạy pose trên ảnh đã thu nhỏ (canvas); trả về người với tọa độ chuẩn hóa. */
export function detect(landmarker, canvas, timestampMs) {
  const res = landmarker.detectForVideo(canvas, Math.round(timestampMs));
  const people = [];
  (res.landmarks || []).forEach((pts, i) => {
    const norm = pts.map((p) => [p.x, p.y, p.visibility ?? 0]);
    const world = res.worldLandmarks[i].map((p) => [p.x, p.y, p.z]);
    people.push({ norm, world });
  });
  return people;
}

function center(norm) {
  for (const idx of [[23, 24], [11, 12]]) {
    const pts = idx.map((i) => norm[i]).filter((p) => p[2] > 0.5);
    if (pts.length) return [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
  }
  const vis = norm.filter((p) => p[2] > 0.5);
  if (vis.length) return [vis.reduce((s, p) => s + p[0], 0) / vis.length, vis.reduce((s, p) => s + p[1], 0) / vis.length];
  return null;
}

function bbox(norm) {
  const vis = norm.filter((p) => p[2] > 0.5);
  if (!vis.length) return null;
  const xs = vis.map((p) => p[0]), ys = vis.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

export class PersonTracker {
  constructor(maxMissing = 240) {
    this.tracks = new Map();
    this.nextId = 1;
    this.maxMissing = maxMissing;
  }

  /** Gán ID cho danh sách người của một khung hình. Trả về [[id, person], ...]. */
  update(people) {
    for (const [id, tr] of this.tracks) {
      tr.missing += 1;
      if (tr.missing > this.maxMissing) this.tracks.delete(id);
    }
    const cands = [];
    for (const p of people) {
      const c = center(p.norm), b = bbox(p.norm);
      if (!c || !b) continue;
      const dup = cands.some((q) => {
        const o = q.bbox;
        const inter = Math.max(0, Math.min(b[2], o[2]) - Math.max(b[0], o[0])) * Math.max(0, Math.min(b[3], o[3]) - Math.max(b[1], o[1]));
        const m = Math.min((b[2] - b[0]) * (b[3] - b[1]), (o[2] - o[0]) * (o[3] - o[1]));
        return m > 0 && inter / m > 0.7;
      });
      if (!dup) cands.push({ ...p, center: c, bbox: b });
    }
    const pairs = [];
    cands.forEach((p, pi) => {
      for (const [tid, tr] of this.tracks) {
        const d = Math.hypot(p.center[0] - tr.center[0], p.center[1] - tr.center[1]);
        const o = tr.bbox, nb = p.bbox;
        const ow = o[2] - o[0], oh = o[3] - o[1], nw = nb[2] - nb[0], nh = nb[3] - nb[1];
        const sizeDiff = Math.abs(ow - nw) / Math.max(ow, nw, 1e-6) + Math.abs(oh - nh) / Math.max(oh, nh, 1e-6);
        const score = d + 0.1 * sizeDiff;
        if (score < 0.4 || (tr.missing > 0 && score < 0.6)) pairs.push([score, pi, tid]);
      }
    });
    pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
    const assigned = new Map(), used = new Set();
    for (const [, pi, tid] of pairs) {
      if (!assigned.has(pi) && !used.has(tid)) { assigned.set(pi, tid); used.add(tid); }
    }
    cands.forEach((_, pi) => { if (!assigned.has(pi)) assigned.set(pi, this.nextId++); });
    const out = [];
    for (const [pi, tid] of assigned) {
      const p = cands[pi];
      this.tracks.set(tid, { center: p.center, bbox: p.bbox, missing: 0 });
      out.push([tid, p]);
    }
    return out;
  }
}
