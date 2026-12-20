// Phát hiện quả bóng bằng mô hình YOLOX-Tiny (COCO, lớp "sports ball", giấy phép Apache-2.0)
// chạy trong trình duyệt qua ONNX Runtime Web (chuyển từ DnnBallDetector trong core/ball.py).
// Khi đã thấy bóng, khung hình sau được tìm trong vùng cắt quanh vị trí dự đoán và phóng to,
// giúp phát hiện bóng nhỏ/nhòe tốt hơn. Ứng viên điểm thấp chỉ được nhận khi màu sắc giống bóng đã thấy.
import * as ort from "../../vendor/ort/ort.wasm.min.mjs";

ort.env.wasm.wasmPaths = new URL("../../vendor/ort/", import.meta.url).href;
ort.env.wasm.numThreads = typeof crossOriginIsolated !== "undefined" && crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;

const MODEL_URL = new URL("../../models/yolox_tiny.onnx", import.meta.url).href;
const COCO_BALL = 32;

function rgbToHsvBins(r, g, b) {
  // Theo quy ước OpenCV 8 bit: H ∈ [0,180), S ∈ [0,255]
  const v = Math.max(r, g, b), mn = Math.min(r, g, b), diff = v - mn;
  const s = v === 0 ? 0 : (255 * diff) / v;
  let h = 0;
  if (diff !== 0) {
    if (v === r) h = (60 * (g - b)) / diff;
    else if (v === g) h = 120 + (60 * (b - r)) / diff;
    else h = 240 + (60 * (r - g)) / diff;
    if (h < 0) h += 360;
  }
  h = Math.round(h / 2);
  if (h >= 180) h -= 180;
  return [Math.min(17, Math.floor((h * 18) / 180)), Math.min(7, Math.floor((Math.round(s) * 8) / 256))];
}

