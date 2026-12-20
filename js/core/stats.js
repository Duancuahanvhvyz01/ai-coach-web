// Hàm thống kê/số học dùng chung (tương đương numpy/scipy trong bản Python).
export const NaN_ = Number.NaN;
export const isNum = (v) => typeof v === "number" && !Number.isNaN(v);

export function median(a) {
  const n = a.length;
  if (!n) return NaN;
  const s = Float64Array.from(a).sort();
  const h = n >> 1;
  return n % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
}
export function nanmedian(a) {
  const f = [];
  for (const v of a) if (isNum(v)) f.push(v);
  return median(f);
}
export function mean(a) {
  if (!a.length) return NaN;
  let s = 0;
  for (const v of a) s += v;
  return s / a.length;
}
export function nanmean(a) {
  let s = 0, n = 0;
  for (const v of a) if (isNum(v)) { s += v; n++; }
  return n ? s / n : NaN;
}
export function std(a) {
  // độ lệch chuẩn tổng thể (ddof = 0) như numpy.std
  const m = mean(a);
  let s = 0;
  for (const v of a) s += (v - m) * (v - m);
  return Math.sqrt(s / a.length);
}
export function nanmax(a) {
  let m = -Infinity, any = false;
  for (const v of a) if (isNum(v)) { any = true; if (v > m) m = v; }
  return any ? m : NaN;
}
export function nanmin(a) {
  let m = Infinity, any = false;
  for (const v of a) if (isNum(v)) { any = true; if (v < m) m = v; }
  return any ? m : NaN;
}
export const argmin = (a) => { let j = 0; for (let i = 1; i < a.length; i++) if (a[i] < a[j]) j = i; return j; };
export const argmax = (a) => { let j = 0; for (let i = 1; i < a.length; i++) if (a[i] > a[j]) j = i; return j; };
export const clip = (v, lo, hi) => (Number.isNaN(v) ? v : Math.min(hi, Math.max(lo, v)));
export const deg = (r) => (r * 180) / Math.PI;
export const rad = (d) => (d * Math.PI) / 180;
export const round = (v, d = 0) => {
  if (v === null || v === undefined || Number.isNaN(v)) return v;
  const p = 10 ** d;
  return Math.round(v * p) / p;
};

// numpy.interp: nội suy tuyến tính, giữ giá trị biên ngoài khoảng
export function interp(x, xp, fp) {
  if (x <= xp[0]) return fp[0];
  const n = xp.length;
  if (x >= xp[n - 1]) return fp[n - 1];
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (xp[m] <= x) lo = m; else hi = m;
  }
  const t = (x - xp[lo]) / (xp[hi] - xp[lo]);
  return fp[lo] + t * (fp[hi] - fp[lo]);
}

// numpy.searchsorted (side="left")
export function searchsorted(a, v) {
  let lo = 0, hi = a.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (a[m] < v) lo = m + 1; else hi = m;
  }
  return lo;
}

// numpy.gradient với tọa độ không đều (bậc 2 ở trong, bậc 1 ở biên)
export function gradient(f, x) {
  const n = f.length;
  const g = new Array(n);
  if (n < 2) return f.map(() => NaN);
  g[0] = (f[1] - f[0]) / (x[1] - x[0]);
  g[n - 1] = (f[n - 1] - f[n - 2]) / (x[n - 1] - x[n - 2]);
  for (let i = 1; i < n - 1; i++) {
    const hs = x[i] - x[i - 1], hd = x[i + 1] - x[i];
    g[i] = (hs * hs * f[i + 1] + (hd * hd - hs * hs) * f[i] - hd * hd * f[i - 1]) / (hs * hd * (hd + hs));
  }
  return g;
}

// numpy.polyfit (bình phương tối thiểu), trả hệ số bậc cao -> thấp
export function polyfit(x, y, degree) {
  const m = degree + 1;
  const A = Array.from({ length: m }, () => new Array(m).fill(0));
  const b = new Array(m).fill(0);
  for (let i = 0; i < x.length; i++) {
    const pw = [];
    for (let k = 0; k < m; k++) pw.push(x[i] ** k);
    for (let r = 0; r < m; r++) {
      b[r] += pw[r] * y[i];
      for (let c = 0; c < m; c++) A[r][c] += pw[r] * pw[c];
    }
  }
  // Khử Gauss có chọn trụ
  for (let c = 0; c < m; c++) {
    let p = c;
    for (let r = c + 1; r < m; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    [b[c], b[p]] = [b[p], b[c]];
    if (Math.abs(A[c][c]) < 1e-12) continue;
    for (let r = c + 1; r < m; r++) {
      const f = A[r][c] / A[c][c];
      for (let k = c; k < m; k++) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  const coef = new Array(m).fill(0);
  for (let r = m - 1; r >= 0; r--) {
    let s = b[r];
    for (let k = r + 1; k < m; k++) s -= A[r][k] * coef[k];
    coef[r] = Math.abs(A[r][r]) < 1e-12 ? 0 : s / A[r][r];
  }
  return coef.reverse();
}
export const polyval = (p, x) => p.reduce((acc, c) => acc * x + c, 0);

// scipy.signal.find_peaks(y, prominence=, distance=)
export function findPeaks(y, prominence, distance) {
  const n = y.length;
  let peaks = [];
  // cực đại cục bộ (xử lý đoạn bằng phẳng như scipy: lấy điểm giữa)
  let i = 1;
  while (i < n - 1) {
    if (y[i - 1] < y[i]) {
      let ahead = i + 1;
      while (ahead < n - 1 && y[ahead] === y[i]) ahead++;
      if (y[ahead] < y[i]) {
        peaks.push((i + ahead - 1) >> 1);
        i = ahead;
      }
    }
    i++;
  }
  // khoảng cách tối thiểu: ưu tiên đỉnh cao hơn
  if (distance > 1 && peaks.length) {
    const keep = new Array(peaks.length).fill(true);
    const order = peaks.map((_, j) => j).sort((a, b) => y[peaks[a]] - y[peaks[b]]);
    for (let oi = order.length - 1; oi >= 0; oi--) {
      const j = order[oi];
      if (!keep[j]) continue;
      let k = j - 1;
      while (k >= 0 && peaks[j] - peaks[k] < distance) { keep[k] = false; k--; }
      k = j + 1;
      while (k < peaks.length && peaks[k] - peaks[j] < distance) { keep[k] = false; k++; }
    }
    peaks = peaks.filter((_, j) => keep[j]);
  }
  // độ nổi bật
  return peaks.filter((p) => {
    let lmin = y[p];
    for (let k = p - 1; k >= 0; k--) { if (y[k] > y[p]) break; if (y[k] < lmin) lmin = y[k]; }
    let rmin = y[p];
    for (let k = p + 1; k < n; k++) { if (y[k] > y[p]) break; if (y[k] < rmin) rmin = y[k]; }
    return y[p] - Math.max(lmin, rmin) >= prominence;
  });
}

// Vector nhỏ
export const sub = (a, b) => a.map((v, i) => v - b[i]);
export const add = (a, b) => a.map((v, i) => v + b[i]);
export const mul = (a, s) => a.map((v) => v * s);
export const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
export const norm = (a) => Math.sqrt(dot(a, a));
export const mid = (a, b) => a.map((v, i) => (v + b[i]) / 2);
