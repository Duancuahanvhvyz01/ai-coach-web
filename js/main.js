// AI COACH – giao diện website (HTML/JS thuần). Toàn bộ xử lý chạy trong trình duyệt.
import * as C from "./config.js";
import * as svc from "./service.js";
import * as S from "./core/storage.js";
import { PASS, FAIL, WARN, NODATA, WAIT_GV, Z_IN, Z_TOL, Z_NEAR, Z_OUT } from "./core/evaluator.js";
import { criteriaRows, measurementRows, repRows, overviewRows } from "./core/feedback.js";
import { PHASE_NAMES } from "./core/phases.js";
import { TRACKED, MEASURE_INFO } from "./core/texts.js";
import { probeVideo, quickScan, VideoError } from "./core/pipeline.js";
import { prepareOverlay, drawOverlay, sampleAt, exportAnnotatedVideo } from "./core/render.js";
import { angleFigure, ballFigure, plot, chartPng } from "./charts.js";
import { buildPdf, buildDocx } from "./report.js";

const PAGES = [
  ["tong-quan", "Tổng quan"], ["tai-video", "Tải video"], ["phan-tich", "Phân tích"], ["ket-qua", "Kết quả"],
  ["lich-su", "Lịch sử"], ["thong-ke", "Bảng thống kê"], ["cau-hinh", "Cấu hình đánh giá"], ["huong-dan", "Hướng dẫn quay video"],
];
const BADGE = { [PASS]: "b-pass", [WARN]: "b-warn", [FAIL]: "b-fail", [NODATA]: "b-nodata", [WAIT_GV]: "b-wait", "Bị loại": "b-excl" };
const ZONE_CLS = { [Z_IN]: "zone-ok", [Z_TOL]: "zone-ok", [Z_NEAR]: "zone-near", [Z_OUT]: "zone-out" };
const ZONE_MARK = { [Z_IN]: "✓", [Z_TOL]: "✓≈", [Z_NEAR]: "~", [Z_OUT]: "✗" };
const gradeNote = (xl) => (xl.loai === "Đạt" ? "ok" : xl.loai === "Chưa đạt" ? "err" : "info");
const MUC_XL = { chinh_thuc: "đủ 5/5 tiêu chí có bằng chứng", tam_tinh: "tạm tính – có tiêu chí thiếu dữ liệu", so_bo: "sơ bộ – độ tin cậy thấp", khong_xep_loai: "chưa đủ dữ liệu" };
const st = {
  technique: "thap_tay", upload: null, scan: null, speed: "Cân bằng", maxPeople: 2, ball: true, preferred: null,
  student: { ho_ten: "", lop: "", truong: "", giao_vien: "", ngay: "" },
  job: null, resultId: null, viewTid: null, tab: 0, cfgTab: 0, confirmDel: null,
};
const app = () => document.getElementById("app");
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const badge = (s) => `<span class="badge ${BADGE[s] || "b-nodata"}">${esc(s)}</span>`;
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const kpi = (lab, val, sub = "") => `<div class="kpi"><div class="lab">${esc(lab)}</div><div class="val">${esc(val)}</div><div class="sub">${esc(sub)}</div></div>`;
let renderToken = 0;
let cleanup = [];

function toast(msg, ms = 3500) {
  const d = document.createElement("div");
  d.className = "toast"; d.textContent = msg;
  document.body.appendChild(d);
  setTimeout(() => d.remove(), ms);
}
function download(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const slug = (s) => (s || "hoc_sinh").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "") || "hoc_sinh";

function stepbar(active) {
  const names = ["1. Chọn kỹ thuật", "2. Tải video", "3. Thiết lập", "4. Phân tích", "5. Kết quả"];
  return `<div class="stepbar">${names.map((n, i) => `<span class="${i + 1 === active ? "on" : i + 1 < active ? "done" : ""}">${n}</span>`).join("")}</div>`;
}

// ------------------------------------------------------------------ điều hướng
function current() { const h = location.hash.replace("#", ""); return PAGES.some(([k]) => k === h) ? h : "tong-quan"; }
function go(page) { if (location.hash === "#" + page) render(); else location.hash = page; }
function renderNav() {
  const cur = current();
  $("#nav").innerHTML = PAGES.map(([k, v]) => `<a href="#${k}" class="${k === cur ? "on" : ""}">${v}</a>`).join("");
  const j = st.job;
  $("#sideInfo").innerHTML = `Kỹ thuật đang chọn: <b>${esc(C.TECHNIQUES[st.technique])}</b>`
    + (st.resultId ? `<br>Kết quả đang xem: <code>${esc(st.resultId)}</code>` : "")
    + (j && j.running ? `<div class="side-job"><span class="spin"></span>Đang phân tích ${Math.round(j.progress * 100)}%</div>` : "");
}
async function render() {
  cleanup.forEach((f) => f()); cleanup = [];
  const token = ++renderToken;
  renderNav();
  $("#side").classList.remove("open");
  const page = current();
  const fn = { "tong-quan": pageOverview, "tai-video": pageUpload, "phan-tich": pageAnalysis, "ket-qua": pageResults,
    "lich-su": pageHistory, "thong-ke": pageStats, "cau-hinh": pageConfig, "huong-dan": pageGuide }[page];
  try {
    await fn(token);
  } catch (e) {
    console.error(e);
    if (token === renderToken) app().innerHTML = `<div class="note err"><b>Đã xảy ra lỗi:</b> ${esc(e.message || e)}</div>`;
  }
  window.scrollTo({ top: 0 });
}

// ================================================================== TRANG
function pageOverview() {
  const crit = C.criteria().ky_thuat;
  const card = (key) => `<div class="card"><span class="tag">5 tiêu chí</span><h3>${esc(crit[key].ten)}</h3>
    <div class="muted">${esc(crit[key].tieu_de_tai_lieu)}</div><ul>${crit[key].tieu_chi.map((c) => `<li>${esc(c.ten)}</li>`).join("")}</ul>
    <button class="primary big" data-pick="${key}">Đánh giá ${esc(crit[key].ten.toLowerCase())}</button></div>`;
  const steps = [
    ["Chọn kỹ thuật", "chuyền bóng thấp tay hoặc cao tay."],
    ["Tải video", "MP4, MOV hoặc WebM; xem trước và kiểm tra thông tin video."],
    ["Thiết lập", "chọn người cần phân tích (nếu có nhiều người), tốc độ xử lý, nhập thông tin học sinh."],
    ["Phân tích", "trình duyệt nhận diện cơ thể và bóng, hiển thị tiến trình và trạng thái nhận diện."],
    ["Kết quả", "AI tự động chấm 5 tiêu chí, tự sinh nhận xét và xếp loại ngay sau khi phân tích – không cần thao tác thêm; kết quả tự lưu vào Lịch sử, Bảng thống kê và xuất được PDF/Word."],
  ];
  app().innerHTML = `
    <div class="hero"><h1>AI COACH</h1><p>Hệ thống hỗ trợ giáo viên và học sinh lớp 10 đánh giá kỹ thuật chuyền bóng chuyền từ video:
      nhận diện người tập, theo dõi khớp cơ thể và quả bóng, tính góc khớp theo thời gian, tách các giai đoạn động tác và
      đối chiếu với bộ tiêu chí của nhà trường. Video được xử lý ngay trên máy của bạn, không gửi lên máy chủ.</p></div>
    <div class="grid g2">${card("thap_tay")}${card("cao_tay")}</div>
    <h3 style="margin-top:22px">Hướng dẫn sử dụng</h3>
    ${steps.map(([a, b], i) => `<div class="step"><div class="num">${i + 1}</div><div><b style="color:var(--navy)">${a}</b> – ${b}</div></div>`).join("")}
    <div class="note info"><b>Hệ thống đo được gì?</b> Góc gối, góc khuỷu tay, độ ngả thân, độ rộng chân, khoảng cách hai cổ tay,
      vị trí tay so với vai và đầu, biến thiên góc theo thời gian, quỹ đạo bóng; <b>bàn tay và ngón tay</b> (MediaPipe Hands: hai bàn tay đặt chồng,
      ngón cái song song, hình tam giác ngón cái – ngón trỏ, chạm bóng bằng ngón tay); hướng mặt theo bóng, vị trí đón bóng, hướng – độ cao – độ lệch
      đường bóng, số lần bóng đến mục tiêu. Một số nội dung là <b>ước lượng gián tiếp</b> (ghi rõ trên kết quả, độ tin cậy thấp hơn).
      Nội dung không quan sát được trong video ghi "Chưa đủ dữ liệu quan sát" – không bao giờ bị tính là Chưa đạt và không chặn kết quả.</div>
    ${compatNote()}`;
  $$("[data-pick]").forEach((b) => (b.onclick = () => { st.technique = b.dataset.pick; go("tai-video"); }));
}

function compatNote() {
  const miss = [];
  if (typeof WebAssembly === "undefined") miss.push("WebAssembly");
  if (typeof OffscreenCanvas === "undefined") miss.push("OffscreenCanvas");
  if (!window.indexedDB) miss.push("IndexedDB");
  if (location.protocol === "file:") {
    return `<div class="note err"><b>Website đang được mở trực tiếp từ file.</b> Trình duyệt chặn chạy mô hình AI theo cách này.
      Hãy mở bằng file khởi động <code>chay_web</code> trong thư mục, hoặc đưa lên GitHub Pages (xem README).</div>`;
  }
  return miss.length ? `<div class="note err">Trình duyệt thiếu: ${miss.join(", ")}. Hãy dùng Chrome, Edge, Firefox hoặc Safari bản mới.</div>` : "";
}

// ------------------------------------------------------------------ Tải video
function cameraGuide() {
  return `<ul>
    <li><b>Góc quay tốt nhất:</b> đặt camera <b>nghiêng (bên hông) hoặc chéo 30°–45°</b> so với hướng người tập, ngang tầm hông, cố định trên giá/tựa chắc. Góc này đo tốt góc gối, góc khuỷu, độ ngả thân, vị trí bóng trên cẳng tay và góc bay của bóng.</li>
    <li><b>Muốn đánh giá độ rộng chân, độ khép hai cẳng tay, độ cân đối hai vai:</b> quay thêm một video <b>chính diện hoặc sau lưng</b>.</li>
    <li><b>Khoảng cách:</b> 3–6 m, thấy <b>toàn thân từ đầu đến bàn chân</b> và cả đường bay của bóng sau khi chuyền; người tập chiếm khoảng 50–80% chiều cao khung hình.</li>
    <li><b>Ánh sáng:</b> đủ sáng, không quay ngược nắng/ngược đèn; trang phục khác màu nền.</li>
    <li><b>Thiết lập máy:</b> quay ngang, 30–60 khung hình/giây, không zoom, không lia máy. Nên quay định dạng MP4 (H.264) để mọi trình duyệt đọc được.</li>
    <li><b>Trong khung hình:</b> chỉ nên có người tập (và người tung bóng ở xa). Mỗi video nên có 5 lần chuyền liên tục.</li></ul>
    <div class="note">Mọi số đo từ một camera là số đo 2D trên hình chiếu hoặc ước lượng 3D của mô hình. Khi góc quay không phù hợp với một phép đo, hệ thống hạ độ tin cậy và ghi "Chưa đủ dữ liệu" thay vì đưa ra kết luận.</div>`;
}

function videoWarnings(i) {
  const w = [];
  const maxS = C.params().thoi_luong_toi_da_giay ?? 180;
  if (i.thoi_luong > maxS) w.push(`Video dài – hệ thống chỉ phân tích ${maxS} giây đầu.`);
  if (Math.min(i.rong_goc, i.cao_goc) < 480) w.push("Độ phân giải thấp (< 480p) – nhận diện kém chính xác.");
  if (i.fps && i.fps < 24) w.push("Tốc độ khung hình thấp – khó bắt thời điểm chạm bóng.");
  return w;
}

