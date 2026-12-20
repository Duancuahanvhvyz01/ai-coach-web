// Tính góc khớp và các số đo tư thế theo chuỗi thời gian (chuyển từ core/metrics.py).
//
// Mỗi phép đo được tính theo hai nguồn:
//  * 2D – từ tọa độ điểm khớp trên ảnh (pixel). Chính xác khi mặt phẳng chuyển
//         động song song mặt ảnh, sai lệch khi bị chiếu xiên.
//  * 3D – từ "world landmarks" của MediaPipe (mét). Đây là ƯỚC LƯỢNG chiều sâu
//         từ một camera, không phải đo 3D thật.
// Độ tin cậy = độ hiển thị điểm khớp × hệ số phù hợp góc quay.
import { L } from "./landmarks.js";
import { clip, deg, median, nanmedian, isNum, interp, mean } from "./stats.js";

export const VIEW_FRONT = "Chính diện";
export const VIEW_BACK = "Sau lưng";
export const VIEW_DIAGONAL = "Chéo";
export const VIEW_SIDE = "Nghiêng (bên)";

function angle(a, b, c) {
  let dot = 0, n1 = 0, n2 = 0;
  for (let d = 0; d < a.length; d++) {
    const u = a[d] - b[d], v = c[d] - b[d];
    dot += u * v; n1 += u * u; n2 += v * v;
  }
  const den = Math.sqrt(n1) * Math.sqrt(n2);
  if (!(den >= 1e-9)) return NaN;
  return deg(Math.acos(Math.min(1, Math.max(-1, dot / den))));
}

function planeFactor(a3, b3, c3, ang3) {
  const u = [a3[0] - b3[0], a3[1] - b3[1], a3[2] - b3[2]];
  const v = [c3[0] - b3[0], c3[1] - b3[1], c3[2] - b3[2]];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const nn = Math.hypot(n[0], n[1], n[2]);
  let f = nn < 1e-9 ? 1.0 : Math.abs(n[2]) / nn;
  if (Number.isNaN(f)) f = 0;
  f = 0.35 + 0.65 * f;
  return ang3 > 165 ? Math.max(f, 0.9) : f;
}

const p2 = (fr, i) => [fr[i][0], fr[i][1]];
const p3 = (fr, i) => fr[i];
const m2 = (fr, i, j) => [(fr[i][0] + fr[j][0]) / 2, (fr[i][1] + fr[j][1]) / 2];
const m3 = (fr, i, j) => [(fr[i][0] + fr[j][0]) / 2, (fr[i][1] + fr[j][1]) / 2, (fr[i][2] + fr[j][2]) / 2];
const dist = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
const vis = (fr, ...idx) => Math.min(...idx.map((i) => fr[i][2]));

export function bodyYaw(w) {
  const vx = w[L.R_SHOULDER][0] - w[L.L_SHOULDER][0] + w[L.R_HIP][0] - w[L.L_HIP][0];
  const vz = w[L.R_SHOULDER][2] - w[L.L_SHOULDER][2] + w[L.R_HIP][2] - w[L.L_HIP][2];
  return deg(Math.atan2(Math.abs(vz), Math.abs(vx) + 1e-9));
}

function viewLabel(w, y) {
  if (Number.isNaN(y)) return "Không xác định";
  if (y < 25) {
    const shz = (w[L.L_SHOULDER][2] + w[L.R_SHOULDER][2]) / 2;
    return w[L.NOSE][2] < shz ? VIEW_FRONT : VIEW_BACK;
  }
  return y < 60 ? VIEW_DIAGONAL : VIEW_SIDE;
}

function facingSign2d(img) {
  const d = img.map((fr) => {
    const ref = Math.min(fr[L.L_EAR][2], fr[L.R_EAR][2]) > 0.3
      ? (fr[L.L_EAR][0] + fr[L.R_EAR][0]) / 2 : (fr[L.L_SHOULDER][0] + fr[L.R_SHOULDER][0]) / 2;
    return fr[L.NOSE][0] - ref;
  });
  const med = d.some(isNum) ? nanmedian(d) : 0;
  return med >= 0 ? 1.0 : -1.0;
}

function forward3d(w) {
  const ear = m3(w, L.L_EAR, L.R_EAR);
  const f = [w[L.NOSE][0] - ear[0], 0, w[L.NOSE][2] - ear[2]];
  const n = Math.hypot(f[0], f[1], f[2]);
  return f.map((v) => v / n);
}
const nz = (v) => (Number.isNaN(v) ? 0 : v);

