// Báo cáo đánh giá từng học sinh: PDF (jsPDF) và Word (docx) – tạo ngay trong trình duyệt.
import { PASS, FAIL, WARN, NODATA, WAIT_GV } from "./core/evaluator.js";
import { criteriaRows, measurementRows, repRows, overviewRows } from "./core/feedback.js";
import { PHASE_NAMES } from "./core/phases.js";

const NAVY = "#0d3b66";
const STATUS_COLOR = { [PASS]: "#1e8e3e", [WARN]: "#9a6700", [FAIL]: "#c62828", [NODATA]: "#6b7280", [WAIT_GV]: "#b26a00", "Bị loại": "#6b7280" };
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const PHASES = ["chuan_bi", "tiep_xuc", "thuc_hien_luc", "ket_thuc"];
const NOTE_ACCURACY = "Các góc khớp được đo từ video một camera: số đo 2D là góc trên hình chiếu, số đo 3D là ước lượng chiều sâu của mô hình MediaPipe, "
  + "không phải đo 3D thực. Kết quả phụ thuộc góc quay, khoảng cách và ánh sáng; độ tin cậy được ghi kèm từng phép đo. "
  + "Hình bàn tay được nhận diện bằng MediaPipe Hands; các nội dung ghi \"ước lượng gián tiếp\" (hướng mắt, hướng mục tiêu, độ xoáy…) là chỉ số thay thế, độ tin cậy thấp hơn. "
  + "Nội dung không quan sát được ghi \"Chưa đủ dữ liệu quan sát\" và không bị tính là chưa đạt.";

let fontCache = null;
async function fonts() {
  if (!fontCache) {
    const b64 = async (name) => {
      const buf = await (await fetch(new URL(`../vendor/fonts/${name}`, import.meta.url))).arrayBuffer();
      let s = "";
      const u = new Uint8Array(buf);
      for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
      return btoa(s);
    };
    fontCache = { reg: await b64("DejaVuSans.ttf"), bold: await b64("DejaVuSans-Bold.ttf") };
  }
  return fontCache;
}

function infoRows(meta, analysis, ev) {
  const hs = meta.hoc_sinh || {};
  return [
    ["Học sinh", hs.ho_ten || "—", "Lớp", hs.lop || "—"],
    ["Trường", hs.truong || "—", "Ngày quay/đánh giá", hs.ngay || meta.tao_luc || ""],
    ["Kỹ thuật", ev.ky_thuat, "Giáo viên", hs.giao_vien || "—"],
    ["Video", meta.video.ten_file || "", "ID người được phân tích", String(analysis.track_id)],
  ];
}
// Dùng chung cho PDF và Word để hai báo cáo luôn khớp trang kết quả (cùng hàm tạo nội dung trong core/feedback.js)
const REP_HEAD = ["Lần", "Tiếp xúc (s)", "Nguồn", "Kết quả lần", "Chi tiết phép đo", "Ghi chú"];
const repBody = (ev) => repRows(ev).map((r) => [r.lan, r.t, r.nguon, r.ket_qua, r.chi_tiet, r.ly_do]);
const repLine = (ev) => {
  const h = ev.lan_chuyen?.tong_hop;
  if (!h || !h.tong) return "Không xác định được lần chuyền nào (các nội dung theo giai đoạn: Chưa đủ dữ liệu quan sát).";
  return `Phát hiện ${h.tong} lần chuyền: ${h.dat} lần đạt, ${h.can_cai_thien} lần cần cải thiện, ${h.chua_dat} lần chưa đạt, ${h.khong_du_du_lieu} lần không đủ dữ liệu`
    + (h.bi_loai ? `, ${h.bi_loai} lần giáo viên loại` : "") + ". Kết quả tiêu chí tổng hợp trên các lần hợp lệ (trung vị và tỷ lệ số lần đạt).";
};
const ruleLine = (ev) => (ev.quy_tac_gop === "nghiem_ngat"
  ? "Quy tắc gộp tiêu chí: nghiêm ngặt (mọi yêu cầu thành phần phải đạt). "
  : "Quy tắc gộp tiêu chí: theo tỷ lệ (Đạt = 1, Cần cải thiện = 0,5, Chưa đạt = 0; phần chưa đủ dữ liệu quan sát không tính là chưa đạt). ")
  + "Mỗi phép đo có dung sai sai số đo do hệ thống đề xuất; khoảng yêu cầu của tài liệu giữ nguyên. "
  + "Xếp loại: 5/5 tiêu chí → Đạt giỏi, 4/5 → Đạt khá, 3/5 → Đạt trung bình, dưới 3/5 → Chưa đạt (quy tắc vận hành trong config/xep_loai.json); "
  + "khi có tiêu chí thiếu dữ liệu, tỷ lệ đạt trên các tiêu chí đủ bằng chứng được quy về thang 5 và ghi rõ là tạm tính.";