async function setFile(file) {
  if (st.upload?.url) URL.revokeObjectURL(st.upload.url);
  st.scan = null; st.preferred = null;
  st.upload = { file, name: file.name, url: URL.createObjectURL(file), info: null, error: null, loading: true };
  render();
  try {
    if (/\.avi$/i.test(file.name)) throw new VideoError("Trình duyệt không đọc được video AVI. Hãy chuyển sang MP4 (ví dụ bằng ứng dụng quay/biên tập trên điện thoại hoặc phần mềm HandBrake).");
    st.upload.info = await probeVideo(file);
  } catch (e) {
    st.upload.error = e.message || String(e);
  }
  st.upload.loading = false;
  if (current() === "tai-video") render();
}

function pageUpload() {
  const u = st.upload, P = C.params(), presets = P.toc_do_xu_ly, pr = presets[st.speed];
  const running = st.job && st.job.running;
  let fileBlock = `<div class="drop" id="drop"><b>Kéo thả video vào đây hoặc bấm để chọn file</b>
      <div class="muted">MP4, MOV, M4V, WebM – nên dùng MP4 (H.264). Video không rời khỏi máy của bạn.</div></div>
      <input type="file" id="file" accept="video/mp4,video/quicktime,video/webm,video/x-m4v,.mp4,.mov,.m4v,.webm,.avi" hidden>`;
  if (u) {
    const i = u.info;
    let infoHtml;
    if (u.loading) infoHtml = `<div class="loading"><span class="spin"></span>Đang đọc thông tin video…</div>`;
    else if (u.error) infoHtml = `<div class="note err">Không đọc được video: ${esc(u.error)}</div>`;
    else infoHtml = `<b>${esc(u.name)}</b><div class="grid g2" style="margin-top:8px">
        ${kpi("Thời lượng", `${i.thoi_luong.toFixed(1)} s`)}${kpi("Độ phân giải", `${i.rong_goc}×${i.cao_goc}`)}
        ${kpi("Dung lượng", `${i.dung_luong_mb.toFixed(1)} MB`)}${kpi("Tốc độ khung hình", i.fps ? `${i.fps.toFixed(0)} fps` : "không rõ")}</div>
        ${videoWarnings(i).map((w) => `<div class="note">${esc(w)}</div>`).join("")}`;
    fileBlock = `<div class="grid g32"><div>${u.error ? "" : `<video src="${u.url}" controls playsinline></video>`}</div>
      <div>${infoHtml}<div class="row" style="margin-top:10px"><button id="delVid" class="danger">Xóa video</button><button id="otherVid">Tải video khác</button></div></div></div>
      <input type="file" id="file" accept="video/*,.mp4,.mov,.m4v,.webm,.avi" hidden>`;
  }
  const ok = u && !u.loading && !u.error;
  let scanBlock = "";
  if (ok) {
    const sc = st.scan;
    let right = `<span class="muted">Không bắt buộc: nếu bỏ qua, hệ thống tự chọn người xuất hiện nhiều và rõ nhất.</span>`;
    let pick = "";
    if (sc && sc.loading) right = `<span class="spin"></span>Đang quét 3 giây đầu…`;
    else if (sc && sc.error) right = `<div class="note err">Không quét được video: ${esc(sc.error)}</div>`;
    else if (sc && !sc.anh) right = `<div class="note">Không phát hiện người trong 3 giây đầu video. Kiểm tra ánh sáng, khoảng cách và góc quay.</div>`;
    else if (sc) {
      right = `<img class="full" src="${sc.anh}" alt="Các ID phát hiện được"><div class="muted">Các ID phát hiện được ở đầu video</div>`;
      pick = `<label class="f" style="margin-top:10px"><span>Người cần phân tích</span><select id="pref">
        <option value="">Tự động (người xuất hiện nhiều nhất, rõ nhất)</option>
        ${sc.ids.map((x) => `<option value="${x.id}" ${st.preferred === x.id ? "selected" : ""}>ID ${x.id}</option>`).join("")}</select></label>
        <div class="muted">Sau khi phân tích vẫn có thể đổi ID ở trang Kết quả.</div>`;
    }
    scanBlock = `<h5>Chọn người cần phân tích (khi video có nhiều người)</h5>
      <div class="grid g32" style="grid-template-columns:minmax(0,1fr) minmax(0,2fr)"><div><button id="scanBtn" ${sc && sc.loading ? "disabled" : ""}>Quét người trong video</button>${pick}</div><div>${right}</div></div>`;
  }
  const s = st.student;
  app().innerHTML = `${stepbar(!u ? 1 : 3)}
    <h2>Tải video và thiết lập phân tích</h2>
    <h4>Bước 1 – Chọn kỹ thuật cần đánh giá</h4>
    <div class="radio-cards">${Object.entries(C.TECHNIQUES).map(([k, v]) => `<label class="${st.technique === k ? "on" : ""}"><input type="radio" name="tech" value="${k}" ${st.technique === k ? "checked" : ""}>${v}</label>`).join("")}</div>
    <h4>Bước 2 – Tải video lên</h4>${fileBlock}
    <h4>Bước 3 – Thiết lập phân tích</h4>
    <div class="grid g3">
      <label class="f"><span>Tốc độ xử lý</span><select id="speed">${Object.keys(presets).map((k) => `<option ${k === st.speed ? "selected" : ""}>${k}</option>`).join("")}</select>
        <span class="muted">Phân tích ${pr.fps_phan_tich} khung/giây · mô hình ${pr.mo_hinh} · ảnh ${pr.chieu_rong_xu_ly} px${pr.mo_hinh === "heavy" ? " · cần Internet để tải mô hình lớn" : ""}</span></label>
      <label class="f"><span>Số người tối đa cần nhận diện</span><input type="number" id="maxp" min="1" max="4" value="${st.maxPeople}"></label>
      <label class="f"><span>Theo dõi quả bóng</span><select id="ball"><option value="1" ${st.ball ? "selected" : ""}>Bật (YOLOX trong trình duyệt)</option><option value="0" ${st.ball ? "" : "selected"}>Tắt</option></select></label>
    </div>
    <details><summary>Thông tin học sinh (in trên báo cáo)</summary><div class="grid g3" style="margin-top:10px">
      ${[["ho_ten", "Họ và tên học sinh"], ["lop", "Lớp"], ["truong", "Trường"], ["giao_vien", "Giáo viên đánh giá"], ["ngay", "Ngày kiểm tra"]]
        .map(([k, l]) => `<label class="f"><span>${l}</span><input type="text" data-hs="${k}" value="${esc(s[k])}"></label>`).join("")}</div></details>
    ${scanBlock}
    <details><summary>Hướng dẫn góc quay, ánh sáng và khoảng cách ghi hình</summary>${cameraGuide()}</details>
    <h4>Bước 4 – Phân tích video</h4>
    <button class="primary big" id="startBtn" ${!ok || running ? "disabled" : ""}>BẮT ĐẦU PHÂN TÍCH</button>
    <div class="muted" style="margin-top:6px">${running ? "Đang có một video được phân tích – hãy đợi xong." : !ok ? "Hãy tải một video hợp lệ để bắt đầu." : "Quá trình chạy trên máy của bạn; video dài 1 phút mất khoảng 1–4 phút tùy cấu hình máy."}</div>
    ${compatNote()}`;

  const fileInput = $("#file");
  fileInput.onchange = () => fileInput.files[0] && setFile(fileInput.files[0]);
  const drop = $("#drop");
  if (drop) {
    drop.onclick = () => fileInput.click();
    drop.ondragover = (e) => { e.preventDefault(); drop.classList.add("over"); };
    drop.ondragleave = () => drop.classList.remove("over");
    drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove("over"); const f = e.dataTransfer.files[0]; if (f) setFile(f); };
  }
  $("#delVid") && ($("#delVid").onclick = () => { URL.revokeObjectURL(st.upload.url); st.upload = null; st.scan = null; render(); });
  $("#otherVid") && ($("#otherVid").onclick = () => fileInput.click());
  $$("input[name=tech]").forEach((r) => (r.onchange = () => { st.technique = r.value; render(); }));
  $("#speed").onchange = (e) => { st.speed = e.target.value; render(); };
  $("#maxp").onchange = (e) => { st.maxPeople = Math.max(1, Math.min(4, Number(e.target.value) || 2)); };
  $("#ball").onchange = (e) => { st.ball = e.target.value === "1"; };
  $$("[data-hs]").forEach((inp) => (inp.oninput = () => { st.student[inp.dataset.hs] = inp.value; }));
  $("#pref") && ($("#pref").onchange = (e) => { st.preferred = e.target.value ? Number(e.target.value) : null; });
  $("#scanBtn") && ($("#scanBtn").onclick = async () => {
    st.scan = { loading: true }; render();
    try {
      const p = C.params().toc_do_xu_ly[st.speed];
      st.scan = await quickScan(u.file, u.info, 3.0, p.mo_hinh === "heavy" ? "full" : p.mo_hinh, p.fps_phan_tich, p.chieu_rong_xu_ly, st.maxPeople);
    } catch (e) { st.scan = { error: e.message || String(e) }; }
    if (current() === "tai-video") render();
  });
  $("#startBtn").onclick = startAnalysis;
}

function startAnalysis() {
  const u = st.upload;
  const signal = { cancelled: false };
  const job = (st.job = { running: true, progress: 0, stage: "Đang chuẩn bị", stats: {}, error: null, signal, started: performance.now() });
  const onProgress = (p, stage, stats) => {
    job.progress = p; if (stage) job.stage = stage; Object.assign(job.stats, stats || {});
    updateProgressPanel(); renderNav();
  };
  svc.runAnalysis({ file: u.file, info: u.info, technique: st.technique, speed: st.speed, maxPeople: st.maxPeople, ball: st.ball,
    student: { ...st.student }, preferredId: st.preferred }, onProgress, signal)
    .then((id) => {
      job.running = false; job.doneId = id; st.resultId = id; st.viewTid = null; st.tab = 0;
      toast("Phân tích xong – kết quả đã được chấm, nhận xét và lưu tự động.");
      go("ket-qua"); // chuyển thẳng sang trang kết quả, không cần thao tác thêm
    })
    .catch((e) => {
      job.running = false;
      job.error = e instanceof svc.Cancelled ? "Đã hủy phân tích." : e instanceof VideoError ? e.message : `Lỗi khi phân tích: ${e.message || e}`;
      console.error(e);
      if (current() === "phan-tich") render(); else renderNav();
    });
  go("phan-tich");
}
window.addEventListener("beforeunload", (e) => { if (st.job && st.job.running) { e.preventDefault(); e.returnValue = ""; } });

function progressPanel() {
  const j = st.job;
  if (j.error) return `<div class="note err">${esc(j.error)}</div><button onclick="location.hash='tai-video'">Quay lại trang Tải video</button>`;
  return `<div class="card" id="prog"><div class="row"><b id="pgStage" class="grow"></b><span id="pgPct"></span></div>
    <div class="progress" style="margin:10px 0"><div id="pgBar"></div></div>
    <div class="grid g4" id="pgKpi"></div><div id="pgWarn"></div>
    <div class="row" style="margin-top:12px"><button id="cancelBtn" class="danger">Hủy phân tích</button>
    <span class="muted">Bạn có thể chuyển sang trang khác trong website; quá trình phân tích vẫn tiếp tục. Không đóng hoặc tải lại trang.</span></div></div>`;
}
function updateProgressPanel() {
  const j = st.job;
  if (!j || !$("#prog")) return;
  const s = j.stats;
  $("#pgStage").textContent = j.stage;
  $("#pgPct").textContent = `${Math.round(j.progress * 100)}%`;
  $("#pgBar").style.width = `${Math.round(j.progress * 100)}%`;
  $("#pgKpi").innerHTML = kpi("Khung hình đã xử lý", `${s.khung_da_xu_ly || 0}${s.tong_khung_lay_mau ? "/" + s.tong_khung_lay_mau : ""}`)
    + kpi("Trạng thái nhận diện cơ thể", s.so_nguoi_khung_nay ? "Đã thấy người" : "Chưa thấy người")
    + kpi("Tỉ lệ khung có người", `${Math.round((s.ty_le_khung_co_nguoi || 0) * 100)}%`)
    + kpi("Bóng ở khung hiện tại", s.bong_khung_nay ? "Có" : "Không");
  $("#pgWarn").innerHTML = (s.khung_da_xu_ly || 0) > 30 && (s.ty_le_khung_co_nguoi ?? 1) < 0.2
    ? `<div class="note">Rất ít khung hình phát hiện được người – video có thể quá tối, quá xa hoặc người bị che.</div>` : "";
}

