// Tự sinh từ bản Python (core/feedback.py, metrics.py, phases.py) – nội dung chuyên môn giữ nguyên.
export const STRENGTH = {
 "stance": "Đứng chân rộng phù hợp (khoảng 1,0–1,3 lần vai), tạo chân đế vững.",
 "knee_ready": "Khuỵu gối đúng mức ở tư thế chuẩn bị.",
 "lean_ready": "Thân người ngả về trước đúng mức khi chuẩn bị.",
 "com_low": "Hạ thấp trọng tâm trước khi đón bóng.",
 "elbow_platform": "Hai tay duỗi thẳng khi tạo mặt phẳng đỡ bóng.",
 "forearms_close": "Hai cẳng tay khép sát, mặt phẳng tiếp xúc gọn.",
 "shoulder_level": "Hai vai giữ cân bằng.",
 "arms_front": "Cánh tay đưa ra phía trước thân người.",
 "arms_stable": "Hình tay giữ ổn định quanh thời điểm chạm bóng.",
 "contact_zone": "Bóng chạm đúng vùng 1/3 cẳng tay gần cổ tay.",
 "contact_center": "Bóng chạm cân đối giữa hai cẳng tay.",
 "contact_not_joint": "Bóng không chạm bàn tay, cổ tay hay khuỷu tay.",
 "kinetic_chain": "Phối hợp duỗi gối – nâng hông nhịp nhàng khi chuyền.",
 "knee_change": "Biên độ duỗi gối khi chuyền phù hợp (20°–40°).",
 "arms_below_shoulder": "Biên độ nâng tay không vượt quá đường ngang vai.",
 "elbow_contact": "Giữ góc khuỷu tay đúng yêu cầu tại thời điểm chạm bóng.",
 "arc_stable": "Đường bóng có quỹ đạo vòng cung ổn định.",
 "elbow_shape": "Góc khuỷu tay đúng yêu cầu khi đón bóng (90°–120°).",
 "elbows_open": "Hai khuỷu tay mở sang hai bên, không ép sát thân.",
 "contact_distance": "Điểm chạm bóng cách trán đúng khoảng 15–20 cm.",
 "ball_front": "Bóng được đón ở phía trước trán.",
 "knee_from": "Góc gối trước khi duỗi đúng khoảng 120°–150°.",
 "knee_to": "Duỗi gối đạt khoảng 160°–175°.",
 "elbow_from": "Góc khuỷu trước khi đẩy bóng đúng khoảng 90°–120°.",
 "elbow_to": "Khuỷu tay duỗi đủ (150°–175°) khi đẩy bóng.",
 "wrist_ext": "Cổ tay duỗi linh hoạt khi đẩy bóng.",
 "launch_angle": "Góc bay ra của bóng đúng khoảng 45°–60°."
};
export const ERRORS = {
 "stance|thấp": [
  "Hai chân đứng hẹp hơn chiều rộng vai, chân đế chưa vững.",
  "Tập đứng tư thế chuẩn bị trước gương, đánh dấu vạch chân rộng bằng vai; di chuyển bước trượt ngang 3 × 10 lần rồi dừng đúng tư thế."
 ],
 "stance|cao": [
  "Hai chân đứng quá rộng, khó di chuyển và khó duỗi chân phát lực.",
  "Tập di chuyển bước trượt ngắn và dừng ở tư thế chân rộng bằng vai, 3 × 10 lần."
 ],
 "knee_ready|cao": [
  "Gối khuỵu chưa đủ (đứng quá thẳng), trọng tâm còn cao.",
  "Tập ngồi xổm nửa chừng (half squat) giữ 5 giây × 10 lần; tập tư thế chuẩn bị với góc gối khoảng 130°–140°."
 ],
 "knee_ready|thấp": [
  "Gối khuỵu quá sâu, khó phát lực đạp chân kịp thời.",
  "Tập chuyển nhanh từ tư thế chuẩn bị sang duỗi chân (bật nhẹ) 3 × 8 lần, giữ góc gối không nhỏ hơn 120°."
 ],
 "lean_ready|thấp": [
  "Thân người còn đứng thẳng, chưa ngả về trước đủ.",
  "Tập tư thế chuẩn bị: hai vai đưa ra trước mũi bàn chân, lưng thẳng; giữ 10 giây × 6 lần."
 ],
 "lean_ready|cao": [
  "Thân người cúi quá nhiều về trước.",
  "Tập giữ lưng thẳng, mắt nhìn trước khi đón bóng; tập trước gương 3 × 10 lần."
 ],
 "com_low|thấp": [
  "Chưa hạ thấp trọng tâm rõ rệt trước khi đón bóng.",
  "Tập di chuyển ở tư thế thấp (bước trượt, bước chéo) 4 × 15 giây."
 ],
 "elbow_platform|thấp": [
  "Khuỷu tay còn gập khi đỡ bóng, mặt phẳng tiếp xúc không phẳng.",
  "Tập giữ hai tay duỗi thẳng, ghép tay, đỡ bóng tung nhẹ từ bạn 3 × 10 quả; tập trước gương kiểm tra tay thẳng."
 ],
 "forearms_close|cao": [
  "Hai cẳng tay chưa khép sát, mặt phẳng tiếp xúc bị hở.",
  "Tập ghép tay – xoay cổ tay để hai cẳng tay áp sát nhau; tung bóng nhẹ và đỡ bằng mặt phẳng hai cẳng tay 3 × 10 lần."
 ],
 "shoulder_level|cao": [
  "Hai vai lệch nhau khi tạo hình tay.",
  "Tập đứng trước gương tạo hình tay, giữ hai vai ngang bằng; đỡ bóng nhẹ tại chỗ 3 × 10 lần."
 ],
 "arms_front|thấp": [
  "Cánh tay chưa đưa ra trước thân người.",
  "Tập đưa hai tay ra trước, tạo góc giữa tay và thân khoảng 45°–60° khi chuẩn bị."
 ],
 "arms_stable|cao": [
  "Hình tay chưa ổn định (khuỷu tay gập – duỗi) quanh thời điểm chạm bóng.",
  "Tập tự tung – đỡ bóng liên tục, giữ nguyên hình tay, 3 × 15 lần."
 ],
 "contact_zone|cao": [
  "Bóng chạm gần khuỷu tay thay vì 1/3 cẳng tay gần cổ tay.",
  "Tập với bạn tung bóng, chủ động lùi chân để bóng rơi vào vùng gần cổ tay; 3 × 10 quả."
 ],
 "contact_zone|thấp": [
  "Bóng chạm vào bàn tay/cổ tay.",
  "Tập di chuyển lên sớm, đưa mặt phẳng cẳng tay ra đón bóng; 3 × 10 quả."
 ],
 "contact_center|cao": [
  "Bóng chạm lệch về một bên cẳng tay.",
  "Tập di chuyển để bóng rơi vào giữa hai tay, đỡ bóng tung từ bạn 3 × 10 quả."
 ],
 "contact_not_joint|thấp": [
  "Bóng chạm vào bàn tay hoặc cổ tay.",
  "Tập di chuyển chủ động đến điểm rơi để đón bóng bằng cẳng tay; 3 × 10 quả."
 ],
 "contact_not_joint|cao": [
  "Bóng chạm vào vùng khuỷu tay.",
  "Tập đón bóng xa thân hơn, đưa tay ra trước; 3 × 10 quả."
 ],
 "kinetic_chain|thấp": [
  "Chưa phối hợp đạp chân – duỗi gối – nâng hông khi chuyền, chủ yếu dùng tay.",
  "Tập mô phỏng không bóng: khuỵu – duỗi chân đưa tay theo hướng chuyền 3 × 10 lần; sau đó chuyền bóng vào tường kết hợp duỗi chân."
 ],
 "knee_change|thấp": [
  "Biên độ duỗi gối khi chuyền quá nhỏ, thiếu lực từ chân.",
  "Tập bật duỗi gối từ tư thế chuẩn bị 3 × 10 lần; chuyền bóng xa dần để buộc dùng lực chân."
 ],
 "knee_change|cao": [
  "Duỗi gối quá mạnh/quá biên độ, dễ làm bóng bay mất kiểm soát.",
  "Tập chuyền khoảng cách ngắn, điều chỉnh lực chân vừa đủ 3 × 10 lần."
 ],
 "arms_below_shoulder|cao": [
  "Vung tay quá cao (vượt đường ngang vai).",
  "Tập chuyền bóng vào tường, dừng tay ở ngang vai sau khi chạm bóng, 3 × 10 lần."
 ],
 "elbow_contact|thấp": [
  "Gập khuỷu tay khi tiếp xúc bóng.",
  "Tập đỡ bóng tung nhẹ với yêu cầu giữ thẳng tay; dùng dây thun quấn quanh hai cẳng tay để giữ hình tay."
 ],
 "arc_stable|thấp": [
  "Đường bóng chưa ổn định.",
  "Tập chuyền bóng qua dây căng cao 2–2,5 m vào ô mục tiêu, 5 × 5 quả."
 ],
 "elbow_shape|thấp": [
  "Khuỷu tay gập quá nhiều khi đón bóng (tay sát mặt).",
  "Tập tạo hình tay trước trán với góc khuỷu khoảng 90°–120°; tự tung – bắt bóng ở trước trán 3 × 10 lần."
 ],
 "elbow_shape|cao": [
  "Khuỷu tay duỗi quá sớm khi đón bóng.",
  "Tập chờ bóng rơi đến trước trán mới đẩy; tung bóng lên và bắt ở trước trán 3 × 10 lần."
 ],
 "elbows_open|thấp": [
  "Hai khuỷu tay ép sát vào trong.",
  "Tập tạo hình tay trước gương với hai khuỷu mở tự nhiên sang hai bên."
 ],
 "contact_distance|thấp": [
  "Điểm chạm bóng quá gần trán.",
  "Tập di chuyển đến điểm rơi sớm hơn, đón bóng cách trán khoảng một nắm tay (15–20 cm)."
 ],
 "contact_distance|cao": [
  "Điểm chạm bóng quá xa trán.",
  "Tập đón bóng ở trước trán, cách khoảng 15–20 cm; tự tung – chuyền tại chỗ 3 × 15 lần."
 ],
 "ball_front|thấp": [
  "Bóng ở trên đỉnh đầu thay vì phía trước trán.",
  "Tập di chuyển ra phía sau điểm rơi để bóng rơi trước trán; 3 × 10 quả."
 ],
 "knee_from|cao": [
  "Chưa khuỵu gối đủ trước khi chuyền.",
  "Tập half squat giữ 5 giây × 10 lần; chuyền bóng từ tư thế khuỵu gối."
 ],
 "knee_from|thấp": [
  "Khuỵu gối quá sâu trước khi chuyền.",
  "Tập chuyền từ tư thế gối khoảng 130°–140°."
 ],
 "knee_to|thấp": [
  "Chưa duỗi chân hết khi đẩy bóng.",
  "Tập chuyền bóng kết hợp duỗi chân, kiễng gót nhẹ 3 × 10 lần."
 ],
 "knee_to|cao": [
  "Duỗi gối quá thẳng/khóa gối.",
  "Tập duỗi chân vừa đủ, giữ gối hơi mềm sau khi chuyền."
 ],
 "elbow_from|thấp": [
  "Khuỷu tay gập quá nhiều trước khi đẩy bóng.",
  "Tập tạo hình tay trước trán với góc khuỷu 90°–120°."
 ],
 "elbow_from|cao": [
  "Tay chưa co đủ để đón bóng, thiếu quãng đẩy.",
  "Tập hạ bóng về trước trán rồi mới đẩy; 3 × 10 lần."
 ],
 "elbow_to|thấp": [
  "Chưa duỗi hết khuỷu tay khi đẩy bóng.",
  "Tập đẩy bóng lên cao, duỗi tay hết theo hướng bóng; chuyền vào tường 3 × 15 lần."
 ],
 "elbow_to|cao": [
  "Khuỷu tay duỗi quá thẳng/khóa khớp sau khi đẩy bóng.",
  "Tập kết thúc động tác với tay duỗi tự nhiên theo hướng bóng."
 ],
 "wrist_ext|thấp": [
  "Cổ tay chưa duỗi linh hoạt khi đẩy bóng.",
  "Tập bật cổ tay: đẩy bóng nhẹ bằng cổ tay và ngón tay ở tư thế ngồi, 3 × 20 lần."
 ],
 "launch_angle|thấp": [
  "Góc bay ra của bóng thấp, bóng đi quá thẳng.",
  "Tập chuyền bóng qua dây căng cao, hướng đẩy lên trên – ra trước."
 ],
 "launch_angle|cao": [
  "Bóng bay ra quá dốc (gần thẳng đứng).",
  "Tập chuyền vào ô mục tiêu cách 3–4 m để bóng có độ xa phù hợp."
 ]
};
export const NODATA_HINT = {
 "stance": "quay chính diện hoặc sau lưng, thấy rõ hai bàn chân",
 "knee_ready": "quay nghiêng/chéo 45°, thấy rõ toàn thân kể cả cổ chân",
 "lean_ready": "quay nghiêng (camera ngang hông người tập)",
 "knee_change": "quay nghiêng, thấy rõ chân trong suốt lần chuyền",
 "contact_zone": "quay nghiêng, camera cố định, bóng không bị che",
 "contact_center": "quay chính diện hoặc sau lưng, bóng không bị che",
 "contact_distance": "quay nghiêng, thấy rõ mặt và bóng",
 "launch_angle": "quay vuông góc với hướng chuyền, thấy cả đường bay của bóng",
 "arc_stable": "camera cố định, thấy cả đường bay của bóng"
};
export const MEASURE_INFO = {"knee_angle": ["Góc gối", "°"], "elbow_angle": ["Góc khuỷu tay", "°"], "torso_lean": ["Góc ngả thân về trước", "°"], "stance_ratio": ["Độ rộng chân / vai", "lần"], "wrist_gap": ["Khoảng cách hai cổ tay / vai", "lần"], "shoulder_tilt": ["Độ nghiêng hai vai", "°"], "arms_in_front": ["Cổ tay trước thân", "× thân"], "arm_angle": ["Góc cánh tay – thân", "°"], "wrist_above_shoulder": ["Cổ tay cao hơn vai", "× thân"], "hip_height": ["Độ cao hông", "× chân"], "wrist_ext": ["Độ duỗi cổ tay", "°"], "elbow_spread": ["Khoảng cách hai khuỷu / vai", "lần"]};
export const PHASE_NAMES = {"chuan_bi": "Tư thế chuẩn bị", "tiep_xuc": "Tiếp xúc bóng", "thuc_hien_luc": "Thực hiện lực chuyền", "ket_thuc": "Kết thúc động tác"};
export const TRACKED = {"0": "Mũi", "11": "Vai trái", "12": "Vai phải", "13": "Khuỷu tay trái", "14": "Khuỷu tay phải", "15": "Cổ tay trái", "16": "Cổ tay phải", "23": "Hông trái", "24": "Hông phải", "25": "Đầu gối trái", "26": "Đầu gối phải", "27": "Mắt cá chân trái", "28": "Mắt cá chân phải"};
export const CONNECTIONS = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 29], [29, 31], [28, 30], [30, 32], [15, 17], [15, 19], [16, 18], [16, 20]];
