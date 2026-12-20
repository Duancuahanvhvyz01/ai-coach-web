// So khớp phần ghép quỹ đạo bóng (JS) với bản Python trên cùng danh sách ứng viên bóng.
import fs from "node:fs";
import { summarizeBall } from "../js/core/balltrack.js";
const d = JSON.parse(fs.readFileSync(process.argv[2]));
const js = summarizeBall(d.obs, d.n, d.thr, "");
const py = d.res;
const errs = [];
if (js.n_points !== py.n_points) errs.push(`số điểm ${js.n_points} ≠ ${py.n_points}`);
js.track.forEach((p, i) => { const q = py.track[i]; if (!q || p.k !== q.k || Math.abs(p.x - q.x) > 0.011) errs.push(`điểm ${i}`); });
if (js.flights.length !== py.flights.length) errs.push(`số đường bay ${js.flights.length} ≠ ${py.flights.length}`);
js.flights.forEach((f, i) => { const g = py.flights[i]; for (const k of ["r2", "g_est", "launch_angle", "n_points", "ballistic"]) if (g && f[k] !== g[k]) errs.push(`đường bay ${i} ${k}: ${f[k]} ≠ ${g[k]}`); });
if (js.events.length !== py.events.length) errs.push(`số lần đổi chiều ${js.events.length} ≠ ${py.events.length}`);
console.log(`Bóng: ${js.n_points} điểm, ${js.flights.length} đường bay, ${js.n_ballistic} bay tự do → ${errs.length ? "KHÁC" : "KHỚP"}`);
errs.slice(0, 10).forEach((e) => console.log("  - " + e));
process.exit(errs.length ? 1 : 0);