// ------------------------------------------------------------------ Phân tích
function attachPlayer(container, blob, raw, analysis) {
  if (!blob) { container.innerHTML = `<div class="note">Video gốc không được lưu trong trình duyệt (bộ nhớ đầy) – chỉ còn ảnh minh chứng và số đo.</div>`; return; }
  const url = URL.createObjectURL(blob);
  container.innerHTML = `<div class="player"><video src="${url}" controls playsinline muted></video><canvas width="${raw.W}" height="${raw.H}"></canvas></div>`;
  const v = $("video", container), cv = $("canvas", container), ctx = cv.getContext("2d");
  const prep = prepareOverlay(raw, analysis);
  let stop = false;
  const draw = () => { ctx.clearRect(0, 0, cv.width, cv.height); drawOverlay(ctx, prep, sampleAt(raw.times, v.currentTime)); };
  const loop = () => { if (stop) return; draw(); if ("requestVideoFrameCallback" in v) v.requestVideoFrameCallback(loop); else requestAnimationFrame(loop); };
  v.addEventListener("loadeddata", draw);
  v.addEventListener("seeked", draw);
  v.addEventListener("play", loop);
  cleanup.push(() => { stop = true; v.pause(); URL.revokeObjectURL(url); });
}

const fmtV = (m, unit) => (!m || m.value === null || m.value === undefined ? "—" : `${m.value.toFixed(0)}${unit}` + (m.conf >= 0.5 ? "" : " (tin cậy thấp)"));

async function pageAnalysis(token) {
  const j = st.job;
  if (j && (j.running || (j.error && !st.resultId) || (j.error && j.errorShown !== true))) {
    app().innerHTML = `${stepbar(4)}<h2>Phân tích video</h2>${progressPanel()}`;
    if (j.error) j.errorShown = true;
    updateProgressPanel();
    $("#cancelBtn") && ($("#cancelBtn").onclick = () => { j.signal.cancelled = true; toast("Đang dừng…"); });
    return;
  }
  if (!st.resultId) { app().innerHTML = `${stepbar(4)}<h2>Phân tích video</h2><div class="note info">Chưa có video nào được phân tích. Hãy vào trang <a href="#tai-video">Tải video</a>.</div>`; return; }
  app().innerHTML = `<div class="loading"><span class="spin"></span>Đang tải kết quả…</div>`;
  const { meta, raw, analysis } = await svc.evaluateSaved(st.resultId, st.viewTid);
  const blob = await S.getVideo(st.resultId);
  if (token !== renderToken) return;
  const tid = analysis.track_id, q = analysis.quality, b = meta.bong;
  const rows = analysis.reps.map((r) => {
    const g = r.giai_doan, m = r.so_do;
    return `<tr><td>${r.lan}</td><td>${r.t_tiep_xuc.toFixed(2)}</td><td>${esc(r.nguon_tiep_xuc)}</td><td>${g.chuan_bi[0].toFixed(2)}–${g.chuan_bi[1].toFixed(2)}</td>
      <td>${g.thuc_hien_luc[0].toFixed(2)}–${g.thuc_hien_luc[1].toFixed(2)}</td><td>${g.ket_thuc[0].toFixed(2)}–${g.ket_thuc[1].toFixed(2)}</td>
      <td>${fmtV(m.knee_angle, "°")}</td><td>${fmtV(m.knee_extension_range, "°")}</td><td>${fmtV(m.elbow_angle_at_contact, "°")}</td><td>${fmtV(m.torso_lean, "°")}</td></tr>`;
  }).join("");
  app().innerHTML = `${stepbar(4)}<h2>Phân tích video</h2>
    ${j && j.error ? `<div class="note err">${esc(j.error)}</div>` : ""}
    <div class="grid g32"><div><h4 style="margin-top:0">Video có khung xương AI – ID ${tid}</h4><div id="player"></div>
      <div class="muted" style="margin-top:6px">Màu khung xương = giai đoạn: xanh dương – chuẩn bị, cam – tiếp xúc, xanh lá – thực hiện lực, xám – kết thúc. Vòng vàng = bóng. Người khác vẽ màu xám nhạt.</div></div>
    <div><h4 style="margin-top:0">Trạng thái nhận diện</h4><div class="scroll"><table class="t light"><tr><th>Hạng mục</th><th>Kết quả</th></tr>
      <tr><td>Người phát hiện</td><td>${meta.nguoi.length} ID (${meta.nguoi.slice(0, 6).map((p) => p.id).join(", ")})</td></tr>
      <tr><td>Người được phân tích</td><td>ID ${tid} – xuất hiện ${(q.ty_le_xuat_hien * 100).toFixed(0)}% thời lượng</td></tr>
      <tr><td>Góc quay chủ yếu</td><td>${esc(analysis.main_view)} (góc xoay thân ≈ ${(analysis.yaw_median || 0).toFixed(0)}°)</td></tr>
      <tr><td>Góc gối</td><td>đo được ${(q.ty_le_do_duoc_goc_goi * 100).toFixed(0)}% khung · nguồn ${q.nguon_goc_goi} · tin cậy ${q.do_tin_cay_goc_goi}</td></tr>
      <tr><td>Góc khuỷu tay</td><td>đo được ${(q.ty_le_do_duoc_goc_khuyu * 100).toFixed(0)}% khung · nguồn ${q.nguon_goc_khuyu} · tin cậy ${q.do_tin_cay_goc_khuyu}</td></tr>
      <tr><td>Bóng</td><td>${esc(b.status)} – thấy bóng ở ${((b.coverage || 0) * 100).toFixed(0)}% khung, ${b.n_ballistic || 0} đoạn bay tự do</td></tr>
      <tr><td>Lần chuyền phát hiện</td><td>${analysis.reps.length} (thời điểm tiếp xúc từ ${esc(analysis.contacts_source)})</td></tr>
      <tr><td>Xử lý</td><td>${meta.video.rong}×${meta.video.cao} px · ${meta.thiet_lap.fps_phan_tich} khung/giây · mô hình ${esc(meta.thiet_lap.mo_hinh_da_dung)} · ${meta.thoi_gian_xu_ly_s} s</td></tr>
      </table></div>
      ${q.warnings.map((w) => `<div class="note">${esc(w)}</div>`).join("")}${(meta.nhat_ky || []).map((w) => `<div class="note info">${esc(w)}</div>`).join("")}
      ${meta.nguoi.length > 1 ? `<label class="f" style="margin-top:10px"><span>Xem người khác</span><select id="tidSel">${meta.nguoi.map((p) => `<option value="${p.id}" ${p.id === tid ? "selected" : ""}>ID ${p.id} – ${p.so_khung} khung</option>`).join("")}</select></label>` : ""}
    </div></div>
    <h4>Góc khớp theo thời gian</h4>
    <div class="row chips"><label><input type="checkbox" data-s="knee_angle" checked>Góc gối</label><label><input type="checkbox" data-s="elbow_angle" checked>Góc khuỷu tay</label>
      <label><input type="checkbox" data-s="torso_lean">Góc ngả thân</label><label class="grow" style="justify-content:flex-end"><input type="checkbox" id="other">Hiện cả 2D và 3D</label></div>
    <div id="chart"></div>
    <div class="muted">Nền màu = giai đoạn động tác; vạch đỏ đứt = thời điểm tiếp xúc bóng. 2D = góc trên hình chiếu video; 3D = ước lượng chiều sâu của MediaPipe (không phải đo 3D thực). Nét liền = nguồn được dùng để đánh giá.</div>
    <h4>Các giai đoạn của từng lần chuyền</h4>
    ${analysis.reps.length ? `<div class="scroll"><table class="t"><tr><th>Lần</th><th>Tiếp xúc (s)</th><th>Nguồn xác định</th><th>Chuẩn bị (s)</th><th>Thực hiện lực (s)</th><th>Kết thúc (s)</th><th>Góc gối chuẩn bị</th><th>Biên độ duỗi gối</th><th>Góc khuỷu lúc chạm</th><th>Ngả thân</th></tr>${rows}</table></div>`
      : `<div class="note">Không xác định được lần chuyền nào: không thấy bóng chạm tay và cũng không nhận ra nhịp nâng tay/duỗi khuỷu rõ ràng. Các tiêu chí theo giai đoạn sẽ ở trạng thái "Chưa đủ dữ liệu".</div>`}
    <div style="margin-top:16px"><button class="primary" onclick="location.hash='ket-qua'">Xem kết quả đánh giá →</button></div>`;
  attachPlayer($("#player"), blob, raw, analysis);
  const redraw = () => {
    const names = $$("[data-s]").filter((c) => c.checked).map((c) => c.dataset.s);
    if (names.length) plot($("#chart"), angleFigure(analysis, names, $("#other").checked)); else window.Plotly.purge($("#chart"));
  };
  $$("[data-s], #other").forEach((c) => (c.onchange = redraw));
  redraw();
  $("#tidSel") && ($("#tidSel").onchange = (e) => { st.viewTid = Number(e.target.value); render(); });
}

// ------------------------------------------------------------------ Kết quả
function criteriaTable(ev) {
  return `<div class="scroll"><table class="t"><tr><th style="width:42px">STT</th><th style="width:17%">Tiêu chí</th><th style="width:130px">Kết quả</th><th style="width:27%">Số liệu đo</th><th>Nhận xét của AI</th></tr>
    ${criteriaRows(ev).map((r) => `<tr><td>${r.stt}</td><td><b>${esc(r.ten)}</b></td><td>${badge(r.ket_qua)}<div class="muted" style="margin-top:4px">Tin cậy: ${esc(r.muc_tin_cay || "—")}</div></td><td class="ev">${esc(r.minh_chung)}</td><td class="ev">${esc(r.nhan_xet)}</td></tr>`).join("")}</table></div>`;
}

function repTable(ev) {
  const rows = repRows(ev);
  if (!rows.length) return `<div class="note info">Không xác định được lần chuyền nào – các nội dung theo giai đoạn ghi "Chưa đủ dữ liệu quan sát" (không phải Chưa đạt).</div>`;
  const h = ev.lan_chuyen.tong_hop;
  return `<div class="muted">${h.dat} lần đạt · ${h.can_cai_thien} lần cần cải thiện · ${h.chua_dat} lần chưa đạt · ${h.khong_du_du_lieu} lần không đủ dữ liệu${h.bi_loai ? ` · ${h.bi_loai} lần giáo viên loại` : ""}${h.tu_dong_loai ? ` (hệ thống tự loại ${h.tu_dong_loai} lần không hợp lệ khỏi tổng hợp)` : ""}</div>
    <div class="scroll"><table class="t light"><tr><th>Lần</th><th>Tiếp xúc (s)</th><th>Nguồn xác định</th><th>Kết quả lần</th><th>Chi tiết phép đo</th><th>Ghi chú</th></tr>
    ${rows.map((r) => `<tr><td>${esc(r.lan)}</td><td>${esc(r.t)}</td><td>${esc(r.nguon)}</td><td>${badge(r.ket_qua)}</td><td>${esc(r.chi_tiet)}</td><td class="ev">${esc(r.ly_do)}</td></tr>`).join("")}</table></div>`;
}

