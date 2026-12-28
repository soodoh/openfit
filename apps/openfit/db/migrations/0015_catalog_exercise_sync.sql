CREATE TABLE `exercise_synced_parts` (
	`exercise_id` text PRIMARY KEY NOT NULL,
	`parts` text NOT NULL,
	FOREIGN KEY (`exercise_id`) REFERENCES `exercises`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `exercises` ADD `retired_at` integer;