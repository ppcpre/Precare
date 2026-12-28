-- เตือนให้นับลูกดิ้นหลังอาหาร — มื้อละแถว ของคนตั้งคนเดียว
CREATE TABLE `kick_meal_reminders` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`user_id` text NOT NULL,
	`meal` text NOT NULL,
	`at` text NOT NULL,
	`last_sent_on` text,
	`last_sent_at` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_kick_meal_reminder` ON `kick_meal_reminders` (`user_id`,`family_id`,`meal`);
--> statement-breakpoint
CREATE INDEX `idx_kick_meal_reminders_at` ON `kick_meal_reminders` (`at`);
