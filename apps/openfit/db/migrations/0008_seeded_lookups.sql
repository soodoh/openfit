CREATE TABLE `seeded_lookups` (
	`type` text NOT NULL,
	`name` text NOT NULL,
	`lookup_id` text NOT NULL,
	PRIMARY KEY(`type`, `name`)
);