const listHtml = (items, empty) => `<ul class="fb">${(items.length ? items : [empty]).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;

async function pageResults(token) {
  if (!st.resultId) { app().innerHTML = `${stepbar(5)}<div class="note info">Chưa có kết quả. Hãy phân tích một video hoặc mở kết quả cũ trong trang <a href="#lich-su">Lịch sử</a>.</div>`; return; }
  app().innerHTML = `<div class="loading"><span class="spin"></span>Đang tính kết quả…</div>`;
  const R = await svc.evaluateSaved(st.resultId, st.viewTid);
  if (token !== renderToken) return;
  const { meta, analysis, ev, fb } = R;
  const tid = analysis.track_id, xl = ev.xep_loai, lc = ev.lan_chuyen.tong_hop;
  const tabs = ["Chi tiết từng phép đo", "Video & biểu đồ", "Xuất báo cáo PDF / Word", "Điều chỉnh của giáo viên (không bắt buộc)"];
  app().innerHTML = `${stepbar(5)}
    <div class="row"><h2 class="grow" style="margin:0">Kết quả đánh giá tự động – ${esc(meta.ten_ky_thuat)}</h2>
      ${meta.nguoi.length > 1 ? `<select id="tidSel" style="width:auto">${meta.nguoi.map((p) => `<option value="${p.id}" ${p.id === tid ? "selected" : ""}>ID ${p.id}</option>`).join("")}</select>` : ""}</div>
    <div class="muted" style="margin:4px 0 12px">${esc(meta.video.ten_file)} · ${esc(meta.tao_luc)} · <span class="saved">✓ Đã lưu tự động vào Lịch sử và Bảng thống kê</span></div>

    <h3 class="sec">A. Tổng quan kết quả</h3>
    <div class="grid g4">${kpi("Tên học sinh", meta.hoc_sinh?.ho_ten || "(chưa nhập)", meta.hoc_sinh?.lop ? "Lớp " + meta.hoc_sinh.lop : "")}
      ${kpi("Kỹ thuật", ev.ky_thuat)}
      ${kpi("Tổng số lần chuyền", lc.tong, `${ev.so_lan_dung_danh_gia} lần hợp lệ dùng để đánh giá`)}
      ${kpi("Số lần thực hiện đạt", `${lc.dat}/${ev.so_lan_dung_danh_gia || 0}`, `${lc.can_cai_thien} cần cải thiện · ${lc.chua_dat} chưa đạt`)}
      ${kpi("Tiêu chí đạt", `${ev.so_dat}/5`, ev.ty_le_hoan_thanh === null ? "chưa có tiêu chí đủ bằng chứng" : `tỷ lệ đạt ${ev.ty_le_hoan_thanh.toFixed(0)}% trên ${ev.so_tieu_chi_ket_luan} tiêu chí đủ bằng chứng`)}
      ${kpi("Điểm tổng hợp", ev.diem_tong_hop === null ? "—" : `${ev.diem_tong_hop.toFixed(1)}/10`, "trung bình điểm các tiêu chí đủ bằng chứng")}
      ${kpi("Xếp loại cuối cùng", xl.xep_loai || "—", MUC_XL[xl.muc] || "")}
      ${kpi("Độ tin cậy của AI", ev.do_tin_cay_ai === null ? "—" : `${ev.muc_tin_cay_ai} (${Math.round(ev.do_tin_cay_ai * 100)}%)`, `góc quay ${analysis.main_view.toLowerCase()}`)}</div>
    <div class="note ${gradeNote(xl)}" style="font-size:1.02rem;margin-top:12px"><b>Xếp loại:</b> ${esc(xl.ket_luan)}</div>

    <h3 class="sec">B. Bảng đánh giá 5 tiêu chí</h3>${criteriaTable(ev)}

    <h3 class="sec">C. Nhận xét của AI</h3>
    <div class="grid g3"><div class="card fb-ok"><h5 style="margin-top:0">Ưu điểm</h5>${listHtml(fb.uu_diem.slice(0, 8), "Chưa ghi nhận ưu điểm có số đo đủ tin cậy.")}</div>
      <div class="card fb-bad"><h5 style="margin-top:0">Hạn chế</h5>${listHtml(fb.han_che, "Không phát hiện lỗi trong các nội dung đo được.")}</div>
      <div class="card fb-next"><h5 style="margin-top:0">Hướng cải thiện</h5>${listHtml(fb.huong_cai_thien, "Tiếp tục duy trì; tăng độ khó bài tập (chuyền xa hơn, chuyền qua lưới).")}</div></div>

    <h3 class="sec">D. Kết luận chung</h3><div class="card conclusion">${esc(fb.ket_luan_chung)}</div>

    <h3 class="sec">E. Minh chứng</h3>
    <div id="evid"><div class="loading"><span class="spin"></span>Đang dựng ảnh minh chứng lỗi…</div></div>
    <h5>Kết quả theo từng lần chuyền</h5>${repTable(ev)}
    ${fb.chua_du_du_lieu.length || fb.uoc_luong_gian_tiep.length ? `<details style="margin-top:10px"><summary>Hạn chế quan sát của video (${fb.chua_du_du_lieu.length}) và nội dung ước lượng gián tiếp (${fb.uoc_luong_gian_tiep.length})</summary>
      <ul>${fb.chua_du_du_lieu.map((x) => `<li>${esc(x)}</li>`).join("")}${fb.uoc_luong_gian_tiep.map((x) => `<li>≈ ${esc(x)}</li>`).join("")}</ul></details>` : ""}
    ${analysis.quality.warnings.map((w) => `<div class="note">${esc(w)}</div>`).join("")}

    <div class="tabs" style="margin-top:20px">${tabs.map((t, i) => `<button data-tab="${i}" class="${i === st.tab ? "on" : ""}">${t}</button>`).join("")}</div>
    <div id="tabBody"></div>`;
  $$("[data-tab]").forEach((b) => (b.onclick = () => { st.tab = Number(b.dataset.tab); $$("[data-tab]").forEach((x) => x.classList.toggle("on", x === b)); showTab(R); }));
  $("#tidSel") && ($("#tidSel").onchange = (e) => { st.viewTid = Number(e.target.value); render(); });
  showTab(R);
  evidenceSection(R, token);
}

/** Phần E: ảnh khung hình lỗi (lần sai nhiều nhất, có góc khớp) + ảnh theo giai đoạn. */
async function evidenceSection(R, token) {
  const box = $("#evid");
  try {
    const [errs, kf] = [await svc.ensureErrorFrames(st.resultId, R.analysis.track_id, R), await svc.ensureKeyframes(st.resultId, R.analysis.track_id)];
    if (token !== renderToken || !box.isConnected) return;
    const phases = ["chuan_bi", "tiep_xuc", "thuc_hien_luc", "ket_thuc"];
    box.innerHTML = (errs.length ? `<h5 style="margin-top:0">Khung hình minh họa lỗi kỹ thuật (lần chuyền sai nhiều nhất)</h5><div class="grid g2 kf">${errs.map((f) => `<figure><img class="full" src="${f.img}" alt="${esc(f.ten)}"><figcaption>${badge(f.muc)} Tiêu chí ${f.tieu_chi} – ${esc(f.ten)} · lần ${f.lan} · ${f.t} s</figcaption></figure>`).join("")}</div>`
        : `<div class="note ok">Không có lỗi kỹ thuật cần minh họa trong các nội dung đo được.</div>`)
      + (Object.keys(kf).length ? `<h5>Lần chuyền tiêu biểu theo 4 giai đoạn (khung xương, góc khớp, bàn tay)</h5><div class="grid g4 kf">${phases.filter((k) => kf[k]).map((k) => `<figure><img class="full" src="${kf[k].img}" alt="${PHASE_NAMES[k]}"><figcaption>${PHASE_NAMES[k]} – ${kf[k].t} s</figcaption></figure>`).join("")}</div>` : "");
  } catch (e) {
    console.warn(e);
    if (box.isConnected) box.innerHTML = `<div class="note">Không dựng được ảnh minh chứng (${esc(e.message || e)}). Số đo và nhận xét vẫn đầy đủ.</div>`;
  }
}

async function showTab(R) {
  const body = $("#tabBody");
  cleanup.forEach((f) => f()); cleanup = [];
  const { ev } = R;
  if (st.tab === 0) {
    body.innerHTML = `<div class="muted">${ev.quy_tac_gop === "nghiem_ngat"
        ? "Đang dùng quy tắc gộp NGHIÊM NGẶT (cách chấm cũ): một yêu cầu thành phần chưa đạt làm cả tiêu chí chưa đạt."
        : "Cách tổng hợp: mỗi phép đo xét trên từng lần chuyền (trung vị và tỷ lệ số lần đạt, có dung sai sai số đo). Yêu cầu và tiêu chí tính điểm từ các phần đã có kết luận (Đạt = 1, Cần cải thiện = 0,5, Chưa đạt = 0). Phần chưa đủ dữ liệu quan sát không bị tính là chưa đạt. Xếp loại tính trên các tiêu chí đủ bằng chứng."}
        Quy tắc có thể chỉnh trong trang Cấu hình đánh giá.</div>
      <h5>Thông số đo được</h5><div class="scroll"><table class="t light"><tr><th>Mã</th><th>Phép đo</th><th>Giá trị (trung vị)</th><th>Yêu cầu (± dung sai đo)</th><th>Số lần đạt</th><th>Nguồn ngưỡng</th><th>Độ tin cậy</th><th>Kết quả</th></tr>
      ${measurementRows(ev).map((r) => `<tr><td>${esc(r.ma)}</td><td><b>${esc(r.ten)}</b><div class="muted">${esc(r.mo_ta)}</div></td><td>${esc(r.gia_tri)}</td><td>${esc(r.yeu_cau)}</td><td>${esc(r.so_lan)}</td><td>${esc(r.nguon_nguong)}</td><td>${esc(r.tin_cay)}</td><td>${badge(r.ket_qua)}</td></tr>`).join("")}</table></div>`;
  } else if (st.tab === 1) await visualTab(body, R);
  else if (st.tab === 2) exportTab(body, R);
  else teacherReview(body, R);
}

function teacherReview(body, R) {
  const { analysis, ev, teacher } = R;
  const t = { thanh_phan: { ...(teacher.thanh_phan || {}) }, yeu_cau: { ...(teacher.yeu_cau || {}) }, loai_lan: [...(teacher.loai_lan || [])] };
  const reps = analysis.reps;
  let html = `<div class="note info"><b>Không bắt buộc.</b> Kết quả phía trên đã được AI chấm và lưu hoàn chỉnh. Giáo viên chỉ dùng phần này khi muốn điều chỉnh
    (ví dụ loại một lần chuyền bị nhận nhầm, hoặc sửa kết quả một yêu cầu). Mọi điều chỉnh được ghi rõ "Giáo viên điều chỉnh" trên báo cáo.</div>`;
  if (reps.length) {
    html += `<div class="card" style="margin-bottom:10px"><b>Loại bỏ lần chuyền bị nhận nhầm</b> <span class="muted">(ví dụ: lúc cầm bóng, tung bóng)</span><div class="chips" style="margin-top:6px">
      ${reps.map((r) => `<label><input type="checkbox" data-excl="${r.lan}" ${t.loai_lan.includes(r.lan) ? "checked" : ""}>Lần ${r.lan} – ${r.t_tiep_xuc.toFixed(2)} s</label>`).join("")}</div>
      ${ev.lan_tu_dong_loai.length ? `<div class="muted" style="margin-top:6px">Hệ thống đã tự loại khỏi tổng hợp: ${ev.lan_tu_dong_loai.map((x) => `lần ${x.lan} (${esc(x.ly_do)})`).join("; ")}.</div>` : ""}</div>`;
  }
  for (const crit of ev.tieu_chi) {
    html += `<h5>${crit.stt}. ${esc(crit.ten)} &nbsp;${badge(crit.ket_qua)}</h5>`;
    for (const req of crit.yeu_cau) {
      const keyReq = `${crit.stt}.${req.ma}`, cur = t.yeu_cau[keyReq] || "";
      html += `<div class="req"><div class="head"><div class="grow"><b>${esc(req.ma)}</b> ${esc(req.noi_dung)} &nbsp;${badge(req.ket_qua)} <span class="muted">(${esc(req.nguon)})</span></div>
        <select data-req="${esc(keyReq)}"><option value="">Theo kết quả AI</option>${[PASS, WARN, FAIL].map((o) => `<option ${cur === o ? "selected" : ""}>${o}</option>`).join("")}</select></div>`;
      for (const comp of req.thanh_phan) {
        if (comp.loai === "tu_dong") {
          html += `<div class="comp">• ${esc(comp.mo_ta)}${comp.gian_tiep ? ` <span class="tag-ind">ước lượng gián tiếp</span>` : ""} → ${badge(comp.ket_qua)} <span class="muted">${esc(comp.minh_chung)} · độ tin cậy ${esc(comp.muc_tin_cay || "")} · ngưỡng ${comp.nguon_nguong === "tai_lieu" ? "tài liệu" : "hệ thống đề xuất"}</span>`;
          if (comp.theo_lan && comp.theo_lan.length) {
            const vals = comp.theo_lan.map((r) => {
              const v = r.gia_tri === null ? "—" : Math.abs(r.gia_tri) < 10 ? r.gia_tri.toFixed(2) : r.gia_tri.toFixed(0);
              if (r.bi_loai) return `<span class="muted"><s>L${r.lan}: ${esc(v)}</s></span>`;
              if (!r.hop_le) return `<span class="muted">L${r.lan}: ${esc(v)}*</span>`;
              return `<span class="${ZONE_CLS[r.vung] || ""}">L${r.lan}: ${esc(v)} ${ZONE_MARK[r.vung] || ""}</span>`;
            }).join(", ");
            html += `<div class="muted">Theo từng lần: ${vals} <br>(✓ đạt · ✓≈ đạt trong dung sai đo · ~ cận ngưỡng · ✗ sai rõ · * độ tin cậy thấp, không dùng · gạch ngang = lần bị loại)${comp.ly_do_dung_sai ? ` · Dung sai ±${esc(comp.dung_sai)}: ${esc(comp.ly_do_dung_sai)}` : ""}${comp.han_che ? `<br>Hạn chế: ${esc(comp.han_che)}` : ""}</div>`;
          }
          html += `</div>`;
        } else if (comp.loai === "gv") {
          const cv = t.thanh_phan[comp.ma] || "";
          html += `<div class="comp">• ${esc(comp.mo_ta)}<span class="seg">${[["", "Không bổ sung"], [PASS, PASS], [WARN, WARN], [FAIL, FAIL]].map(([o, l]) => `<label><input type="radio" name="gv_${esc(comp.ma)}" data-gv="${esc(comp.ma)}" value="${o}" ${cv === o ? "checked" : ""}>${l}</label>`).join("")}</span></div>`;
        } else {
          const cv = t.thanh_phan[comp.ma];
          html += `<div class="comp">• ${esc(comp.mo_ta)} <input type="number" min="0" max="${comp.tong_so_lan}" data-gvn="${esc(comp.ma)}" value="${typeof cv === "number" ? cv : ""}" placeholder="Để trống nếu không bổ sung" style="width:260px;margin-left:6px"> <span class="muted">/ ${comp.tong_so_lan}, yêu cầu ≥ ${comp.toi_thieu}</span></div>`;
        }
      }
      html += `</div>`;
    }
  }
  html += `<div class="row" style="margin-top:14px"><button class="primary" id="saveGv">Lưu điều chỉnh của giáo viên</button><span class="muted">Bảng đánh giá được tính lại ngay sau khi lưu.</span></div>`;
  body.innerHTML = html;
  $("#saveGv").onclick = async () => {
    const out = { thanh_phan: {}, yeu_cau: {}, loai_lan: $$("[data-excl]").filter((c) => c.checked).map((c) => Number(c.dataset.excl)) };
    $$("[data-req]").forEach((s) => { if (s.value) out.yeu_cau[s.dataset.req] = s.value; });
    $$("[data-gv]").forEach((r) => { if (r.checked && r.value) out.thanh_phan[r.dataset.gv] = r.value; });
    for (const inp of $$("[data-gvn]")) {
      if (inp.value === "") continue;
      const n = Number(inp.value), max = Number(inp.max);
      if (!Number.isInteger(n) || n < 0 || n > max) { toast(`Số lần phải là số nguyên từ 0 đến ${max}.`); return; }
      out.thanh_phan[inp.dataset.gvn] = n;
    }
    await svc.saveTeacher(st.resultId, R.analysis.track_id, out);
    toast("Đã lưu. Bảng đánh giá đã được cập nhật.");
    render();
  };
}

async function visualTab(body, R) {
  const { analysis, raw } = R;
  body.innerHTML = `<div class="loading"><span class="spin"></span>Đang dựng ảnh minh chứng…</div>`;
  const kf = await svc.ensureKeyframes(st.resultId, analysis.track_id);
  const blob = await S.getVideo(st.resultId);
  const phases = ["chuan_bi", "tiep_xuc", "thuc_hien_luc", "ket_thuc"];
  const fl = raw.ball.flights || [];
  body.innerHTML = `${Object.keys(kf).length ? `<div class="grid g4 kf">${phases.filter((k) => kf[k]).map((k) => `<figure><img class="full" src="${kf[k].img}" alt="${PHASE_NAMES[k]}"><figcaption>${PHASE_NAMES[k]} – ${kf[k].t} s</figcaption></figure>`).join("")}</div>`
      : `<div class="note">Không xác định được lần chuyền để trích ảnh theo giai đoạn.</div>`}
    <div id="player2" style="margin-top:14px"></div>
    <h5>Góc gối và góc khuỷu tay (nét chấm = nguồn đo còn lại)</h5><div id="c1"></div>
    <h5>Góc ngả thân</h5><div id="c2"></div>
    <h5>Quỹ đạo bóng</h5><div id="c3"></div>
    ${fl.length ? `<div class="scroll"><table class="t light"><tr><th>Bắt đầu (s)</th><th>Kết thúc (s)</th><th>Số điểm</th><th>R² parabol</th><th>g ước tính (m/s²)</th><th>Góc bay ra (°)</th><th>Bay tự do hợp lệ</th></tr>
      ${fl.map((f) => `<tr><td>${f.t_start.toFixed(2)}</td><td>${f.t_end.toFixed(2)}</td><td>${f.n_points}</td><td>${f.r2}</td><td>${f.g_est}</td><td>${f.launch_angle}</td><td>${f.ballistic ? "Có" : "Không"}</td></tr>`).join("")}</table></div>
      <div class="muted">Gia tốc rơi g ước tính quy đổi theo đường kính bóng; gần 9,8 m/s² nghĩa là quỹ đạo đúng là bóng bay tự do và camera gần vuông góc với hướng bay.</div>` : ""}`;
  attachPlayer($("#player2"), blob, raw, analysis);
  plot($("#c1"), angleFigure(analysis, ["knee_angle", "elbow_angle"], true, 320));
  plot($("#c2"), angleFigure(analysis, ["torso_lean"], false, 260));
  if ((raw.ball.track || []).length >= 3) plot($("#c3"), ballFigure(raw.ball, analysis));
  else $("#c3").innerHTML = `<div class="note info">Không đủ dữ liệu quỹ đạo bóng để vẽ (bóng không được nhận diện ổn định).</div>`;
}

function exportTab(body, R) {
  const { meta, analysis, raw } = R;
  const hs = { ho_ten: "", lop: "", truong: "", giao_vien: "", ngay: "", ...(meta.hoc_sinh || {}) };
  const tid = analysis.track_id;
  body.innerHTML = `<div class="muted">Báo cáo PDF và Word có cùng nội dung với trang kết quả (phần A–E) và được tạo từ cùng một lần tính.</div><h5>Thông tin học sinh</h5><div class="grid g3">
      ${[["ho_ten", "Họ và tên"], ["lop", "Lớp"], ["truong", "Trường"], ["giao_vien", "Giáo viên"], ["ngay", "Ngày kiểm tra"]].map(([k, l]) => `<label class="f"><span>${l}</span><input type="text" data-hs2="${k}" value="${esc(hs[k])}"></label>`).join("")}</div>
    <div class="grid g2"><button class="primary" id="pdfBtn">Tải báo cáo PDF</button><button class="primary" id="docxBtn">Tải báo cáo Word</button></div>
    <h5>Dữ liệu phân tích</h5>
    <div class="grid g3"><button id="vidBtn">Video có khung xương AI</button><button id="csvBtn">Góc khớp theo khung hình (CSV)</button><button id="jsonBtn">Dữ liệu khung xương (JSON)</button></div>
    <div id="vidProg" class="muted" style="margin-top:8px"></div>`;
  let timer = null;
  $$("[data-hs2]").forEach((inp) => (inp.oninput = () => {
    hs[inp.dataset.hs2] = inp.value;
    clearTimeout(timer);
    timer = setTimeout(() => svc.saveStudent(st.resultId, { ...hs }), 400);
  }));
  const fresh = async () => { clearTimeout(timer); await svc.saveStudent(st.resultId, { ...hs }); return svc.evaluateSaved(st.resultId, tid); };
  const busy = async (btn, label, fn) => {
    const old = btn.textContent; btn.disabled = true; btn.innerHTML = `<span class="spin"></span>${label}`;
    try { await fn(); } catch (e) { console.error(e); toast("Lỗi: " + (e.message || e), 6000); } finally { btn.disabled = false; btn.textContent = old; }
  };
  const nm = () => `BaoCao_${slug(hs.ho_ten)}_${meta.ky_thuat}`;
  $("#pdfBtn").onclick = (e) => busy(e.target, "Đang tạo PDF…", async () => {
    const F = await fresh();
    const kf = await svc.ensureKeyframes(st.resultId, tid);
    const ef = await svc.ensureErrorFrames(st.resultId, tid, F);
    download(await buildPdf(F.meta, F.analysis, F.ev, F.fb, kf, await chartPng(F.analysis), ef), nm() + ".pdf");
  });
  $("#docxBtn").onclick = (e) => busy(e.target, "Đang tạo Word…", async () => {
    const F = await fresh();
    const kf = await svc.ensureKeyframes(st.resultId, tid);
    const ef = await svc.ensureErrorFrames(st.resultId, tid, F);
    download(await buildDocx(F.meta, F.analysis, F.ev, F.fb, kf, await chartPng(F.analysis), ef), nm() + ".docx");
  });
  $("#vidBtn").onclick = (e) => busy(e.target, "Đang dựng video…", async () => {
    const blob = await S.getVideo(st.resultId);
    if (!blob) throw new Error("Video gốc không còn trong trình duyệt.");
    const out = await exportAnnotatedVideo(blob, raw, analysis, (p) => { $("#vidProg").textContent = `Đang ghi video có khung xương: ${Math.round(p * 100)}% (ghi theo thời gian thực)`; });
    $("#vidProg").textContent = out.ext === "webm" ? "Trình duyệt này chỉ ghi được định dạng WebM (mở bằng Chrome/VLC)." : "";
    download(out.blob, `ket_qua_ID${tid}.${out.ext}`);
  });
  $("#csvBtn").onclick = () => {
    const cols = ["thoi_gian_s", "goc_quay"], data = [analysis.t.map((v) => v.toFixed(3)), analysis.refs.views];
    for (const [name, s] of Object.entries(analysis.series)) {
      cols.push(`${name}_${s.source}`, `${name}_tin_cay`);
      data.push(s.value.map((v) => (Number.isNaN(v) ? "" : v.toFixed(2))), s.conf.map((v) => v.toFixed(2)));
    }
    const lines = [cols.join(",")];
    for (let i = 0; i < analysis.t.length; i++) lines.push(data.map((d) => d[i]).join(","));
    download(new Blob(["\ufeff" + lines.join("\n")], { type: "text/csv" }), `goc_khop_ID${tid}.csv`);
  };
  $("#jsonBtn").onclick = () => {
    const tr = raw.tracks[tid];
    const out = tr.k.map((k, j) => ({ frame: raw.frame_idx[k], timestamp: Math.round(raw.times[k] * 1000) / 1000, id: tid,
      landmarks: Object.fromEntries(tr.img[j].map((p, i) => [TRACKED[i] || String(i), { x: Math.round(p[0] * 10) / 10, y: Math.round(p[1] * 10) / 10, visibility: Math.round(p[2] * 1000) / 1000 }])) }));
    download(new Blob([JSON.stringify(out)], { type: "application/json" }), "du_lieu_khung_xuong.json");
  };
}

// ------------------------------------------------------------------ Lịch sử
async function pageHistory(token) {
  let items = await S.listResults();
  // Đồng bộ: tóm tắt nào tính theo cách đánh giá/cấu hình cũ thì tính lại từ số đo đã lưu (không chạy lại AI)
  const stale = items.filter((m) => svc.snapshotStale(m));
  if (stale.length) {
    app().innerHTML = `<div class="loading"><span class="spin"></span>Đang cập nhật ${stale.length} kết quả cũ theo cách đánh giá hiện tại…</div>`;
    for (const m of stale) { try { await svc.refreshSnapshot(m.id); } catch (e) { console.warn("Không tính lại được", m.id, e); } }
    if (token !== renderToken) return;
    items = await S.listResults();
  }
  const est = await S.storageEstimate();
  if (token !== renderToken) return;
  if (!items.length) { app().innerHTML = `<h2>Lịch sử phân tích</h2><div class="note info">Chưa có kết quả nào được lưu trong trình duyệt này.</div>`; return; }
  // (Bảng tổng hợp toàn bộ kết quả: trang "Bảng thống kê")
  app().innerHTML = `<h2>Lịch sử phân tích</h2>
    <div class="muted" style="margin-bottom:10px">Kết quả được lưu trong trình duyệt của máy này${est ? ` (đang dùng khoảng ${est.used_mb} MB)` : ""}. Xóa dữ liệu duyệt web sẽ xóa cả lịch sử.</div>
    ${items.map((m) => {
      const s = m.tom_tat || {};
      return `<div class="card" style="margin-bottom:10px"><div class="hist-item">
        <div><b>${esc(m.hoc_sinh?.ho_ten || m.video?.ten_file || "")}</b> · ${esc(m.ten_ky_thuat)}<div class="muted">${esc(m.tao_luc)} · ${esc(m.video?.ten_file)} · ${(m.video?.thoi_luong || 0).toFixed(0)} s</div></div>
        <div>Đạt <b>${s.so_dat ?? "?"}</b>/5 · Cần cải thiện ${s.so_can_cai_thien ?? "?"} · Chưa đạt ${s.so_chua_dat ?? "?"} · Chưa đủ dữ liệu ${s.so_thieu ?? "?"}
          <div class="muted">${s.diem_tong_hop !== null && s.diem_tong_hop !== undefined ? `Điểm ${s.diem_tong_hop.toFixed(1)}/10 · ` : ""}${s.lan_chuyen ? `Lần chuyền: ${s.lan_chuyen.dat} đạt / ${s.lan_chuyen.tong} phát hiện` : ""}${s.muc_tin_cay_ai ? ` · Tin cậy ${esc(s.muc_tin_cay_ai.toLowerCase())}` : ""}</div></div>
        <div class="muted">${esc(s.xep_loai || "")}</div>
        <div class="row"><button class="primary" data-open="${m.id}">Mở</button><button class="danger" data-del="${m.id}">Xóa</button></div></div>
        ${st.confirmDel === m.id ? `<div class="note err" style="margin-top:10px">Xóa vĩnh viễn kết quả này (video, số đo, xác nhận của giáo viên)? Không thể khôi phục.
          <div class="row" style="margin-top:6px"><button class="danger" data-yes="${m.id}">Xóa vĩnh viễn</button><button data-no="1">Không</button></div></div>` : ""}</div>`;
    }).join("")}`;
  $$("[data-open]").forEach((b) => (b.onclick = () => { st.resultId = b.dataset.open; st.viewTid = null; st.tab = 0; st.job = st.job && st.job.running ? st.job : null; go("ket-qua"); }));
  $$("[data-del]").forEach((b) => (b.onclick = () => { st.confirmDel = b.dataset.del; render(); }));
  $$("[data-no]").forEach((b) => (b.onclick = () => { st.confirmDel = null; render(); }));
  $$("[data-yes]").forEach((b) => (b.onclick = async () => {
    await S.deleteResult(b.dataset.yes);
    if (st.resultId === b.dataset.yes) st.resultId = null;
    st.confirmDel = null; toast("Đã xóa."); render();
  }));
}

// ------------------------------------------------------------------ Bảng thống kê
async function refreshedResults(token, label) {
  let items = await S.listResults();
  const stale = items.filter((m) => svc.snapshotStale(m));
  if (stale.length) {
    app().innerHTML = `<div class="loading"><span class="spin"></span>${label} – đang cập nhật ${stale.length} kết quả cũ theo cách đánh giá hiện tại…</div>`;
    for (const m of stale) { try { await svc.refreshSnapshot(m.id); } catch (e) { console.warn("Không tính lại được", m.id, e); } }
    if (token !== renderToken) return null;
    items = await S.listResults();
  }
  return items;
}

/** Các dòng thống kê – dùng chung cho bảng trên trang và file CSV. */
function statRows(items) {
  return items.map((m, i) => {
    const s = m.tom_tat || {}, hs = m.hoc_sinh || {};
    return { id: m.id, stt: i + 1, ho_ten: hs.ho_ten || m.video?.ten_file || "", lop: hs.lop || "", ky_thuat: m.ten_ky_thuat || "", ngay: hs.ngay || m.tao_luc || "",
      lan: s.lan_chuyen ? `${s.lan_chuyen.dat}/${s.so_lan_dung_danh_gia ?? s.lan_chuyen.tong}` : "", tieu_chi: s.tieu_chi || [],
      so_dat: s.so_dat ?? "", diem: s.diem_tong_hop ?? null, xep_loai: s.xep_loai_ngan || (s.muc_xep_loai === "khong_xep_loai" ? "Chưa xếp loại (thiếu dữ liệu)" : s.xep_loai || ""), muc: s.muc_xep_loai || "",
      tin_cay: s.muc_tin_cay_ai || "", ky: m.ky_thuat };
  });
}

async function pageStats(token) {
  const items = await refreshedResults(token, "Bảng thống kê");
  if (!items || token !== renderToken) return;
  if (!items.length) { app().innerHTML = `<h2>Bảng thống kê</h2><div class="note info">Chưa có kết quả nào. Mỗi video sau khi phân tích được tự động thêm vào bảng này.</div>`; return; }
  const f = st.statFilter || (st.statFilter = { ky: "", lop: "" });
  const all = statRows(items);
  const rows = all.filter((r) => (!f.ky || r.ky === f.ky) && (!f.lop || r.lop.toLowerCase().includes(f.lop.toLowerCase())));
  const scored = rows.filter((r) => r.diem !== null);
  const avg = scored.length ? scored.reduce((a, r) => a + r.diem, 0) / scored.length : null;
  const dist = {};
  for (const r of rows) { const k = r.xep_loai || "Chưa xếp loại"; dist[k] = (dist[k] || 0) + 1; }
  const critRate = [0, 1, 2, 3, 4].map((j) => {
    const v = rows.map((r) => r.tieu_chi[j]).filter((x) => x === PASS || x === WARN || x === FAIL);
    return v.length ? `${Math.round((v.filter((x) => x === PASS).length / v.length) * 100)}%` : "—";
  });
  const short = (x) => ({ [PASS]: "Đ", [WARN]: "CCT", [FAIL]: "CĐ", [NODATA]: "—" }[x] || "?");
  app().innerHTML = `<h2>Bảng thống kê kết quả</h2>
    <div class="muted" style="margin-bottom:10px">Tự động cập nhật sau mỗi lần phân tích. Số liệu trùng khớp với trang kết quả, Lịch sử và báo cáo PDF/Word (cùng một lần tính).</div>
    <div class="row" style="margin-bottom:10px"><label class="f" style="width:auto"><span>Kỹ thuật</span><select id="fKy"><option value="">Tất cả</option>${Object.entries(C.TECHNIQUES).map(([k, v]) => `<option value="${k}" ${f.ky === k ? "selected" : ""}>${esc(v)}</option>`).join("")}</select></label>
      <label class="f" style="width:auto"><span>Lớp</span><input type="text" id="fLop" value="${esc(f.lop)}" placeholder="ví dụ 10A1"></label>
      <button id="csvStat" class="primary" style="align-self:flex-end">Tải bảng thống kê (CSV – mở bằng Excel)</button></div>
    <div class="grid g4">${kpi("Số bài đánh giá", rows.length)}${kpi("Điểm tổng hợp trung bình", avg === null ? "—" : `${avg.toFixed(1)}/10`)}
      ${kpi("Phân bố xếp loại", Object.entries(dist).map(([k, v]) => `${k}: ${v}`).join(" · ") || "—")}${kpi("Tỷ lệ đạt từng tiêu chí", critRate.map((x, j) => `TC${j + 1} ${x}`).join(" · "))}</div>
    <div class="scroll" style="margin-top:12px"><table class="t light"><tr><th>STT</th><th>Học sinh</th><th>Lớp</th><th>Kỹ thuật</th><th>Ngày</th><th>Lần đạt</th><th>TC1</th><th>TC2</th><th>TC3</th><th>TC4</th><th>TC5</th><th>Số TC đạt</th><th>Điểm</th><th>Xếp loại</th><th>Tin cậy AI</th><th></th></tr>
      ${rows.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.ho_ten)}</td><td>${esc(r.lop)}</td><td>${esc(r.ky_thuat)}</td><td>${esc(r.ngay)}</td><td>${esc(r.lan)}</td>
        ${[0, 1, 2, 3, 4].map((j) => `<td title="${esc(r.tieu_chi[j] || "")}"><span class="badge ${BADGE[r.tieu_chi[j]] || "b-nodata"}">${short(r.tieu_chi[j])}</span></td>`).join("")}
        <td>${esc(r.so_dat)}/5</td><td>${r.diem === null ? "—" : r.diem.toFixed(1)}</td><td>${esc(r.xep_loai)}${r.muc && r.muc !== "chinh_thuc" ? `<div class="muted">${esc(MUC_XL[r.muc] || "")}</div>` : ""}</td><td>${esc(r.tin_cay)}</td>
        <td><button data-open="${r.id}">Mở</button></td></tr>`).join("")}</table></div>
    <div class="muted" style="margin-top:6px">Đ = Đạt · CCT = Cần cải thiện · CĐ = Chưa đạt · — = Chưa đủ dữ liệu quan sát (không tính là chưa đạt).</div>`;
  $("#fKy").onchange = (e) => { f.ky = e.target.value; render(); };
  $("#fLop").onchange = (e) => { f.lop = e.target.value; render(); };
  $$("[data-open]").forEach((b) => (b.onclick = () => { st.resultId = b.dataset.open; st.viewTid = null; st.tab = 0; go("ket-qua"); }));
  $("#csvStat").onclick = () => {
    const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const head = ["STT", "Học sinh", "Lớp", "Kỹ thuật", "Ngày", "Lần đạt/hợp lệ", "Tiêu chí 1", "Tiêu chí 2", "Tiêu chí 3", "Tiêu chí 4", "Tiêu chí 5", "Số tiêu chí đạt", "Điểm tổng hợp (/10)", "Xếp loại", "Mức xếp loại", "Độ tin cậy AI"];
    const lines = [head.map(q).join(","), ...rows.map((r, i) => [i + 1, r.ho_ten, r.lop, r.ky_thuat, r.ngay, r.lan, ...[0, 1, 2, 3, 4].map((j) => r.tieu_chi[j] || ""), r.so_dat, r.diem === null ? "" : r.diem.toFixed(1), r.xep_loai, MUC_XL[r.muc] || "", r.tin_cay].map(q).join(","))];
    download(new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv" }), "bang_thong_ke_ai_coach.csv");
  };
}

