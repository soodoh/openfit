CREATE INDEX `exercise_images_exercise_id_idx` ON `exercise_images` (`exercise_id`);--> statement-breakpoint
CREATE INDEX `exercise_instructions_exercise_id_idx` ON `exercise_instructions` (`exercise_id`);--> statement-breakpoint
CREATE INDEX `exercise_primary_muscles_exercise_id_idx` ON `exercise_primary_muscles` (`exercise_id`);--> statement-breakpoint
CREATE INDEX `exercise_secondary_muscles_exercise_id_idx` ON `exercise_secondary_muscles` (`exercise_id`);--> statement-breakpoint
CREATE INDEX `exercises_created_by_user_id_idx` ON `exercises` (`created_by_user_id`);--> statement-breakpoint
CREATE INDEX `exercises_name_idx` ON `exercises` (`name`);