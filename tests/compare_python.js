// So khớp kết quả bản JavaScript với bản Python trên cùng dữ liệu khung xương.
// Chạy: node tests/compare_python.js <file_xuat_tu_python.json> ...
import fs from "node:fs";
import { analyzeTrack } from "../js/core/analysis.js";
import { evaluate } from "../js/core/evaluator.js";
import { buildFeedback } from "../js/core/feedback.js";

const cfg = (n) => JSON.parse(fs.readFileSync(new URL(`../config/${n}`, import.meta.url)));
const crit = cfg("tieu_chi.json"), grading = cfg("xep_loai.json"), params = cfg("phan_tich.json");
let bad = 0, checked = 0, maxDiff = 0;
const close = (a, b, tol) => (a === null && b === null) || (a !== null && b !== null && Math.abs(a - b) <= tol);
for (const file of process.argv.slice(2)) {
  const d = JSON.parse(fs.readFileSync(file));
  const raw = d.raw;
  for (const tr of Object.values(raw.tracks)) tr.k = tr.k.map(Number);
  for (const [key, py] of Object.entries(d.py)) {
    const [tid, tech] = key.split("|");
    const a = analyzeTrack(raw, d.info, tid, tech, params);
    const ev = evaluate(a, crit, params, grading, {});
    const fb = buildFeedback(ev);
    const errs = [];
    if (a.reps.length !== py.reps.length) errs.push(`số lần chuyền JS ${a.reps.length} ≠ Py ${py.reps.length}`);
    if (a.main_view !== py.main_view) errs.push(`góc quay ${a.main_view} ≠ ${py.main_view}`);
    if (a.contacts_source !== py.contacts_source) errs.push(`nguồn tiếp xúc ${a.contacts_source} ≠ ${py.contacts_source}`);
    for (const [k, s] of Object.entries(py.series_src)) if (a.series[k].source !== s) errs.push(`nguồn ${k} ${a.series[k].source} ≠ ${s}`);
    py.knee.forEach((v, i) => { const j = a.series.knee_angle.value[i]; const jj = Number.isNaN(j) ? null : j; if (!close(jj, v, 1e-6)) errs.push(`knee[${i}] ${jj} ≠ ${v}`); });
    py.elbow.forEach((v, i) => { const j = a.series.elbow_angle.value[i]; const jj = Number.isNaN(j) ? null : j; if (!close(jj, v, 1e-6)) errs.push(`elbow[${i}] ${jj} ≠ ${v}`); });
    py.reps.forEach((pr, n) => {
      const jr = a.reps[n];
      if (!jr) return;
      if (Math.abs(jr.t_tiep_xuc - pr.t) > 1e-6) errs.push(`lần ${n + 1}: t ${jr.t_tiep_xuc} ≠ ${pr.t}`);
      for (const ph of Object.keys(pr.giai_doan)) pr.giai_doan[ph].forEach((v, q) => { if (Math.abs(jr.giai_doan[ph][q] - v) > 1e-6) errs.push(`lần ${n + 1} ${ph}`); });
      for (const [m, pv] of Object.entries(pr.so_do)) {
        const jv = jr.so_do[m];
        checked++;
        if (!jv) { errs.push(`thiếu ${m}`); continue; }
        if (!close(jv.value, pv.value, 2e-3) || !close(jv.conf, pv.conf, 2e-3)) errs.push(`lần ${n + 1} ${m}: JS ${jv.value}/${jv.conf} ≠ Py ${pv.value}/${pv.conf}`);
        else if (jv.value !== null) maxDiff = Math.max(maxDiff, Math.abs(jv.value - pv.value));
      }
    });
    const pe = py.ev;
    if (ev.so_dat !== pe.so_dat || ev.so_chua_dat !== pe.so_chua_dat || ev.so_thieu !== pe.so_thieu) errs.push(`tổng hợp ${ev.so_dat}/${ev.so_chua_dat}/${ev.so_thieu} ≠ ${pe.so_dat}/${pe.so_chua_dat}/${pe.so_thieu}`);
    if (ev.xep_loai.ket_luan !== pe.xl) errs.push(`xếp loại "${ev.xep_loai.ket_luan}" ≠ "${pe.xl}"`);
    pe.crit.forEach(([st, reqs], ci) => {
      if (ev.tieu_chi[ci].ket_qua !== st) errs.push(`tiêu chí ${ci + 1}: ${ev.tieu_chi[ci].ket_qua} ≠ ${st}`);
      reqs.forEach(([rs, comps], ri) => comps.forEach(([ma, cs, mc], k) => {
        const jc = ev.tieu_chi[ci].yeu_cau[ri].thanh_phan[k];
        if (jc.ket_qua !== cs) errs.push(`${ma}: ${jc.ket_qua} ≠ ${cs}`);
        if (jc.minh_chung !== mc) errs.push(`${ma} minh chứng:\n   JS: ${jc.minh_chung}\n   Py: ${mc}`);
      }));
    });
    for (const k of Object.keys(py.fb)) if (JSON.stringify(fb[k]) !== JSON.stringify(py.fb[k])) errs.push(`nhận xét ${k} khác:\n   JS: ${JSON.stringify(fb[k]).slice(0, 300)}\n   Py: ${JSON.stringify(py.fb[k]).slice(0, 300)}`);
    console.log(`${file.split("/").pop()} ${key}: ${a.reps.length} lần, ${ev.so_dat}/${ev.so_chua_dat}/${ev.so_thieu} → ${errs.length ? "KHÁC " + errs.length : "KHỚP"}`);
    errs.slice(0, 12).forEach((e) => console.log("  - " + e));
    if (errs.length) bad++;
  }
}
console.log(`\nĐã so ${checked} số đo; chênh lệch lớn nhất ${maxDiff.toExponential(2)}; ${bad ? bad + " trường hợp khác" : "tất cả khớp"}`);
process.exit(bad ? 1 : 0);
