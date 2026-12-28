-- นับลูกดิ้นหลังอาหาร 3 มื้อ — รอบหนึ่งผูกกับมื้อ (breakfast | lunch | dinner)
-- kind ใหม่ 'kick_meal' ไม่ต้อง migrate เพราะคอลัมน์ kind เป็น text
ALTER TABLE `tracking_sessions` ADD `meal` text;
--> statement-breakpoint
-- วันของมื้อ แยกจาก started_at เพราะชั่วโมงที่นับต่อของมื้อเย็นดึกข้ามเที่ยงคืนได้
ALTER TABLE `tracking_sessions` ADD `meal_day` text;
