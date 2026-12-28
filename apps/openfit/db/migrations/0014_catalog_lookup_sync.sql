CREATE TABLE `catalog_equipment_splits` (
	`catalog_key` text PRIMARY KEY NOT NULL
);
--> statement-breakpoint
CREATE TABLE `catalog_sync` (
	`id` integer PRIMARY KEY NOT NULL,
	`version` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `categories` ADD `retired_at` integer;--> statement-breakpoint
ALTER TABLE `equipment` ADD `retired_at` integer;--> statement-breakpoint
ALTER TABLE `muscle_groups` ADD `retired_at` integer;--> statement-breakpoint
ALTER TABLE `repetition_units` ADD `retired_at` integer;--> statement-breakpoint
ALTER TABLE `weight_units` ADD `retired_at` integer;