// ------------------------------------------------------------------ Cấu hình
function pageConfig() {
  const tabs = ["Quy tắc xếp loại", "Bộ tiêu chí", "Tham số phân tích", "Sao lưu cấu hình"];
  app().innerHTML = `<h2>Cấu hình đánh giá</h2><div class="tabs">${tabs.map((t, i) => `<button data-ct="${i}" class="${i === st.cfgTab ? "on" : ""}">${t}</button>`).join("")}</div><div id="cfgBody"></div>`;
  $$("[data-ct]").forEach((b) => (b.onclick = () => { st.cfgTab = Number(b.dataset.ct); pageConfig(); }));
  const body = $("#cfgBody");
  if (st.cfgTab === 0) gradingEditor(body);
  else if (st.cfgTab === 1) criteriaView(body);
  else if (st.cfgTab === 2) paramsEditor(body);
  else backupView(body);
}

function gradingEditor(body) {
  const g = JSON.parse(JSON.stringify(C.grading()));
  const conflicts = () => {
    const counts = {};
    for (const r of g.quy_tac) for (const n of r.so_tieu_chi_dat) (counts[n] = counts[n] || []).push(r.xep_loai);
    const msgs = Object.entries(counts).filter(([, v]) => v.length > 1).map(([n, v]) => `${n}/5 → ${v.join(" / ")}`);
    const missing = [0, 1, 2, 3, 4, 5].filter((n) => !counts[n]).map((n) => `${n}/5`);
    return (msgs.length ? `<div class="note">Còn xung đột: ${esc(msgs.join("; "))}</div>` : "") + (missing.length ? `<div class="note info">Chưa quy định xếp loại cho: ${missing.join(", ")}</div>` : "");
  };
  const draw = () => {
    body.innerHTML = `<b>Nguyên văn tài liệu:</b><pre class="code">${esc(g.nguyen_van_tai_lieu.join("\n"))}</pre>
      ${g.ghi_chu_xu_ly_tai_lieu ? `<div class="note info">${esc(g.ghi_chu_xu_ly_tai_lieu)}</div>` : ""}
      ${g.da_xac_nhan ? `<div class="note ok">Quy tắc đang áp dụng – xác nhận bởi: ${esc(g.nguoi_xac_nhan || "giáo viên")}.</div>` : `<div class="note">⚠ ${esc(g.canh_bao || "Quy tắc chưa được xác nhận.")}</div>`}
      ${g.thieu_du_lieu ? `<div class="muted" style="margin-bottom:8px"><b>Khi có tiêu chí thiếu dữ liệu:</b> ${esc(g.thieu_du_lieu.mo_ta)}</div>` : ""}
      <div class="scroll"><table class="t light"><tr><th style="width:200px">Số tiêu chí đạt (cách nhau dấu phẩy)</th><th>Xếp loại</th><th>Dòng tài liệu</th><th></th></tr>
      ${g.quy_tac.map((r, i) => `<tr><td><input type="text" data-r="${i}" data-f="n" value="${esc(r.so_tieu_chi_dat.join(", "))}"></td><td><input type="text" data-r="${i}" data-f="x" value="${esc(r.xep_loai)}"></td>
        <td><input type="text" data-r="${i}" data-f="d" value="${esc(r.dong_tai_lieu || "")}"></td><td><button class="danger" data-rm="${i}">Xóa</button></td></tr>`).join("")}</table></div>
      <div class="row" style="margin:8px 0"><button id="addRule">+ Thêm quy tắc</button></div>
      <div class="grid g2"><label class="f"><span>Giáo viên xác nhận</span><input type="text" id="who" value="${esc(g.nguoi_xac_nhan || "")}"></label>
        <label class="f" style="display:flex;gap:8px;align-items:center;margin-top:22px"><input type="checkbox" id="okRule" ${g.da_xac_nhan ? "checked" : ""}>Áp dụng quy tắc xếp loại trên (mỗi số tiêu chí đạt chỉ có một mức)</label></div>
      <div class="row"><button class="primary" id="saveRule">Lưu quy tắc</button><button id="resetRule">Khôi phục quy tắc mặc định (5/5 Giỏi – 4/5 Khá – 3/5 Trung bình)</button></div>
      <div id="conf" style="margin-top:10px">${conflicts()}</div>
      <div class="muted" style="margin-top:8px">Quy tắc lưu trong trình duyệt này. Dùng thẻ "Sao lưu cấu hình" để chuyển sang máy khác, hoặc sửa file config/xep_loai.json trước khi đưa website lên mạng để áp dụng cho mọi máy.</div>`;
    const sync = () => {
      for (const inp of $$("[data-r]", body)) {
        const r = g.quy_tac[Number(inp.dataset.r)];
        if (inp.dataset.f === "x") r.xep_loai = inp.value.trim();
        if (inp.dataset.f === "d") r.dong_tai_lieu = inp.value;
        if (inp.dataset.f === "n") {
          const nums = inp.value.replace(/;/g, ",").split(",").map((x) => x.trim()).filter(Boolean);
          if (nums.some((x) => !/^\d$/.test(x) || Number(x) > 5)) throw new Error("Cột 'Số tiêu chí đạt' chỉ được chứa số 0–5, ví dụ: 4 hoặc 0, 1, 2");
          r.so_tieu_chi_dat = [...new Set(nums.map(Number))].sort();
        }
      }
      g.nguoi_xac_nhan = $("#who").value; g.da_xac_nhan = $("#okRule").checked;
    };
    $$("[data-r]", body).forEach((inp) => (inp.onchange = () => { try { sync(); $("#conf").innerHTML = conflicts(); } catch (e) { toast(e.message); } }));
    $$("[data-rm]", body).forEach((b) => (b.onclick = () => { try { sync(); } catch { /* bỏ qua */ } g.quy_tac.splice(Number(b.dataset.rm), 1); draw(); }));
    $("#addRule").onclick = () => { try { sync(); } catch { /* bỏ qua */ } g.quy_tac.push({ so_tieu_chi_dat: [], xep_loai: "", dong_tai_lieu: "" }); draw(); };
    $("#saveRule").onclick = () => {
      try { sync(); } catch (e) { toast(e.message); return; }
      g.quy_tac = g.quy_tac.filter((r) => r.so_tieu_chi_dat.length && r.xep_loai);
      if (!g.quy_tac.length) { toast("Cần ít nhất một quy tắc xếp loại."); return; }
      C.saveGrading(g); toast("Đã lưu quy tắc xếp loại."); pageConfig();
    };
    $("#resetRule").onclick = () => { C.resetGrading(); toast("Đã khôi phục quy tắc xếp loại mặc định."); pageConfig(); };
  };
  draw();
}

