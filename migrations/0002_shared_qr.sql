CREATE TABLE `entry_throttle` (
	`id` text PRIMARY KEY NOT NULL,
	`failed_count` integer DEFAULT 0 NOT NULL,
	`locked_until` text,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `readings` ADD `key_lookup` text;--> statement-breakpoint
CREATE INDEX `readings_key_lookup_idx` ON `readings` (`key_lookup`);