const sectionsC = (fb) => [
  ["Ưu điểm", fb.uu_diem.slice(0, 8), "Chưa ghi nhận ưu điểm có số đo đủ tin cậy."],
  ["Hạn chế", fb.han_che, "Không phát hiện lỗi trong các nội dung đo được."],
  ["Hướng cải thiện", fb.huong_cai_thien, "Tiếp tục duy trì; tăng độ khó bài tập (chuyền xa hơn, chuyền qua lưới)."],
];
const limitsE = (fb) => [...fb.chua_du_du_lieu, ...fb.uoc_luong_gian_tiep.map((x) => "≈ " + x)];
const errCaption = (f) => `${f.muc} – Tiêu chí ${f.tieu_chi}: ${f.ten}, lần ${f.lan}, ${f.t} s`;

/** Tạo báo cáo PDF. keyframes: {phase: {img: dataURL, t}}, chartPng: dataURL. Trả về Blob. */
export async function buildPdf(meta, analysis, ev, fb, keyframes, chartPng, errFrames = []) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const f = await fonts();
  doc.addFileToVFS("DejaVuSans.ttf", f.reg); doc.addFont("DejaVuSans.ttf", "DV", "normal");
  doc.addFileToVFS("DejaVuSans-Bold.ttf", f.bold); doc.addFont("DejaVuSans-Bold.ttf", "DV", "bold");
  doc.setProperties({ title: "Báo cáo đánh giá kỹ thuật chuyền bóng" });
  const M = 16, PW = 210, CW = PW - 2 * M;
  let y = 16;
  const ensure = (h) => { if (y + h > 282) { doc.addPage(); y = 16; } };
  const text = (s, size = 9.5, style = "normal", color = "#1f2937", align = "left") => {
    doc.setFont("DV", style); doc.setFontSize(size); doc.setTextColor(...hex(color));
    const lines = doc.splitTextToSize(String(s), CW);
    const lh = size * 0.45;
    ensure(lines.length * lh);
    doc.text(lines, align === "center" ? PW / 2 : M, y + lh * 0.8, { align });
    y += lines.length * lh + 1;
  };
  const h2 = (s) => { y += 3; ensure(12); text(s, 11.5, "bold", NAVY); y += 1; };
  const table = (head, body, colStyles, opts = {}) => {
    doc.autoTable({
      startY: y, margin: { left: M, right: M }, head: head ? [head] : undefined, body,
      styles: { font: "DV", fontSize: opts.fontSize || 8.5, cellPadding: 1.6, lineColor: [203, 213, 225], lineWidth: 0.2, textColor: [31, 41, 55], valign: "top" },
      headStyles: { fillColor: hex(opts.headFill || "#eef4fb"), textColor: hex(opts.headText || "#0d3b66"), fontStyle: "bold" },
      columnStyles: colStyles, theme: "grid",
      didParseCell: (d) => {
        const v = d.cell.raw;
        if (d.section === "body" && STATUS_COLOR[v]) { d.cell.styles.textColor = hex(STATUS_COLOR[v]); d.cell.styles.fontStyle = "bold"; }
        if (opts.labelCols && d.section === "body" && opts.labelCols.includes(d.column.index)) { d.cell.styles.fillColor = hex("#eef4fb"); d.cell.styles.fontStyle = "bold"; }
      },
    });
    y = doc.lastAutoTable.finalY + 3;
  };

  text("BÁO CÁO ĐÁNH GIÁ KỸ THUẬT CHUYỀN BÓNG", 15, "bold", NAVY, "center");
  text("Hệ thống AI Coach – đánh giá tự động từ video (hỗ trợ giáo viên Giáo dục thể chất lớp 10)", 8, "normal", "#4b5563", "center");
  y += 2;
  table(null, infoRows(meta, analysis, ev), { 0: { cellWidth: 30 }, 1: { cellWidth: 54 }, 2: { cellWidth: 36 } }, { labelCols: [0, 2] });
  const xl = ev.xep_loai;
  h2("A. Tổng quan kết quả");
  table(null, overviewRows(meta, analysis, ev), { 0: { cellWidth: 44 } }, { labelCols: [0] });
  h2("B. Bảng đánh giá 5 tiêu chí");
  table(["STT", "Tiêu chí", "Kết quả", "Số liệu đo", "Nhận xét của AI"],
    criteriaRows(ev).map((r) => [String(r.stt), r.ten, r.ket_qua, r.minh_chung, r.nhan_xet]),
    { 0: { cellWidth: 9 }, 1: { cellWidth: 28 }, 2: { cellWidth: 22 }, 3: { cellWidth: 52, fontSize: 7 }, 4: { fontSize: 7 } });
  h2("C. Nhận xét của AI");
  for (const [title, items, empty] of sectionsC(fb)) {
    text(title, 10, "bold", "#1f2937");
    if (!items.length) text(empty);
    for (const it of items) text("• " + it, 9);
  }
  h2("D. Kết luận chung");
  text(fb.ket_luan_chung, 9.5);
  h2("E. Minh chứng");
  if (errFrames.length) {
    text("Khung hình minh họa lỗi kỹ thuật (lần chuyền sai nhiều nhất, có khung xương, góc khớp và bàn tay):", 8.5);
    const w = (CW - 4) / 2, h = (w * meta.video.cao) / meta.video.rong;
    for (let j = 0; j < errFrames.length; j += 2) {
      ensure(h + 9);
      for (let q = 0; q < 2 && j + q < errFrames.length; q++) {
        const f = errFrames[j + q];
        doc.addImage(f.img, "JPEG", M + q * (w + 4), y, w, h);
        doc.setFont("DV", "normal"); doc.setFontSize(7.2); doc.setTextColor(55, 65, 81);
        doc.text(doc.splitTextToSize(errCaption(f), w), M + q * (w + 4), y + h + 3.5);
      }
      y += h + 9;
    }
  } else text("Không có lỗi kỹ thuật cần minh họa trong các nội dung đo được.", 8.5);
  const kfs = PHASES.filter((k) => keyframes && keyframes[k]);
  if (kfs.length) {
    text("Lần chuyền tiêu biểu theo 4 giai đoạn:", 8.5);
    const w = (CW - 3 * 3) / 4, h = (w * meta.video.cao) / meta.video.rong;
    ensure(h + 8);
    kfs.forEach((k, j) => {
      doc.addImage(keyframes[k].img, "JPEG", M + j * (w + 3), y, w, h);
      doc.setFont("DV", "normal"); doc.setFontSize(7.5); doc.setTextColor(55, 65, 81);
      doc.text(`${PHASE_NAMES[k]} (${keyframes[k].t} s)`, M + j * (w + 3), y + h + 4);
    });
    y += h + 7;
  }
  if (chartPng) {
    const ch = (CW * 480) / 1350;
    ensure(ch + 8);
    doc.addImage(chartPng, "PNG", M, y, CW, ch);
    y += ch + 1;
    text("Biểu đồ góc khớp theo thời gian; nền màu = giai đoạn động tác, vạch đỏ = thời điểm tiếp xúc bóng.", 8);
  }
  text(repLine(ev), 8.5);
  if (repBody(ev).length) table(REP_HEAD, repBody(ev), { 0: { cellWidth: 10 }, 1: { cellWidth: 18 }, 2: { cellWidth: 26 }, 3: { cellWidth: 26 }, 4: { cellWidth: 52, fontSize: 7.5 }, 5: { fontSize: 7.5 } }, { fontSize: 8 });
  if (limitsE(fb).length) { text("Hạn chế quan sát / nội dung ước lượng gián tiếp:", 8.5, "bold"); for (const it of limitsE(fb)) text("• " + it, 7.8); }

  doc.addPage(); y = 16;
  h2("Phụ lục – Thông số đo được");
  table(["Mã", "Phép đo", "Giá trị", "Yêu cầu", "Số lần đạt", "Nguồn ngưỡng", "Độ tin cậy", "Kết quả"],
    measurementRows(ev).map((r) => [r.ma, `${r.ten} – ${r.mo_ta}`, r.gia_tri, r.yeu_cau, r.so_lan, r.nguon_nguong, r.tin_cay, r.ket_qua]),
    { 0: { cellWidth: 10 }, 1: { cellWidth: 58 }, 2: { cellWidth: 15 }, 3: { cellWidth: 22 }, 4: { cellWidth: 12 }, 5: { cellWidth: 18 }, 6: { cellWidth: 15 } }, { fontSize: 7 });
  text(`Góc quay chủ yếu: ${analysis.main_view}. Số lần chuyền phát hiện: ${analysis.reps.length} (thời điểm tiếp xúc xác định từ ${analysis.contacts_source}).`, 8);
  h2("Kết quả xếp loại");
  text(xl.ket_luan, 10, "bold");
  text(ruleLine(ev), 8);
  h2("Lưu ý về độ chính xác");
  text(NOTE_ACCURACY, 8);
  y += 6; ensure(24);
  doc.setFont("DV", "normal"); doc.setFontSize(9.5); doc.setTextColor(31, 41, 55);
  doc.text(["Giáo viên đánh giá", "(ký, ghi rõ họ tên)"], M + CW / 4, y + 4, { align: "center" });
  doc.text(["Học sinh", "(ký, ghi rõ họ tên)"], M + (3 * CW) / 4, y + 4, { align: "center" });
  const n = doc.internal.getNumberOfPages();
  const now = new Date().toLocaleString("vi-VN");
  for (let p = 1; p <= n; p++) {
    doc.setPage(p);
    doc.setFont("DV", "normal"); doc.setFontSize(7.5); doc.setTextColor(107, 114, 128);
    doc.text(`AI Coach – báo cáo tạo lúc ${now} – mã kết quả ${meta.id}`, M, 289);
    doc.text(`Trang ${p}/${n}`, PW - M, 289, { align: "right" });
  }
  return doc.output("blob");
}