function criteriaView(body) {
  const crit = C.criteria();
  const ov = JSON.parse(JSON.stringify(C.toleranceOverrides()));
  const LOAI = { tu_dong: "AI đo tự động", gv: "Giáo viên quan sát", gv_so_lieu: "Giáo viên nhập số liệu" };
  const loai = (comp) => (comp.loai === "tu_dong" && comp.gian_tiep ? "AI ước lượng gián tiếp" : LOAI[comp.loai]);
  body.innerHTML = `<div class="note info"><b>Ba loại ngưỡng được tách bạch:</b><br>
      • <b>Khoảng yêu cầu</b> – "Tài liệu" = lấy đúng số trong tài liệu (không bao giờ bị hệ thống thay đổi); "Hệ thống đề xuất" = tài liệu chỉ mô tả bằng lời, hệ thống lượng hoá để nhận diện.<br>
      • <b>Dung sai đo</b> – sai số cho phép do camera/AI (hệ thống đề xuất, có ghi lý do). Giá trị lệch khỏi khoảng nhưng trong dung sai vẫn tính là đạt.<br>
      • <b>Vùng cận ngưỡng</b> – ngay sau dung sai; giá trị rơi vào đây được ghi "Cần cải thiện" thay vì "Chưa đạt". Ra ngoài vùng này mới là "sai rõ".<br>
      Giáo viên chỉnh dung sai và vùng cận ngưỡng dưới đây (để trống = dùng giá trị đề xuất). Hệ số chung nằm ở thẻ Tham số phân tích.</div>`
    + Object.entries(crit.ky_thuat).map(([tk, tech]) => `<details open><summary>${esc(tech.tieu_de_tai_lieu)}</summary><div class="scroll" style="margin-top:8px"><table class="t light">
      <tr><th>Tiêu chí</th><th>Yêu cầu (nguyên văn)</th><th>Cách đánh giá</th><th>Phép đo</th><th>Khoảng yêu cầu</th><th>Nguồn khoảng</th><th>Dung sai đo</th><th>Vùng cận ngưỡng</th></tr>
      ${tech.tieu_chi.flatMap((c) => c.yeu_cau.flatMap((r) => r.thanh_phan.map((comp) => {
        const [lo, hi] = comp.khoang || [null, null];
        const key = `${tk}.${comp.ma}`, o = ov[key] || {};
        const auto = comp.loai === "tu_dong";
        const base = (f) => (comp[f + "_goc"] ?? comp[f]);
        return `<tr><td>${c.stt}. ${esc(c.ten)}</td><td>${esc(r.ma)} ${esc(r.noi_dung)}</td><td>${loai(comp)}</td>
          <td>${esc(comp.mo_ta)}${auto && comp.ly_do_dung_sai ? `<div class="muted">Lý do dung sai: ${esc(comp.ly_do_dung_sai)}</div>` : ""}${comp.han_che ? `<div class="muted">Hạn chế: ${esc(comp.han_che)}</div>` : ""}</td>
          <td>${auto ? `${lo ?? ""} – ${hi ?? ""} ${esc(comp.don_vi || "")}` : ""}</td><td>${{ tai_lieu: "Tài liệu", he_thong: "Hệ thống đề xuất" }[comp.nguon_nguong] || ""}</td>
          <td>${auto ? `<input class="tol-in" type="number" step="any" min="0" data-tol="${esc(key)}" data-f="dung_sai" value="${o.dung_sai ?? ""}" placeholder="${base("dung_sai") ?? 0}">` : ""}</td>
          <td>${auto ? `<input class="tol-in" type="number" step="any" min="0" data-tol="${esc(key)}" data-f="vung_can_nguong" value="${o.vung_can_nguong ?? ""}" placeholder="${base("vung_can_nguong") ?? 0}">` : ""}</td></tr>`;
      }))).join("")}</table></div></details>`).join("")
    + `<div class="row" style="margin-top:12px"><button class="primary" id="saveTol">Lưu dung sai</button><button id="resetTol">Dùng lại dung sai đề xuất</button></div>
      <div class="muted">Kết quả cũ trong Lịch sử được tính lại theo dung sai mới khi mở (không cần chạy lại video).</div>`;
  $("#saveTol").onclick = () => {
    const out = {};
    for (const inp of $$("[data-tol]", body)) {
      if (inp.value === "") continue;
      const v = Number(inp.value);
      if (!(v >= 0)) { toast("Dung sai phải là số không âm."); return; }
      (out[inp.dataset.tol] = out[inp.dataset.tol] || {})[inp.dataset.f] = v;
    }
    C.saveTolerances(out); toast("Đã lưu dung sai."); pageConfig();
  };
  $("#resetTol").onclick = () => { C.resetTolerances(); toast("Đã dùng lại dung sai đề xuất."); pageConfig(); };
}

