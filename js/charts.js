// Biểu đồ (Plotly): góc khớp theo thời gian có tô màu giai đoạn, quỹ đạo bóng.
import { MEASURE_INFO } from "./core/texts.js";
import { PHASE_NAMES } from "./core/phases.js";

const PHASE_FILL = { chuan_bi: "rgba(37,125,224,0.10)", tiep_xuc: "rgba(244,114,48,0.18)", thuc_hien_luc: "rgba(0,184,148,0.13)", ket_thuc: "rgba(120,120,120,0.10)" };
const SERIES_COLORS = ["#257de0", "#f47230", "#00b894"];
const nn = (a) => a.map((v) => (Number.isNaN(v) ? null : v));
const FONT = { family: "Be Vietnam Pro, Segoe UI, sans-serif", size: 12, color: "#1f2937" };

export function angleFigure(analysis, names, showOther = false, height = 360) {
  const t = analysis.t;
  const shapes = [];
  for (const rep of analysis.reps) {
    for (const [key, [a, b]] of Object.entries(rep.giai_doan)) {
      shapes.push({ type: "rect", xref: "x", yref: "paper", x0: a, x1: b, y0: 0, y1: 1, fillcolor: PHASE_FILL[key], line: { width: 0 }, layer: "below" });
    }
    shapes.push({ type: "line", xref: "x", yref: "paper", x0: rep.t_tiep_xuc, x1: rep.t_tiep_xuc, y0: 0, y1: 1, line: { color: "#c0392b", width: 1, dash: "dash" } });
  }
  const data = [];
  names.forEach((name, j) => {
    const s = analysis.series[name];
    const lab = (MEASURE_INFO[name] || [name])[0];
    data.push({ x: t, y: nn(s.value), name: `${lab} – ${s.source}`, type: "scatter", mode: "lines", line: { color: SERIES_COLORS[j % 3], width: 2 },
      hovertemplate: "%{y:.0f}°<extra>" + lab + "</extra>", connectgaps: false });
    if (showOther) {
      const other = s.source === "2D" ? "3D" : "2D";
      data.push({ x: t, y: nn(s.other), name: `${lab} – ${other}`, type: "scatter", mode: "lines", line: { color: SERIES_COLORS[j % 3], width: 1, dash: "dot" },
        hovertemplate: "%{y:.0f}°<extra>" + lab + " (" + other + ")</extra>" });
    }
  });
  // Chú giải màu giai đoạn
  for (const [k, v] of Object.entries(PHASE_NAMES)) {
    data.push({ x: [null], y: [null], name: v, type: "scatter", mode: "markers", marker: { size: 12, symbol: "square", color: PHASE_FILL[k].replace(/0\.\d+\)/, "0.45)") }, hoverinfo: "skip" });
  }
  const layout = {
    height, margin: { l: 50, r: 16, t: 10, b: 40 }, hovermode: "x unified", plot_bgcolor: "#fff", paper_bgcolor: "#fff", font: FONT,
    legend: { orientation: "h", y: -0.25 }, xaxis: { title: { text: "Thời gian (giây)" }, showgrid: false, zeroline: false },
    yaxis: { title: { text: "Độ (°)" }, gridcolor: "#eef2f7", range: names.includes("torso_lean") ? undefined : [0, 185], zeroline: false }, shapes,
  };
  return { data, layout };
}

export function ballFigure(ball, analysis) {
  const tr = ball.track || [];
  const data = [{ x: tr.map((p) => p.x), y: tr.map((p) => p.y), mode: "markers", type: "scatter", name: "Vị trí bóng",
    marker: { size: 8, color: tr.map((p) => p.t), colorscale: "Blues", showscale: true, colorbar: { title: { text: "giây" } }, line: { color: "#fff", width: 1 } },
    hovertemplate: "t=%{marker.color:.2f}s<extra>Bóng</extra>" }];
  for (const r of analysis.reps) {
    const b = r.contact.ball;
    if (b) data.push({ x: [b.x], y: [b.y], mode: "markers+text", type: "scatter", marker: { size: 14, color: "#f47230", symbol: "x" },
      text: [`Lần ${r.lan}`], textposition: "top center", showlegend: false, hovertemplate: `Tiếp xúc lần ${r.lan}<extra></extra>` });
  }
  return { data, layout: { height: 360, margin: { l: 50, r: 10, t: 36, b: 40 }, font: FONT, plot_bgcolor: "#fff", paper_bgcolor: "#fff",
    title: { text: "Quỹ đạo bóng trên khung hình (dấu x = điểm tiếp xúc)", font: { size: 13 } },
    yaxis: { autorange: "reversed", title: { text: "y (px)" }, gridcolor: "#eef2f7" }, xaxis: { title: { text: "x (px)" }, gridcolor: "#eef2f7" } } };
}

export function plot(el, fig) {
  window.Plotly.react(el, fig.data, fig.layout, { responsive: true, displaylogo: false, modeBarButtonsToRemove: ["lasso2d", "select2d"] });
}

/** Ảnh PNG biểu đồ góc gối + khuỷu cho báo cáo. */
export async function chartPng(analysis) {
  const div = document.createElement("div");
  div.style.cssText = "position:fixed;left:-9999px;top:0;width:1350px;height:480px";
  document.body.appendChild(div);
  try {
    const fig = angleFigure(analysis, ["knee_angle", "elbow_angle"], false, 480);
    fig.layout.width = 1350;
    fig.layout.font = { ...FONT, size: 16 };
    await window.Plotly.newPlot(div, fig.data, fig.layout, { staticPlot: true });
    return await window.Plotly.toImage(div, { format: "png", width: 1350, height: 480 });
  } finally {
    window.Plotly.purge(div);
    div.remove();
  }
}