/**
 * img: mảng n khung, mỗi khung 33 điểm [x_px, y_px, vis]; world: 33 điểm [x,y,z] (mét).
 * Trả về [out, refs]; out[name] = {v2, v3, c2, c3} (mảng dài n).
 */
export function computeFrameMetrics(imgIn, world, params, frameSize) {
  const visMin = params.do_tin_cay_toi_thieu_diem_khop ?? 0.5;
  let img = imgIn;
  if (frameSize) {
    const [W, H] = frameSize;
    img = imgIn.map((fr) => fr.map(([x, y, v]) => {
      const out = x < -0.01 * W || x > 1.01 * W || y < -0.01 * H || y > 1.01 * H;
      return [x, y, out ? 0 : v];
    }));
  }
  const k3d = params.he_so_tin_cay_uoc_luong_3d ?? 0.6;
  const n = img.length;
  const yaw = world.map(bodyYaw);
  const fSag = yaw.map((y) => 0.35 + 0.65 * Math.abs(Math.sin((y * Math.PI) / 180)));
  const fFront = yaw.map((y) => 0.35 + 0.65 * Math.abs(Math.cos((y * Math.PI) / 180)));
  const views = world.map((w, k) => viewLabel(w, yaw[k]));
  const out = {};

  function put(name, v2, v3, c2, c3, vv) {
    const o = { v2: new Array(n), v3: new Array(n), c2: new Array(n), c3: new Array(n) };
    for (let k = 0; k < n; k++) {
      const ok = vv[k] >= visMin;
      o.v2[k] = ok ? v2[k] : NaN;
      o.v3[k] = ok ? v3[k] : NaN;
      o.c2[k] = ok ? clip(c2[k], 0, 1) : 0;
      o.c3[k] = ok ? clip(c3[k], 0, 1) : 0;
    }
    out[name] = o;
  }
  const arr = (fn) => { const a = new Array(n); for (let k = 0; k < n; k++) a[k] = fn(k); return a; };

  function joint(name, a, b, c) {
    const sides = [0, 1].map((s) => {
      const [ia, ib, ic] = [a[s], b[s], c[s]];
      const a2 = arr((k) => angle(p2(img[k], ia), p2(img[k], ib), p2(img[k], ic)));
      const a3 = arr((k) => angle(p3(world[k], ia), p3(world[k], ib), p3(world[k], ic)));
      const vv = arr((k) => vis(img[k], ia, ib, ic));
      const f = arr((k) => {
        const pf = planeFactor(world[k][ia], world[k][ib], world[k][ic], a3[k]);
        // Chi duỗi thẳng trông thẳng ở mọi góc quay → được tăng độ tin cậy. NHƯNG chi đang gập nhìn từ
        // chính diện cũng trông "thẳng" trên ảnh 2D (ví dụ gối khuỵu 135° nhìn trước mặt ≈ 175°). Bản cũ
        // tăng độ tin cậy chỉ dựa vào góc 2D nên gối khuỵu bị đọc thành "đứng thẳng" với độ tin cậy cao
        // → chấm Chưa đạt sai. Nay chỉ tăng khi ước lượng 3D cũng xác nhận chi gần thẳng.
        return a2[k] > 165 && a3[k] > 160 ? Math.max(pf, 0.85) : pf;
      });
      return { a2, a3, vv, f };
    });
    ["_L", "_R"].forEach((sfx, s) => {
      const { a2, a3, vv, f } = sides[s];
      put(name + sfx, a2, a3, arr((k) => vv[k] * f[k]), arr((k) => vv[k] * k3d), vv);
    });
    const [Ls, Rs] = sides;
    const v2 = [], v3 = [], vv = [], ff = [];
    for (let k = 0; k < n; k++) {
      const okl = Ls.vv[k] >= visMin, okr = Rs.vv[k] >= visMin, both = okl && okr;
      v2.push(both ? (Ls.a2[k] + Rs.a2[k]) / 2 : okl ? Ls.a2[k] : Rs.a2[k]);
      v3.push(both ? (Ls.a3[k] + Rs.a3[k]) / 2 : okl ? Ls.a3[k] : Rs.a3[k]);
      vv.push(both ? Math.min(Ls.vv[k], Rs.vv[k]) : Math.max(Ls.vv[k], Rs.vv[k]));
      ff.push(both ? Math.min(Ls.f[k], Rs.f[k]) : okl ? Ls.f[k] : Rs.f[k]);
    }
    put(name, v2, v3, arr((k) => vv[k] * ff[k]), arr((k) => vv[k] * k3d), vv);
  }

  joint("knee_angle", [L.L_HIP, L.R_HIP], [L.L_KNEE, L.R_KNEE], [L.L_ANKLE, L.R_ANKLE]);
  joint("elbow_angle", [L.L_SHOULDER, L.R_SHOULDER], [L.L_ELBOW, L.R_ELBOW], [L.L_WRIST, L.R_WRIST]);
  joint("arm_angle", [L.L_HIP, L.R_HIP], [L.L_SHOULDER, L.R_SHOULDER], [L.L_WRIST, L.R_WRIST]);
  joint("wrist_bend", [L.L_ELBOW, L.R_ELBOW], [L.L_WRIST, L.R_WRIST], [L.L_INDEX, L.R_INDEX]);
  // Độ duỗi cổ tay = 180° − góc khuỷu–cổ tay–ngón trỏ; điểm ngón tay kém tin cậy
  const wb = out.wrist_bend;
  delete out.wrist_bend; delete out.wrist_bend_L; delete out.wrist_bend_R;
  out.wrist_ext = { v2: wb.v2.map((v) => 180 - v), v3: wb.v3.map((v) => 180 - v), c2: wb.c2.map((c) => c * 0.45), c3: wb.c3.map((c) => c * 0.6) };

  const sh2 = img.map((f) => m2(f, L.L_SHOULDER, L.R_SHOULDER)), hip2 = img.map((f) => m2(f, L.L_HIP, L.R_HIP));
  const sh3 = world.map((f) => m3(f, L.L_SHOULDER, L.R_SHOULDER)), hip3 = world.map((f) => m3(f, L.L_HIP, L.R_HIP));
  const torso2 = arr((k) => dist(sh2[k], hip2[k])), torso3 = arr((k) => dist(sh3[k], hip3[k]));
  const sw2 = arr((k) => dist(p2(img[k], L.L_SHOULDER), p2(img[k], L.R_SHOULDER)));
  const sw3 = arr((k) => dist(world[k][L.L_SHOULDER], world[k][L.R_SHOULDER]));
  const visTorso = arr((k) => vis(img[k], L.L_SHOULDER, L.R_SHOULDER, L.L_HIP, L.R_HIP));

  // Góc ngả thân so với phương thẳng đứng (dương = ngả về phía mặt)
  const face = facingSign2d(img);
  const lean2 = arr((k) => deg(Math.atan2(face * (sh2[k][0] - hip2[k][0]), -(sh2[k][1] - hip2[k][1]))));
  const fwd3 = world.map(forward3d);
  const lean3 = arr((k) => {
    const v = [sh3[k][0] - hip3[k][0], sh3[k][1] - hip3[k][1], sh3[k][2] - hip3[k][2]];
    const vh = v[0] * nz(fwd3[k][0]) + v[1] * nz(fwd3[k][1]) + v[2] * nz(fwd3[k][2]);
    return deg(Math.atan2(vh, -v[1]));
  });
  const visHead = arr((k) => Math.max(img[k][L.NOSE][2], Math.max(img[k][L.L_EAR][2], img[k][L.R_EAR][2])));
  put("torso_lean", lean2, lean3, arr((k) => visTorso[k] * fSag[k]), arr((k) => Math.min(visTorso[k], visHead[k]) * k3d), visTorso);

  // Độ rộng chân so với vai
  const visSt = arr((k) => vis(img[k], L.L_SHOULDER, L.R_SHOULDER, L.L_ANKLE, L.R_ANKLE));
  put("stance_ratio",
    arr((k) => dist(p2(img[k], L.L_ANKLE), p2(img[k], L.R_ANKLE)) / Math.max(sw2[k], 1e-6)),
    arr((k) => dist(world[k][L.L_ANKLE], world[k][L.R_ANKLE]) / Math.max(sw3[k], 1e-6)),
    arr((k) => visSt[k] * fFront[k]), arr((k) => visSt[k] * k3d), visSt);

  // Khoảng cách hai cổ tay / hai khuỷu so với vai
  const visW = arr((k) => vis(img[k], L.L_SHOULDER, L.R_SHOULDER, L.L_WRIST, L.R_WRIST));
  put("wrist_gap",
    arr((k) => dist(p2(img[k], L.L_WRIST), p2(img[k], L.R_WRIST)) / Math.max(sw2[k], 1e-6)),
    arr((k) => dist(world[k][L.L_WRIST], world[k][L.R_WRIST]) / Math.max(sw3[k], 1e-6)),
    arr((k) => visW[k] * fFront[k]), arr((k) => visW[k] * k3d), visW);
  const visE = arr((k) => vis(img[k], L.L_SHOULDER, L.R_SHOULDER, L.L_ELBOW, L.R_ELBOW));
  put("elbow_spread",
    arr((k) => dist(p2(img[k], L.L_ELBOW), p2(img[k], L.R_ELBOW)) / Math.max(sw2[k], 1e-6)),
    arr((k) => dist(world[k][L.L_ELBOW], world[k][L.R_ELBOW]) / Math.max(sw3[k], 1e-6)),
    arr((k) => visE[k] * fFront[k]), arr((k) => visE[k] * k3d), visE);

  // Độ nghiêng hai vai so với phương ngang
  const visS = arr((k) => vis(img[k], L.L_SHOULDER, L.R_SHOULDER));
  put("shoulder_tilt",
    arr((k) => {
      const sx = img[k][L.R_SHOULDER][0] - img[k][L.L_SHOULDER][0], sy = img[k][L.R_SHOULDER][1] - img[k][L.L_SHOULDER][1];
      return deg(Math.atan2(Math.abs(sy), Math.abs(sx) + 1e-9));
    }),
    arr((k) => {
      const s = [0, 1, 2].map((d) => world[k][L.R_SHOULDER][d] - world[k][L.L_SHOULDER][d]);
      return deg(Math.asin(clip(Math.abs(s[1]) / Math.max(Math.hypot(...s), 1e-9), 0, 1)));
    }),
    arr((k) => visS[k] * fFront[k]), arr((k) => visS[k] * k3d), visS);

  // Cổ tay trước mặt phẳng thân (theo hướng mặt)
  const wm2 = img.map((f) => m2(f, L.L_WRIST, L.R_WRIST)), wm3 = world.map((f) => m3(f, L.L_WRIST, L.R_WRIST));
  put("arms_in_front",
    arr((k) => (face * (wm2[k][0] - sh2[k][0])) / Math.max(torso2[k], 1e-6)),
    arr((k) => {
      let s = 0;
      for (let d = 0; d < 3; d++) s += (wm3[k][d] - sh3[k][d]) * nz(fwd3[k][d]);
      return s / Math.max(torso3[k], 1e-6);
    }),
    arr((k) => visW[k] * fSag[k]), arr((k) => Math.min(visW[k], visHead[k]) * k3d), visW);

  // Độ cao cổ tay so với đường ngang vai (dương = cao hơn vai)
  put("wrist_above_shoulder",
    arr((k) => (sh2[k][1] - Math.min(img[k][L.L_WRIST][1], img[k][L.R_WRIST][1])) / Math.max(torso2[k], 1e-6)),
    arr((k) => (sh3[k][1] - Math.min(world[k][L.L_WRIST][1], world[k][L.R_WRIST][1])) / Math.max(torso3[k], 1e-6)),
    arr((k) => visW[k] * 0.9), arr((k) => visW[k] * k3d), visW);

  // Độ cao hông so với cổ chân, chuẩn hóa theo chiều dài chân (trung vị)
  const legLen = (fr, get) => (dist(get(fr, L.L_HIP), get(fr, L.L_KNEE)) + dist(get(fr, L.L_KNEE), get(fr, L.L_ANKLE))
    + dist(get(fr, L.R_HIP), get(fr, L.R_KNEE)) + dist(get(fr, L.R_KNEE), get(fr, L.R_ANKLE))) / 2;
  const leg2 = img.map((fr) => legLen(fr, p2)), leg3 = world.map((fr) => legLen(fr, p3));
  const legVis = arr((k) => vis(img[k], L.L_HIP, L.R_HIP, L.L_KNEE, L.R_KNEE, L.L_ANKLE, L.R_ANKLE));
  const leg2m = n ? nanmedian(leg2.map((v, k) => (legVis[k] >= visMin ? v : NaN))) : NaN;
  const leg3m = n ? nanmedian(leg3) : NaN;
  const d2 = leg2m && !Number.isNaN(leg2m) ? leg2m : NaN, d3 = leg3m && !Number.isNaN(leg3m) ? leg3m : NaN;
  const an2 = img.map((f) => m2(f, L.L_ANKLE, L.R_ANKLE)), an3 = world.map((f) => m3(f, L.L_ANKLE, L.R_ANKLE));
  const visH = arr((k) => vis(img[k], L.L_HIP, L.R_HIP, L.L_ANKLE, L.R_ANKLE));
  put("hip_height", arr((k) => (an2[k][1] - hip2[k][1]) / d2), arr((k) => (an3[k][1] - hip3[k][1]) / d3),
    arr((k) => visH[k] * 0.85), arr((k) => visH[k] * k3d), visH);

  return [out, { yaw, views, facing: face }];
}