function paramsEditor(body) {
  const p = C.params();
  const modes = Object.keys(p.quy_tac_gop_tieu_chi_mo_ta);
  const slider = (k, label, lo, hi, stp, help = "") => `<label class="f"><span>${label}: <b id="v_${k}">${p[k]}</b></span><input type="range" data-p="${k}" min="${lo}" max="${hi}" step="${stp}" value="${p[k]}">${help ? `<span class="muted">${help}</span>` : ""}</label>`;
  body.innerHTML = `<div class="grid g2"><div>
      <h5 style="margin-top:0">Độ tin cậy</h5>
      ${slider("do_tin_cay_toi_thieu_phep_do", "Độ tin cậy tối thiểu để dùng một phép đo", 0.3, 0.9, 0.05, "Thấp hơn → phép đo bị bỏ, ghi Chưa đủ dữ liệu (không tính là sai).")}
      ${slider("do_tin_cay_toi_thieu_ket_luan_chua_dat", "Độ tin cậy tối thiểu để kết luận Chưa đạt", 0.4, 0.95, 0.05, "Sai lệch có độ tin cậy thấp hơn chỉ ghi Cần cải thiện kèm lưu ý \"có thể do hạn chế nhận diện\".")}
      <h5>Dung sai</h5>
      ${slider("he_so_dung_sai", "Hệ số dung sai chung", 0, 2, 0.1, "Nhân với dung sai đo của mọi phép đo. 1 = đề xuất; 0 = so khớp tuyệt đối với khoảng của tài liệu.")}
      <h5>Nhiều lần chuyền</h5>
      ${slider("ty_le_lan_chuyen_dat_toi_thieu", "Tỷ lệ lần chuyền đạt để phép đo được tính Đạt", 0.5, 1.0, 0.05, "Ví dụ 0,6: 3/5 lần đạt là Đạt.")}
      ${slider("ty_le_lan_sai_de_ket_luan_chua_dat", "Tỷ lệ lần sai rõ để kết luận Chưa đạt", 0.3, 1.0, 0.05)}
      ${slider("so_lan_sai_toi_thieu_ket_luan_chua_dat", "Số lần sai rõ tối thiểu để kết luận Chưa đạt", 1, 5, 1, "Chỉ kết luận Chưa đạt khi lỗi lặp lại.")}
      ${slider("ty_le_phep_do_toi_thieu_moi_lan", "Lần chuyền hợp lệ khi đo được ít nhất tỷ lệ phép đo", 0.1, 0.9, 0.05, "Lần chuyền đo được quá ít (nhận diện sai, bị khuất) được tự loại khỏi tổng hợp.")}
      <label class="f" style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="autoEx" ${p.tu_dong_loai_lan_khong_hop_le !== false ? "checked" : ""}>Tự động loại lần chuyền không hoàn chỉnh / không đủ dữ liệu</label>
    </div>
    <div>
      <h5 style="margin-top:0">Gộp yêu cầu thành tiêu chí</h5>
      <label class="f"><span>Quy tắc gộp</span><select id="mode">${modes.map((m) => `<option value="${m}" ${m === p.quy_tac_gop_tieu_chi ? "selected" : ""}>${{ theo_ty_le: "Theo tỷ lệ (khuyến nghị)", nghiem_ngat: "Nghiêm ngặt (cách chấm cũ)" }[m] || m}</option>`).join("")}</select></label>
      <div class="muted" id="modeDesc">${esc(p.quy_tac_gop_tieu_chi_mo_ta[p.quy_tac_gop_tieu_chi] || "")}</div>
      ${slider("nguong_diem_dat_yeu_cau", "Điểm để yêu cầu Đạt", 0.5, 1, 0.05)}
      ${slider("nguong_diem_dat_tieu_chi", "Điểm để tiêu chí Đạt", 0.5, 1, 0.05, "Đạt = 1, Cần cải thiện = 0,5, Chưa đạt = 0; tính trên các yêu cầu đã kết luận.")}
      ${slider("nguong_diem_chua_dat_tieu_chi", "Tiêu chí Chưa đạt khi điểm dưới", 0.1, 0.6, 0.05)}
      ${slider("ty_le_yeu_cau_do_duoc_toi_thieu", "Tỷ lệ yêu cầu cần có kết luận để kết luận tiêu chí", 0.25, 1, 0.05, "Thiếu hơn → tiêu chí ghi Chưa đủ dữ liệu quan sát (vẫn hiện kết quả sơ bộ), không tính vào xếp loại.")}
      <h5>Khác</h5>
      <label class="f"><span>Chiều cao lưới (m) – yêu cầu 5.2 thấp tay</span><input type="number" data-p="chieu_cao_luoi_m" min="1.8" max="2.6" step="0.01" value="${p.chieu_cao_luoi_m}"><span class="muted">${esc(p.chieu_cao_luoi_m_mo_ta || "")}</span></label>
      <label class="f" style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="handOn" ${p.nhan_dien_ban_tay !== false ? "checked" : ""}>Nhận diện bàn tay bằng MediaPipe Hands (khuyến nghị; tắt nếu máy quá chậm – khi đó hình tay ước lượng từ khung xương, tin cậy thấp)</label>
      <label class="f"><span>Đường kính bóng (cm)</span><input type="number" data-p="duong_kinh_bong_cm" min="15" max="25" step="0.5" value="${p.duong_kinh_bong_cm}"></label>
      <label class="f"><span>Thời lượng tối đa được phân tích (giây)</span><input type="number" data-p="thoi_luong_toi_da_giay" min="10" max="600" step="10" value="${p.thoi_luong_toi_da_giay}"></label></div></div>
    <div class="row" style="margin-top:12px"><button class="primary" id="saveP">Lưu tham số</button><button id="resetP">Khôi phục mặc định</button></div>
    <div class="muted" style="margin-top:6px">Kết quả cũ được tính lại theo tham số mới khi mở (không cần chạy lại video). Lịch sử cũng được cập nhật.</div>`;
  $$("[data-p]", body).forEach((inp) => (inp.oninput = () => { p[inp.dataset.p] = Number(inp.value); const v = $("#v_" + inp.dataset.p); if (v) v.textContent = inp.value; }));
  $("#mode").onchange = (e) => { p.quy_tac_gop_tieu_chi = e.target.value; $("#modeDesc").textContent = p.quy_tac_gop_tieu_chi_mo_ta[e.target.value]; };
  $("#autoEx").onchange = (e) => { p.tu_dong_loai_lan_khong_hop_le = e.target.checked; };
  $("#handOn").onchange = (e) => { p.nhan_dien_ban_tay = e.target.checked; };
  $("#saveP").onclick = () => {
    const keep = ["do_tin_cay_toi_thieu_phep_do", "do_tin_cay_toi_thieu_ket_luan_chua_dat", "he_so_dung_sai", "ty_le_lan_chuyen_dat_toi_thieu",
      "ty_le_lan_sai_de_ket_luan_chua_dat", "so_lan_sai_toi_thieu_ket_luan_chua_dat", "ty_le_phep_do_toi_thieu_moi_lan", "tu_dong_loai_lan_khong_hop_le",
      "nguong_diem_dat_yeu_cau", "nguong_diem_dat_tieu_chi", "nguong_diem_chua_dat_tieu_chi", "ty_le_yeu_cau_do_duoc_toi_thieu",
      "duong_kinh_bong_cm", "thoi_luong_toi_da_giay", "quy_tac_gop_tieu_chi", "chieu_cao_luoi_m", "nhan_dien_ban_tay"];
    if (p.nguong_diem_chua_dat_tieu_chi >= p.nguong_diem_dat_tieu_chi) { toast("Ngưỡng Chưa đạt phải nhỏ hơn ngưỡng Đạt."); return; }
    C.saveParams(Object.fromEntries(keep.map((k) => [k, p[k]])));
    toast("Đã lưu tham số.");
  };
  $("#resetP").onclick = () => { C.resetParams(); toast("Đã khôi phục tham số mặc định."); pageConfig(); };
}

