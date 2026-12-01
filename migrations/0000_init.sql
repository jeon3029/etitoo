CREATE TABLE `access_logs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`reading_id` text NOT NULL,
	`event` text NOT NULL,
	`ip_hash` text,
	`user_agent` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `access_logs_reading_created_idx` ON `access_logs` (`reading_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `admin_users` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`password_hash` text NOT NULL,
	`failed_count` integer DEFAULT 0 NOT NULL,
	`locked_until` text,
	`last_login_at` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `admin_users_email_unique` ON `admin_users` (`email`);--> statement-breakpoint
CREATE TABLE `app_settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text DEFAULT '' NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `readings` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`customer_name` text NOT NULL,
	`order_no` text,
	`admin_memo` text,
	`key_type` text NOT NULL,
	`key_hash` text NOT NULL,
	`key_hint` text NOT NULL,
	`title` text NOT NULL,
	`content_md` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`expires_at` text,
	`session_version` integer DEFAULT 1 NOT NULL,
	`failed_count` integer DEFAULT 0 NOT NULL,
	`locked_until` text,
	`view_count` integer DEFAULT 0 NOT NULL,
	`last_viewed_at` text,
	`published_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `readings_slug_unique` ON `readings` (`slug`);--> statement-breakpoint
CREATE INDEX `readings_customer_name_idx` ON `readings` (`customer_name`);--> statement-breakpoint
CREATE INDEX `readings_order_no_idx` ON `readings` (`order_no`);--> statement-breakpoint
CREATE INDEX `readings_updated_at_idx` ON `readings` (`updated_at`);