// 8 tình huống kiểm thử (dữ liệu khung xương tổng hợp)
const rep = (base, over = {}) => ({ ...base, ...over });
export const GOOD_T = { knee: 133, dK: 28, lean: 22, phiMax: 72, elbow: 171, stance: 1.15, contactU: 0.18, vy: 5.6 };
export const MID_T = { knee: 152, dK: 17, lean: 13, phiMax: 92, elbow: 158, stance: 0.95, contactU: 0.3, vy: 5.2, handsStack: 55 };
// Trung bình "không ổn định": có lần gần đúng, có lần sai lệch vượt dung sai
export const MID_OFF = { knee: 163, dK: 10, lean: 6, phiMax: 108, elbow: 146, stance: 0.8, contactU: 0.45, vy: 4.8, vx: 2.6, handsStack: 30, thumbCross: 30 };
export const BAD_T = { knee: 172, dK: 4, lean: 3, phiMax: 135, elbow: 120, stance: 0.65, contactU: -0.15, wristGap: 4,
  vx: 3.5, vy: 3.0, handsStack: 0, thumbCross: 70, headPitch: -55 };
export const GOOD_C = { knee: 135, dK: 30, lean: 16, phi: 115, elbow: 100, elbowTo: 165, wbend: 30, stance: 1.15, spread: 1.1, feet: 0.05, ballFwd: 0, ballUp: 0.1, palmD: 0.21 };
export const BAD_C = { knee: 172, dK: 3, lean: 2, phi: 150, elbow: 160, elbowTo: 172, wbend: 5, stance: 0.6, spread: 0.45, ballUp: 0.35, ballFwd: -0.05,
  feet: 0, headPitch: -25, handsFlat: true, handGap: 2.2, fingerSpread: 4, palmD: 0.13 };
// Biến thiên giữa các lần (lần chuyền thật không bao giờ giống hệt nhau); lần sai thì hướng bóng thay đổi nhiều
const five = (b, bad = false) => [0, 1, 2, 3, 4].map((i) => rep(b, { knee: b.knee + [-3, 2, 0, 4, -2][i], dK: (b.dK || 0) + [2, -2, 0, 1, -1][i],
  vx: (b.vx ?? (b.phi ? 3.0 : 1.8)) + (bad ? [0, -2.2, 1.6, -3.0, 2.4][i] : [0, 0.1, -0.1, 0.05, -0.05][i]) }));
export const SCENARIOS = [
  { id: "1a", ten: "Thấp tay – kỹ thuật tương đối tốt (góc chéo 60°)", technique: "thap_tay", yaw: 60, reps: five(GOOD_T), mong_doi: "Đạt" },
  { id: "1b", ten: "Cao tay – kỹ thuật tương đối tốt (góc chéo 60°)", technique: "cao_tay", yaw: 60, reps: five(GOOD_C), mong_doi: "Đạt" },
  { id: "2", ten: "Thấp tay – kỹ thuật trung bình", technique: "thap_tay", yaw: 60, reps: [rep(MID_T), rep(MID_OFF), rep(MID_T, { knee: 155 }), rep(MID_OFF, { knee: 160 }), rep(MID_OFF)], mong_doi: "Phân hóa (Cần cải thiện / Đạt TB / Chưa đạt một phần)" },
  { id: "3a", ten: "Thấp tay – sai kỹ thuật rõ ràng", technique: "thap_tay", yaw: 60, reps: five(BAD_T, true), mong_doi: "Chưa đạt" },
  { id: "3b", ten: "Cao tay – sai kỹ thuật rõ ràng", technique: "cao_tay", yaw: 60, reps: five(BAD_C, true), mong_doi: "Chưa đạt" },
  { id: "4a", ten: "Thấp tay tốt – quay nghiêng 90°", technique: "thap_tay", yaw: 88, reps: five(GOOD_T), mong_doi: "Đạt hoặc Chưa đủ dữ liệu ở phần chân/tay khó đo, không Chưa đạt" },
  { id: "4b", ten: "Thấp tay tốt – quay chính diện", technique: "thap_tay", yaw: 5, reps: five(GOOD_T), mong_doi: "Không Chưa đạt; phần góc khớp có thể Chưa đủ dữ liệu" },
  { id: "5", ten: "Thấp tay tốt – thiếu sáng, độ hiển thị thấp, nhiễu lớn", technique: "thap_tay", yaw: 60, reps: five(GOOD_T), vis: 0.5, noisePx: 7, noiseW: 0.03, brightness: 40, sharpness: 30, ballMiss: 0.4, handMiss: 0.6, handScore: 0.45, handNoisePx: 3, mong_doi: "Chưa đủ dữ liệu (không Chưa đạt)" },
  { id: "6", ten: "Thấp tay – 5 lần: 4 tốt, 1 hỏng", technique: "thap_tay", yaw: 60, reps: [rep(GOOD_T), rep(GOOD_T, { knee: 136 }), rep(BAD_T), rep(GOOD_T, { knee: 130 }), rep(GOOD_T, { dK: 31 })], mong_doi: "Đạt (4/5 lần đạt)" },
  { id: "7", ten: "Thấp tay tốt – không nhận diện được bóng", technique: "thap_tay", yaw: 60, reps: five(GOOD_T), ball: false, mong_doi: "Tiêu chí bóng Chưa đủ dữ liệu; không Chưa đạt" },
  { id: "8", ten: "Thấp tay tốt – chỉ thấy nửa trên cơ thể", technique: "thap_tay", yaw: 60, reps: five(GOOD_T), legsHidden: true, mong_doi: "Tiêu chí chân Chưa đủ dữ liệu; không Chưa đạt" },
  { id: "9", ten: "Cao tay tốt – 8 lần chuyền liên tiếp, quay nghiêng", technique: "cao_tay", yaw: 80, reps: [...five(GOOD_C), ...five(GOOD_C).slice(0, 3)], mong_doi: "Đạt; đủ 8 lần chuyền được đánh giá" },
  { id: "10", ten: "Thấp tay tốt – không nhận diện được bàn tay (dùng điểm ngón của khung xương)", technique: "thap_tay", yaw: 60, reps: five(GOOD_T), hands: false, mong_doi: "Hình tay ước lượng từ khung xương, tin cậy thấp; không Chưa đạt" },
];