function backupView(body) {
  body.innerHTML = `<p>Xuất quy tắc xếp loại và tham số đang dùng ra file JSON để chuyển sang máy/trình duyệt khác, hoặc nhập lại file đã xuất.</p>
    <div class="row"><button class="primary" id="expC">Xuất file cấu hình</button><button id="impC">Nhập file cấu hình</button><input type="file" id="impF" accept=".json,application/json" hidden></div>`;
  $("#expC").onclick = () => download(new Blob([JSON.stringify(C.exportConfig(), null, 2)], { type: "application/json" }), "cau_hinh_ai_coach.json");
  $("#impC").onclick = () => $("#impF").click();
  $("#impF").onchange = async (e) => {
    try { C.importConfig(JSON.parse(await e.target.files[0].text())); toast("Đã nhập cấu hình."); }
    catch (err) { toast("Không nhập được: " + err.message); }
  };
}

function pageGuide() {
  app().innerHTML = `<h2>Hướng dẫn quay video</h2>${cameraGuide()}
    <h3>Phân biệt số đo 2D và 3D</h3><ul>
    <li><b>Số đo 2D</b>: góc tính trực tiếp từ vị trí khớp trên hình. Chính xác khi chuyển động nằm trong mặt phẳng song song với camera (ví dụ góc gối khi quay nghiêng).</li>
    <li><b>Ước lượng 3D</b>: MediaPipe đoán thêm chiều sâu cho từng khớp. Dùng khi góc quay không phù hợp cho số đo 2D, nhưng độ chính xác thấp hơn.</li>
    <li>Với mỗi phép đo, hệ thống chọn nguồn có độ tin cậy cao hơn, ghi rõ nguồn và mức tin cậy (Cao / Trung bình / Thấp). Phép đo có độ tin cậy thấp <b>không được dùng để kết luận</b>.</li></ul>
    <h3>Định dạng video</h3><ul><li>Nên dùng MP4 (H.264). Video MOV từ iPhone dùng mã HEVC có thể không mở được trên một số trình duyệt Windows – khi đó hãy đặt camera iPhone ở chế độ "Tương thích nhất" hoặc chuyển sang MP4.</li>
    <li>Video AVI không phát được trong trình duyệt; hãy chuyển sang MP4 trước khi tải lên.</li></ul>`;
}

// ------------------------------------------------------------------ khởi động
async function boot() {
  $("#menuBtn").onclick = () => $("#side").classList.toggle("open");
  try {
    await C.loadBase();
  } catch (e) {
    app().innerHTML = `<div class="note err"><b>Không tải được cấu hình.</b> ${esc(e.message)}${location.protocol === "file:" ? "<br>Website cần được mở qua máy chủ web (file chay_web hoặc GitHub Pages), không mở trực tiếp file index.html." : ""}</div>`;
    return;
  }
  window.addEventListener("hashchange", render);
  render();
  if (C.migrationNote) toast(C.migrationNote, 9000);
}
void MEASURE_INFO;
boot();
