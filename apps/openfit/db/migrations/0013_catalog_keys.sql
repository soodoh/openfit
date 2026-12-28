CREATE TABLE `exercise_aliases` (
	`id` text PRIMARY KEY NOT NULL,
	`exercise_id` text NOT NULL,
	`alias` text NOT NULL,
	`normalized_alias` text NOT NULL,
	`is_import_default` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`exercise_id`) REFERENCES `exercises`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `exercise_aliases_exercise_id_normalized_alias_unique` ON `exercise_aliases` (`exercise_id`,`normalized_alias`);--> statement-breakpoint
CREATE UNIQUE INDEX `exercise_aliases_import_default_unique` ON `exercise_aliases` (`normalized_alias`) WHERE "exercise_aliases"."is_import_default" = 1;--> statement-breakpoint
ALTER TABLE `exercises` ADD `catalog_key` text;--> statement-breakpoint
CREATE UNIQUE INDEX `exercises_catalog_key_unique` ON `exercises` (`catalog_key`);--> statement-breakpoint
ALTER TABLE `categories` ADD `catalog_key` text;--> statement-breakpoint
CREATE UNIQUE INDEX `categories_catalog_key_unique` ON `categories` (`catalog_key`);--> statement-breakpoint
ALTER TABLE `equipment` ADD `catalog_key` text;--> statement-breakpoint
CREATE UNIQUE INDEX `equipment_catalog_key_unique` ON `equipment` (`catalog_key`);--> statement-breakpoint
ALTER TABLE `muscle_groups` ADD `catalog_key` text;--> statement-breakpoint
CREATE UNIQUE INDEX `muscle_groups_catalog_key_unique` ON `muscle_groups` (`catalog_key`);--> statement-breakpoint
ALTER TABLE `repetition_units` ADD `catalog_key` text;--> statement-breakpoint
CREATE UNIQUE INDEX `repetition_units_catalog_key_unique` ON `repetition_units` (`catalog_key`);--> statement-breakpoint
ALTER TABLE `weight_units` ADD `catalog_key` text;--> statement-breakpoint
CREATE UNIQUE INDEX `weight_units_catalog_key_unique` ON `weight_units` (`catalog_key`);