// ------------------------- làm sạch chuỗi thời gian -------------------------
// Loại điểm bất thường (Hampel), nội suy khoảng trống ngắn, làm mượt trung vị.
export function cleanSeries(t, vIn, maxGap = 0.35, win = 5) {
  const v = Array.from(vIn);
  const n = v.length;
  if (!n) return v;
  const half = Math.max(1, Math.floor(win / 2));
  for (let i = 0; i < n; i++) {
    const lo = Math.max(0, i - half * 2), hi = Math.min(n, i + half * 2 + 1);
    const w = v.slice(lo, hi).filter(isNum);
    if (w.length >= 4 && isNum(v[i])) {
      const med = median(w);
      const mad = median(w.map((x) => Math.abs(x - med))) * 1.4826 + 1e-6;
      if (Math.abs(v[i] - med) > 3.5 * mad && Math.abs(v[i] - med) > 8) v[i] = NaN;
    }
  }
  const idx = [];
  for (let i = 0; i < n; i++) if (isNum(v[i])) idx.push(i);
  if (idx.length >= 2) {
    for (let j = 0; j + 1 < idx.length; j++) {
      const a = idx[j], b = idx[j + 1];
      if (b - a > 1 && t[b] - t[a] <= maxGap) {
        for (let i = a + 1; i < b; i++) v[i] = interp(t[i], [t[a], t[b]], [v[a], v[b]]);
      }
    }
  }
  const out = v.slice();
  for (let i = 0; i < n; i++) {
    if (!isNum(v[i])) continue;
    out[i] = nanmedian(v.slice(Math.max(0, i - half), Math.min(n, i + half + 1)));
  }
  return out;
}

