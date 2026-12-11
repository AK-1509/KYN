ALTER TABLE `users` ADD `terms_version` text;--> statement-breakpoint
ALTER TABLE `users` ADD `terms_accepted_at` text;--> statement-breakpoint
ALTER TABLE `users` ADD `data_sharing` integer;--> statement-breakpoint
ALTER TABLE `users` ADD `data_sharing_version` text;--> statement-breakpoint
ALTER TABLE `users` ADD `data_sharing_at` text;--> statement-breakpoint
ALTER TABLE `creator_profiles` ADD `stage` text DEFAULT 'established' NOT NULL;
--> statement-breakpoint
ALTER TABLE `creator_profiles` ADD `profile_source` text DEFAULT 'manual' NOT NULL;
--> statement-breakpoint
UPDATE `creator_profiles` SET `profile_source` = 'youtube_link' WHERE `id` IN (SELECT `creator_id` FROM `content_records` WHERE `source` = 'youtube_link');--> statement-breakpoint
UPDATE `creator_profiles` SET `profile_source` = 'youtube' WHERE `id` IN (SELECT `creator_id` FROM `content_records` WHERE `source` = 'youtube');
