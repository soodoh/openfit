PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_workout_sets` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`set_group_id` text NOT NULL,
	`exercise_id` text NOT NULL,
	`type` text DEFAULT 'NORMAL' NOT NULL,
	`order` integer NOT NULL,
	`reps` integer DEFAULT 0 NOT NULL,
	`repetition_unit_id` text NOT NULL,
	`weight` real DEFAULT 0 NOT NULL,
	`weight_unit_id` text NOT NULL,
	`rest_time` integer DEFAULT 0 NOT NULL,
	`rpe` real,
	`completed` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`set_group_id`) REFERENCES `workout_set_groups`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`exercise_id`) REFERENCES `exercises`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`repetition_unit_id`) REFERENCES `repetition_units`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`weight_unit_id`) REFERENCES `weight_units`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_workout_sets`("id", "user_id", "set_group_id", "exercise_id", "type", "order", "reps", "repetition_unit_id", "weight", "weight_unit_id", "rest_time", "rpe", "completed", "created_at", "updated_at") SELECT "id", "user_id", "set_group_id", "exercise_id", "type", "order", "reps", "repetition_unit_id", "weight", "weight_unit_id", "rest_time", "rpe", "completed", "created_at", "updated_at" FROM `workout_sets`;--> statement-breakpoint
DROP TABLE `workout_sets`;--> statement-breakpoint
ALTER TABLE `__new_workout_sets` RENAME TO `workout_sets`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
ALTER TABLE `exercises` ADD `archived_at` integer;