// Chọn nguồn 2D hay 3D cho từng phép đo (chuỗi trái/phải theo nguồn của chuỗi gộp)
export function selectSources(raw, t, minConf) {
  const series = {}, chosen = {};
  const isSide = (nm) => nm.endsWith("_L") || nm.endsWith("_R");
  const names = Object.keys(raw).sort((a, b) => Number(isSide(a)) - Number(isSide(b)));
  for (const name of names) {
    const m = raw[name];
    const c2 = m.c2.filter((_, k) => isNum(m.v2[k])), c3 = m.c3.filter((_, k) => isNum(m.v3[k]));
    const med2 = c2.length ? median(c2) : 0, med3 = c3.length ? median(c3) : 0;
    const parent = isSide(name) ? name.slice(0, -2) : null;
    const src = parent && parent in chosen ? chosen[parent] : med2 >= med3 ? "2D" : "3D";
    chosen[name] = src;
    const v = src === "2D" ? m.v2 : m.v3, c = src === "2D" ? m.c2 : m.c3, other = src === "2D" ? m.v3 : m.v2;
    const diffs = [];
    for (let k = 0; k < m.v2.length; k++) if (isNum(m.v2[k]) && isNum(m.v3[k])) diffs.push(Math.abs(m.v2[k] - m.v3[k]));
    series[name] = {
      value: cleanSeries(t, v), raw: v, conf: c, other, source: src,
      median_conf: src === "2D" ? med2 : med3,
      agreement_2d_3d: diffs.length >= 3 ? median(diffs) : null,
      valid_ratio: c.length ? mean(c.map((x) => (x >= minConf ? 1 : 0))) : 0,
    };
  }
  return series;
}

export function confLevel(c) {
  if (c === null || c === undefined) return "Không có";
  if (c >= 0.75) return "Cao";
  if (c >= 0.5) return "Trung bình";
  return "Thấp";
}