const dataUrlBytes = (u) => Uint8Array.from(atob(u.split(",")[1]), (c) => c.charCodeAt(0));

/** Tạo báo cáo Word (.docx). Trả về Blob. */
export async function buildDocx(meta, analysis, ev, fb, keyframes, chartPng, errFrames = []) {
  const D = window.docx;
  const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, AlignmentType, ImageRun, ShadingType, BorderStyle } = D;
  const para = (t, o = {}) => new Paragraph({ alignment: o.align, spacing: { after: 80 }, bullet: o.bullet ? { level: 0 } : undefined,
    children: String(t).split("\n").map((line, i) => new TextRun({ text: line, break: i ? 1 : 0, font: "Times New Roman", size: o.size || 24, bold: o.bold, color: o.color })) });
  const heading = (t, size = 26) => para(t, { bold: true, size, color: "0D3B66" });
  const border = { style: BorderStyle.SINGLE, size: 4, color: "999999" };
  const table = (rows, widthsCm, header = true, font = 20) => new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: rows.map((row, i) => new TableRow({
      tableHeader: header && i === 0,
      children: row.map((val, j) => new TableCell({
        width: { size: widthsCm[j] * 567, type: WidthType.DXA },
        shading: header && i === 0 ? { type: ShadingType.CLEAR, color: "auto", fill: "EEF4FB" } : undefined,
        borders: { top: border, bottom: border, left: border, right: border },
        children: [para(val, { size: font, bold: (header && i === 0) || STATUS_COLOR[val], color: STATUS_COLOR[val] ? STATUS_COLOR[val].slice(1) : undefined })],
      })),
    })),
  });
  const xl = ev.xep_loai;
  const img = (dataUrl, w, h, type = "jpg") => new Paragraph({ children: [new ImageRun({ data: dataUrlBytes(dataUrl), type, transformation: { width: w, height: h } })] });
  const children = [
    para("BÁO CÁO ĐÁNH GIÁ KỸ THUẬT CHUYỀN BÓNG", { align: AlignmentType.CENTER, bold: true, size: 32, color: "0D3B66" }),
    para("Hệ thống AI Coach – đánh giá tự động từ video (hỗ trợ giáo viên Giáo dục thể chất lớp 10)", { align: AlignmentType.CENTER }),
    table(infoRows(meta, analysis, ev), [3, 5.5, 3, 5.5], false),
    heading("A. Tổng quan kết quả"),
    table(overviewRows(meta, analysis, ev), [5, 12], false),
    heading("B. Bảng đánh giá 5 tiêu chí"),
    table([["STT", "Tiêu chí", "Kết quả", "Số liệu đo", "Nhận xét của AI"], ...criteriaRows(ev).map((r) => [String(r.stt), r.ten, r.ket_qua, r.minh_chung, r.nhan_xet])],
      [0.9, 3, 2.3, 5.2, 6], true, 17),
    heading("C. Nhận xét của AI"),
  ];
  for (const [title, items, empty] of sectionsC(fb)) {
    children.push(para(title, { bold: true }));
    if (!items.length) children.push(para(empty));
    for (const it of items) children.push(para(it, { bullet: true, size: 22 }));
  }
  children.push(heading("D. Kết luận chung"), para(fb.ket_luan_chung), heading("E. Minh chứng"));
  if (errFrames.length) {
    children.push(para("Khung hình minh họa lỗi kỹ thuật (lần chuyền sai nhiều nhất, có khung xương, góc khớp và bàn tay):", { size: 20 }));
    const w = 300, h = Math.round((w * meta.video.cao) / meta.video.rong);
    const rows = [];
    for (let j = 0; j < errFrames.length; j += 2) {
      const pair = errFrames.slice(j, j + 2);
      rows.push(new TableRow({ children: pair.map((f) => new TableCell({ children: [img(f.img, w, h), para(errCaption(f), { size: 17 })] })) }));
    }
    children.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows }));
  } else children.push(para("Không có lỗi kỹ thuật cần minh họa trong các nội dung đo được.", { size: 20 }));
  const kfs = PHASES.filter((k) => keyframes && keyframes[k]);
  if (kfs.length) {
    const w = 150, h = Math.round((w * meta.video.cao) / meta.video.rong);
    children.push(para("Lần chuyền tiêu biểu theo 4 giai đoạn:", { size: 20 }), new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [
      new TableRow({ children: kfs.map((k) => new TableCell({ children: [img(keyframes[k].img, w, h)] })) }),
      new TableRow({ children: kfs.map((k) => new TableCell({ children: [para(`${PHASE_NAMES[k]} (${keyframes[k].t} s)`, { size: 18 })] })) }),
    ] }));
  }
  if (chartPng) children.push(img(chartPng, 640, 228, "png"), para("Biểu đồ góc khớp theo thời gian; nền màu = giai đoạn, vạch đỏ = thời điểm tiếp xúc bóng.", { size: 18 }));
  children.push(para(repLine(ev), { size: 20 }));
  if (repBody(ev).length) children.push(table([REP_HEAD, ...repBody(ev)], [1, 1.8, 2.6, 2.6, 5.2, 4.2], true, 18));
  if (limitsE(fb).length) { children.push(para("Hạn chế quan sát / nội dung ước lượng gián tiếp:", { bold: true, size: 20 })); for (const it of limitsE(fb)) children.push(para(it, { bullet: true, size: 18 })); }
  children.push(heading("Phụ lục – Thông số đo được"),
    table([["Mã", "Phép đo", "Giá trị", "Yêu cầu", "Số lần đạt", "Nguồn ngưỡng", "Độ tin cậy", "Kết quả"],
      ...measurementRows(ev).map((r) => [r.ma, `${r.ten} – ${r.mo_ta}`, r.gia_tri, r.yeu_cau, r.so_lan, r.nguon_nguong, r.tin_cay, r.ket_qua])], [1.1, 5.4, 1.6, 2.3, 1.4, 2, 1.7, 2.2], true, 16),
    heading("Kết quả xếp loại"), para(xl.ket_luan, { bold: true }), para(ruleLine(ev), { size: 20 }),
    heading("Lưu ý về độ chính xác", 22), para(NOTE_ACCURACY, { size: 20 }), para(""),
    new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, borders: D.TableBorders?.NONE, rows: [new TableRow({ children: [
      new TableCell({ children: [para("Giáo viên đánh giá\n(ký, ghi rõ họ tên)", { align: AlignmentType.CENTER })] }),
      new TableCell({ children: [para("Học sinh\n(ký, ghi rõ họ tên)", { align: AlignmentType.CENTER })] }),
    ] })] }));
  const doc = new Document({
    creator: "AI Coach", title: "Báo cáo đánh giá kỹ thuật chuyền bóng",
    styles: { default: { document: { run: { font: "Times New Roman", size: 24 } } } },
    sections: [{ properties: { page: { margin: { top: 850, bottom: 850, left: 1020, right: 1020 } } }, children }],
  });
  return Packer.toBlob(doc);
}