export class BallDetector {
  static async create(frameW, frameH, inputSize = 416) {
    const session = await ort.InferenceSession.create(MODEL_URL, { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
    return new BallDetector(session, frameW, frameH, inputSize);
  }

  constructor(session, frameW, frameH, size) {
    this.session = session;
    this.inputName = session.inputNames[0];
    this.size = size;
    this.W = frameW; this.H = frameH;
    this.name = "YOLOX (yolox_tiny) + theo dõi vùng cắt – ONNX Runtime Web";
    this.seedThreshold = 0.2;
    const grid = [], stride = [];
    for (const st of [8, 16, 32]) {
      const n = size / st;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { grid.push([x, y]); stride.push(st); }
    }
    this.grid = grid; this.stride = stride;
    this.canvas = new OffscreenCanvas(size, size);
    this.ctx = this.canvas.getContext("2d", { willReadFrequently: true });
    this.buf = new Float32Array(3 * size * size);
    this.last = null; // [x, y, r, vx, vy, t, missed]
    this.modelHist = null;
    this.modelR = null;
  }

  async infer(src, sx, sy, sw, sh, thr) {
    const S = this.size;
    const r = Math.min(S / sh, S / sw);
    const nw = Math.max(1, Math.floor(sw * r)), nh = Math.max(1, Math.floor(sh * r));
    const ctx = this.ctx;
    ctx.fillStyle = "rgb(114,114,114)";
    ctx.fillRect(0, 0, S, S);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "medium";
    ctx.drawImage(src, sx, sy, sw, sh, 0, 0, nw, nh);
    const px = ctx.getImageData(0, 0, S, S).data;
    const plane = S * S, buf = this.buf;
    for (let i = 0; i < plane; i++) {
      // Mô hình được dùng với ảnh BGR (OpenCV) – giữ đúng thứ tự kênh
      buf[i] = px[i * 4 + 2];
      buf[plane + i] = px[i * 4 + 1];
      buf[2 * plane + i] = px[i * 4];
    }
    const feeds = { [this.inputName]: new ort.Tensor("float32", buf, [1, 3, S, S]) };
    const res = await this.session.run(feeds);
    const out = res[this.session.outputNames[0]].data;
    const N = this.grid.length, C = 85;
    const cand = [];
    for (let j = 0; j < N; j++) {
      const sc = out[j * C + 4] * out[j * C + 5 + COCO_BALL];
      if (sc >= thr) cand.push([sc, j]);
    }
    cand.sort((a, b) => b[0] - a[0]);
    const found = [];
    for (const [sc, j] of cand.slice(0, 5)) {
      const st = this.stride[j], g = this.grid[j];
      const cx = ((out[j * C] + g[0]) * st) / r, cy = ((out[j * C + 1] + g[1]) * st) / r;
      const bw = (Math.exp(out[j * C + 2]) * st) / r, bh = (Math.exp(out[j * C + 3]) * st) / r;
      if (bw <= 0 || bh <= 0 || Math.max(bw, bh) / Math.min(bw, bh) > 1.8) continue;
      found.push([cx + sx, cy + sy, (bw + bh) / 4, sc]);
    }
    return found;
  }

  hist(frameData, x, y, r) {
    const { W, H } = this;
    const rr = Math.max(3, Math.trunc(r * 0.8));
    const x0 = Math.trunc(Math.max(0, x - rr)), x1 = Math.trunc(Math.min(W, x + rr));
    const y0 = Math.trunc(Math.max(0, y - rr)), y1 = Math.trunc(Math.min(H, y + rr));
    if (x1 <= x0 || y1 <= y0) return null;
    const h = new Float64Array(18 * 8);
    let tot = 0;
    const d = frameData.data;
    for (let yy = y0; yy < y1; yy++) {
      for (let xx = x0; xx < x1; xx++) {
        const o = (yy * W + xx) * 4;
        const [hb, sb] = rgbToHsvBins(d[o], d[o + 1], d[o + 2]);
        h[hb * 8 + sb] += 1; tot += 1;
      }
    }
    for (let i = 0; i < h.length; i++) h[i] /= tot;
    return h;
  }

  static bhattacharyya(a, b) {
    let s = 0, sa = 0, sb = 0;
    for (let i = 0; i < a.length; i++) { s += Math.sqrt(a[i] * b[i]); sa += a[i]; sb += b[i]; }
    return Math.sqrt(Math.max(0, 1 - s / Math.sqrt(sa * sb)));
  }

  /** frameCanvas: khung hình đầy đủ; frameData: ImageData của nó; persons: [{torso_px, head:[x,y,r]}]. */
  async detect(frameCanvas, frameData, persons, t) {
    const { W, H } = this;
    let found = [];
    if (this.last && this.last[6] <= 4) {
      const [x, y, r, vx, vy, tl] = this.last;
      const dt = t !== null && tl !== null ? t - tl : 0;
      const px = x + vx * dt, py = y + vy * dt;
      const side = Math.trunc(Math.max(12 * r, 0.35 * Math.min(W, H)));
      const x0 = Math.trunc(Math.min(Math.max(0, px - side / 2), Math.max(0, W - side)));
      const y0 = Math.trunc(Math.min(Math.max(0, py - side / 2), Math.max(0, H - side)));
      const x1 = Math.trunc(Math.min(W, x0 + side)), y1 = Math.trunc(Math.min(H, y0 + side));
      if (x1 > x0 && y1 > y0) found.push(...(await this.infer(frameCanvas, x0, y0, x1 - x0, y1 - y0, 0.03)));
    }
    if (!found.some((f) => f[3] >= 0.2)) found.push(...(await this.infer(frameCanvas, 0, 0, W, H, 0.03)));
    const heads = persons.map((p) => p.head).filter(Boolean);
    let out = [];
    for (const [cx, cy, r, sc] of found) {
      if (heads.some(([hx, hy, hr]) => (cx - hx) ** 2 + (cy - hy) ** 2 < (hr * 0.8) ** 2 && Math.abs(r - hr) < 0.35 * hr)) continue;
      let sim = null;
      if (this.modelHist) {
        const hh = this.hist(frameData, cx, cy, r);
        if (hh) sim = 1.0 - BallDetector.bhattacharyya(this.modelHist, hh);
      }
      const sizeOk = this.modelR === null || (r / this.modelR >= 0.55 && r / this.modelR <= 1.8);
      let score;
      if (sc >= 0.2) score = sc + (sim !== null ? 0.3 * sim : 0);
      else if (sc >= 0.03 && sim !== null && sim >= 0.6 && sizeOk) score = 0.25 + 0.3 * sim + sc;
      else continue;
      if (out.some((o) => (cx - o.x) ** 2 + (cy - o.y) ** 2 < (0.7 * Math.max(r, o.r)) ** 2)) continue;
      out.push({ x: cx, y: cy, r, score: Math.round(Math.min(1, score) * 1000) / 1000, dnn: Math.round(sc * 1000) / 1000 });
    }
    out.sort((a, b) => b.score - a.score);
    if (out.length) {
      const b = out[0];
      if (b.dnn >= 0.35) {
        const hh = this.hist(frameData, b.x, b.y, b.r);
        if (hh) this.modelHist = this.modelHist ? this.modelHist.map((v, i) => 0.8 * v + 0.2 * hh[i]) : hh;
        this.modelR = this.modelR === null ? b.r : 0.8 * this.modelR + 0.2 * b.r;
      }
      let vx = 0, vy = 0;
      if (this.last && t !== null && this.last[5] !== null && t > this.last[5]) {
        const dtl = t - this.last[5];
        vx = (b.x - this.last[0]) / dtl; vy = (b.y - this.last[1]) / dtl;
        if (Math.hypot(vx, vy) * dtl > 12 * b.r) { vx = 0; vy = 0; }
      }
      this.last = [b.x, b.y, b.r, vx, vy, t, 0];
    } else if (this.last) {
      this.last = [...this.last.slice(0, 6), this.last[6] + 1];
    }
    out = out.slice(0, 4);
    return out;
  }
}
