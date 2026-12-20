// Bộ sinh dữ liệu khung xương TỔNG HỢP để kiểm thử logic đánh giá (không phải dữ liệu học sinh thật).
// Mô phỏng một người chuyền bóng: chuỗi điểm khớp 2D (pixel) + 3D (mét) + quỹ đạo bóng → raw giống pipeline.
// Dùng trong tests/kiem_thu_danh_gia.mjs. Không dùng trong website.
import * as balltrack from "../js/core/balltrack.js";
export const simulateVideo = (opts) => simulate(balltrack, opts);

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function gauss(r) { const u = Math.max(1e-9, r()), v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
const rad = (d) => (d * Math.PI) / 180;
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const lerp = (a, b, s) => a + (b - a) * s;

const SEG = { shank: 0.42, thigh: 0.44, torso: 0.52, upper: 0.30, fore: 0.27, hand: 0.08, shW: 0.38, hipW: 0.28 };

function pose(technique, st) {
  // st: knee, lean, phi (gập vai, 0 = tay buông, 90 = ngang vai), elbow, wbend, stance(m), elbowLat, wristLat
  const P = {};
  const th = rad((180 - st.knee) / 2);
  const ankUp = 0.08;
  const hipUp = ankUp + (SEG.shank + SEG.thigh) * Math.cos(th);
  const kneeUp = ankUp + SEG.shank * Math.cos(th);
  const kneeF = SEG.shank * Math.sin(th);
  const lean = rad(st.lean);
  const shUp = hipUp + SEG.torso * Math.cos(lean), shF = SEG.torso * Math.sin(lean);
  for (const [side, s] of [["L", 1], ["R", -1]]) {
    P["ankle" + side] = [0, ankUp, s * st.stance / 2];
    P["heel" + side] = [-0.05, 0.03, s * st.stance / 2];
    P["foot" + side] = [0.15, 0.02, s * st.stance / 2];
    P["knee" + side] = [kneeF, kneeUp, s * (st.stance / 2 + SEG.hipW / 2) / 2];
    P["hip" + side] = [0, hipUp, s * SEG.hipW / 2];
    P["sh" + side] = [shF, shUp, s * SEG.shW / 2];
    const phi = rad(st.phi);
    const d1 = [Math.sin(phi), -Math.cos(phi)];
    const latE = s * st.elbowLat, latW = s * st.wristLat;
    const el = [shF + SEG.upper * d1[0], shUp + SEG.upper * d1[1], latE];
    const a2 = phi + rad(180 - st.elbow);
    const d2 = [Math.sin(a2), -Math.cos(a2)];
    const wr = [el[0] + SEG.fore * d2[0], el[1] + SEG.fore * d2[1], latW];
    const a3 = a2 - rad(st.wbend || 0);
    const ix = [wr[0] + SEG.hand * Math.sin(a3), wr[1] - SEG.hand * Math.cos(a3), latW * 0.8];
    P["elbow" + side] = el; P["wrist" + side] = wr; P["index" + side] = ix;
  }
  const neck = [shF, shUp, 0];
  const headDir = rad(st.lean * 0.5);
  const nose = [neck[0] + 0.1 + 0.2 * Math.sin(headDir), neck[1] + 0.2, 0];
  P.nose = nose;
  P.eyeL = [nose[0] - 0.02, nose[1] + 0.035, 0.03]; P.eyeR = [nose[0] - 0.02, nose[1] + 0.035, -0.03];
  P.earL = [nose[0] - 0.1, nose[1] + 0.01, 0.07]; P.earR = [nose[0] - 0.1, nose[1] + 0.01, -0.07];
  P.mouthL = [nose[0] - 0.01, nose[1] - 0.04, 0.025]; P.mouthR = [nose[0] - 0.01, nose[1] - 0.04, -0.025];
  // Ngẩng / cúi đầu (độ, dương = ngẩng lên): xoay mũi, mắt, miệng quanh tâm đầu (vị trí tai)
  const pitch = rad(st.headPitch || 0);
  if (pitch) {
    const hc = [nose[0] - 0.1, nose[1] + 0.01];
    for (const k of ["nose", "eyeL", "eyeR", "mouthL", "mouthR"]) {
      const dx = P[k][0] - hc[0], dy = P[k][1] - hc[1];
      P[k] = [hc[0] + dx * Math.cos(pitch) - dy * Math.sin(pitch), hc[1] + dx * Math.sin(pitch) + dy * Math.cos(pitch), P[k][2]];
    }
  }
  // Bàn chân linh hoạt: dịch nhẹ vị trí hai bàn chân (m)
  if (st.footShift) for (const k of ["ankleL", "ankleR", "heelL", "heelR", "footL", "footR"]) P[k] = [P[k][0] + st.footShift, P[k][1], P[k][2]];
  return P;
}

const norm3 = (v) => { const n = Math.hypot(...v) || 1; return v.map((x) => x / n); };
const add3 = (a, b, k = 1) => a.map((x, i) => x + k * b[i]);
const rot3 = (f, e, a) => norm3(f.map((x, i) => x * Math.cos(a) + e[i] * Math.sin(a)));
/** 21 điểm bàn tay (thứ tự MediaPipe Hands) trong hệ tọa độ cơ thể: cổ tay w, hướng ngón f, phía side (+1 trái). */
function handPoints(w, f, side, o = {}) {
  const hs = 0.085;
  let e = [0, 0, -side]; // hướng vào giữa thân
  const d = e.reduce((s, x, i) => s + x * f[i], 0);
  e = norm3(e.map((x, i) => x - d * f[i]));
  const sp = rad(o.spread ?? 35);
  const P = new Array(21);
  P[0] = w;
  const mcp = { 5: add3(add3(w, f, hs), e, 0.025), 9: add3(w, f, hs), 13: add3(add3(w, f, 0.95 * hs), e, -0.02), 17: add3(add3(w, f, 0.85 * hs), e, -0.04) };
  const dirs = { 5: rot3(f, e, sp / 2), 9: f, 13: rot3(f, e, -sp / 4), 17: rot3(f, e, -sp / 2) };
  for (const m of [5, 9, 13, 17]) { P[m] = mcp[m]; P[m + 1] = add3(mcp[m], dirs[m], 0.03); P[m + 2] = add3(mcp[m], dirs[m], 0.055); P[m + 3] = add3(mcp[m], dirs[m], 0.075); }
  const td = o.thumbDir || rot3(f, e, rad(50));
  P[1] = add3(add3(w, e, 0.02), f, 0.02); P[2] = add3(add3(w, e, 0.04), f, 0.035); P[3] = add3(P[2], td, 0.025); P[4] = add3(P[2], td, 0.05);
  if (o.thumbTip) P[4] = o.thumbTip;
  if (o.indexTip) P[8] = o.indexTip;
  return P;
}

const ORDER = { 0: "nose", 2: "eyeL", 5: "eyeR", 7: "earL", 8: "earR", 9: "mouthL", 10: "mouthR", 11: "shL", 12: "shR", 13: "elbowL", 14: "elbowR",
  15: "wristL", 16: "wristR", 19: "indexL", 20: "indexR", 17: "indexL", 18: "indexR", 21: "indexL", 22: "indexR", 23: "hipL", 24: "hipR",
  25: "kneeL", 26: "kneeR", 27: "ankleL", 28: "ankleR", 29: "heelL", 30: "heelR", 31: "footL", 32: "footR", 1: "eyeL", 3: "eyeL", 4: "eyeR", 6: "eyeR" };

/**
 * opts: { technique, yaw (0 chính diện, 90 nghiêng), reps: [{...tham số kỹ thuật từng lần}], ball (true/false),
 *         vis (độ hiển thị cơ bản), noisePx, noiseW, legsHidden, brightness, seed, fps }
 */
function simulate(bt, o) {
  const r = rng(o.seed || 1);
  const rh = rng((o.seed || 1) + 7919); // dãy ngẫu nhiên riêng cho bàn tay (không làm đổi nhiễu khung xương)
  const fps = o.fps || 15, W = 1280, H = 720, S = 200; // pixel / mét
  const tech = o.technique;
  const period = 2.6, lead = 1.4;
  const T = lead + o.reps.length * period + 0.6;
  const times = [];
  for (let t = 0; t < T; t += 1 / fps) times.push(Math.round(t * 1e4) / 1e4);
  const yaw = rad(o.yaw ?? 60);
  const fwd = [Math.sin(yaw), 0, -Math.cos(yaw)], lat = [Math.cos(yaw), 0, Math.sin(yaw)];
  const toWorld = (p, rootX = 0) => [rootX + p[0] * fwd[0] + p[2] * lat[0], -p[1], p[0] * fwd[2] + p[2] * lat[2]];
  const cx = W * 0.42, gy = H * 0.97;
  const proj = (w) => [cx + S * w[0], gy + S * w[1]];
  const contactsT = o.reps.map((_, i) => lead + i * period + 1.2);
  function stateAt(t) {
    // lần chuyền gần nhất
    let i = 0, best = 1e9;
    contactsT.forEach((tc, j) => { if (Math.abs(t - tc) < best) { best = Math.abs(t - tc); i = j; } });
    const p = o.reps[i], tc = contactsT[i], dt = t - tc;
    const low = tech === "thap_tay";
    const lag = p.lag || 0;
    const sK = smooth((dt + 0.35 - lag) / 0.45); // duỗi gối
    const back = smooth((dt - 0.55) / 0.6);       // trở lại tư thế chuẩn bị
    const kneeT = lerp(lerp(p.knee, p.knee + p.dK, sK), p.knee, back);
    const st = { knee: kneeT, lean: lerp(lerp(p.lean, p.lean - 8, sK), p.lean, back), stance: p.stance * SEG.shW,
      headPitch: p.headPitch ?? (tech === "cao_tay" ? 35 : 0), footShift: (p.feet ?? 0) * Math.sin(2 * Math.PI * 1.4 * t) * (dt < 0 ? 1 : 0) };
    if (low) {
      const sA = smooth((dt + 0.3) / 0.55);
      st.phi = lerp(lerp(22, p.phiMax, sA), 22, back);
      st.elbow = p.elbow; st.wbend = 0; st.elbowLat = 0.13; st.wristLat = 0.045 * (p.wristGap ?? 1);
    } else {
      const sE = smooth((dt + 0.05) / 0.3);
      st.phi = lerp(lerp(p.phi, p.phi + 10, sE), p.phi, back);
      st.elbow = lerp(lerp(p.elbow, p.elbowTo, sE), p.elbow, back);
      st.wbend = lerp(lerp(p.wbend ?? 35, 8, sE), p.wbend ?? 35, back);
      st.elbowLat = 0.25 * (p.spread ?? 1); st.wristLat = 0.09 * (p.handGap ?? 1);
    }
    return { st, i, p, tc, dt };
  }
  const img = [], world = [], ks = [], hands = [];
  const ballObs = [];
  times.forEach((t, k) => {
    const { st, i, p, tc, dt } = stateAt(t);
    const P = pose(tech, st);
    const hipMid = [0, (P.hipL[1] + P.hipR[1]) / 2, 0];
    const frImg = [], frW = [];
    for (let j = 0; j < 33; j++) {
      const nm = ORDER[j];
      const wA = toWorld(P[nm]);
      const xy = proj(wA);
      const farSide = (nm.endsWith("R") ? -1 : 1) * Math.sin(yaw) < -0.3; // phía bị che khi quay nghiêng
      let v = (o.vis ?? 0.93) - (farSide ? 0.12 : 0) + 0.03 * gauss(r);
      if (o.legsHidden && /knee|ankle|heel|foot/.test(nm)) v = 0.05 + 0.05 * r();
      v = Math.max(0, Math.min(0.999, v));
      const np = o.noisePx ?? 2.5, nw = o.noiseW ?? 0.012;
      frImg.push([xy[0] + np * gauss(r), xy[1] + np * gauss(r), v]);
      const wl = toWorld([P[nm][0] - hipMid[0], P[nm][1] - hipMid[1], P[nm][2]]);
      frW.push([wl[0] + nw * gauss(r), wl[1] + nw * gauss(r), wl[2] + 2.5 * nw * gauss(r)]);
    }
    img.push(frImg); world.push(frW); ks.push(k);
    // Bàn tay (mô phỏng đầu ra MediaPipe Hands)
    let hd = null;
    if (o.hands !== false && rh() > (o.handMiss ?? 0.05)) {
      hd = { L: null, R: null, sL: 0, sR: 0 };
      const lowT = tech === "thap_tay";
      const mw = [(P.wristL[0] + P.wristR[0]) / 2, (P.wristL[1] + P.wristR[1]) / 2, 0];
      for (const [side, sg] of [["L", 1], ["R", -1]]) {
        const w = P["wrist" + side], el = P["elbow" + side];
        let f, opt = { spread: p.fingerSpread ?? 35 };
        if (lowT) {
          // thấp tay: các ngón hướng vào giữa (hai bàn tay chồng lên nhau), ngón cái song song theo cẳng tay
          const u = norm3([w[0] - el[0], w[1] - el[1], w[2] - el[2]]);
          f = rot3(u, [0, 0, -sg], rad(p.handsStack ?? 75));
          opt.thumbDir = p.thumbCross ? rot3(u, [0, 0, -sg], rad(p.thumbCross)) : u;
        } else {
          // cao tay: các ngón tay hướng về tâm bóng lúc chạm (hai bàn tay ôm bóng → đầu ngón cái/trỏ gần nhau, tạo tam giác);
          // handsFlat = hai bàn tay duỗi thẳng song song hướng lên (không tạo hình túi / tam giác)
          const Pc = pose(tech, stateAt(tc).st);
          const mwc = [(Pc.wristL[0] + Pc.wristR[0]) / 2, (Pc.wristL[1] + Pc.wristR[1]) / 2];
          const dv = [p.ballFwd ?? 0.07, p.ballUp ?? 0.1], dn = Math.hypot(...dv), D = p.palmD ?? 0.2;
          const cB = [mwc[0] + (dv[0] / dn) * D, mwc[1] + (dv[1] / dn) * D, 0];
          const shift = [w[0] - Pc["wrist" + side][0], w[1] - Pc["wrist" + side][1], 0]; // bóng đi theo tay quanh lúc chạm
          f = p.handsFlat ? norm3([0.3, 0.95, 0]) : norm3([cB[0] + shift[0] - w[0], cB[1] + shift[1] - w[1], cB[2] - w[2]]);
        }
        const pts = handPoints(w, f, sg, opt).map((q) => {
          const xy = proj(toWorld(q));
          const nh = o.handNoisePx ?? 0.8;
          return [xy[0] + nh * gauss(rh), xy[1] + nh * gauss(rh), 0];
        });
        hd[side] = pts; hd["s" + side] = Math.max(0, Math.min(1, (o.handScore ?? 0.9) + 0.03 * gauss(rh)));
      }
    }
    hands.push(hd);
    // Bóng
    if (o.ball !== false && Math.abs(dt) <= 0.75) {
      const Rb = 0.105;
      let c;
      if (tech === "thap_tay") {
        const w = P.wristL, e = P.elbowL;
        const u = p.contactU ?? 0.2;
        const q = [w[0] + u * (e[0] - w[0]), w[1] + u * (e[1] - w[1])];
        const d = [e[0] - w[0], e[1] - w[1]], n = Math.hypot(...d);
        // pháp tuyến hướng lên trên mặt cẳng tay
        let nn = [-d[1] / n, d[0] / n]; if (nn[1] < 0) nn = [-nn[0], -nn[1]];
        c = [q[0] + nn[0] * (Rb + 0.01), q[1] + nn[1] * (Rb + 0.01), p.ballLat ?? 0];
      } else {
        const fh = [P.nose[0], P.nose[1] + 0.09];
        c = [fh[0] + (p.ballFwd ?? 0.28), fh[1] + (p.ballUp ?? 0.12), 0];
      }
      // dùng vị trí tay tại đúng thời điểm tiếp xúc
      const Pc = pose(tech, stateAt(tc).st);
      if (tech === "thap_tay") {
        const w = Pc.wristL, e = Pc.elbowL, u = p.contactU ?? 0.2;
        const q = [w[0] + u * (e[0] - w[0]), w[1] + u * (e[1] - w[1])];
        const d = [e[0] - w[0], e[1] - w[1]], n = Math.hypot(...d);
        let nn = [-d[1] / n, d[0] / n]; if (nn[1] < 0) nn = [-nn[0], -nn[1]];
        c = [q[0] + nn[0] * (Rb + 0.01), q[1] + nn[1] * (Rb + 0.01), p.ballLat ?? 0];
      } else {
        const mw = [(Pc.wristL[0] + Pc.wristR[0]) / 2, (Pc.wristL[1] + Pc.wristR[1]) / 2];
        const dv = [p.ballFwd ?? 0.07, p.ballUp ?? 0.1], dn = Math.hypot(...dv);
        const D = p.palmD ?? 0.2; // khoảng cổ tay → tâm bóng: bóng nằm trên các đầu ngón tay
        c = [mw[0] + (dv[0] / dn) * D, mw[1] + (dv[1] / dn) * D, 0];
      }
      const g = 9.8;
      const vin = [-1.2, -3.5], vout = tech === "thap_tay" ? [p.vx ?? 1.8, p.vy ?? 5.0] : [p.vx ?? 3.0, p.vy ?? 4.6];
      const v = dt < 0 ? vin : vout;
      const pos = [c[0] + v[0] * dt, c[1] + v[1] * dt - 0.5 * g * dt * dt, c[2]];
      const wA = toWorld(pos);
      const xy = proj(wA);
      const jitter = p.ballJitter ?? 1.5;
      if (xy[1] > -20 && r() > (o.ballMiss ?? 0.08)) ballObs.push([t, [{ x: xy[0] + jitter * gauss(r), y: xy[1] + jitter * gauss(r), r: Rb * S * (1 + 0.03 * gauss(r)), score: 0.8, dnn: true }]]);
      else ballObs.push([t, []]);
    } else ballObs.push([t, []]);
  });
  const ball = bt.summarizeBall(ballObs, times.length, 0.55, "mô phỏng");
  const raw = { times, frame_idx: times.map((t) => Math.round(t * 30)), fps_video: 30, W, H,
    tracks: { 1: { k: ks, img, world, hands } }, ball, n_samples: times.length, people_frame_ratio: 1,
    image_quality: { brightness: o.brightness ?? 120, sharpness: o.sharpness ?? 90 }, notes: [], model: "mô phỏng" };
  const info = { rong: W, cao: H, fps: 30, thoi_luong: T };
  return { raw, info, contactsT };
}
