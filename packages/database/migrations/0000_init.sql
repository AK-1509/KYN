CREATE TABLE `audience_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`creator_id` text NOT NULL,
	`source` text NOT NULL,
	`geography` text DEFAULT '{}' NOT NULL,
	`age_distribution` text DEFAULT '{}' NOT NULL,
	`gender_distribution` text DEFAULT '{}' NOT NULL,
	`import_batch_id` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`creator_id`) REFERENCES `creator_profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `audience_creator_idx` ON `audience_snapshots` (`creator_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `campaign_observations` (
	`id` text PRIMARY KEY NOT NULL,
	`campaign_id` text NOT NULL,
	`user_id` text NOT NULL,
	`observed_at` text NOT NULL,
	`hits` integer,
	`qualified_exposures` integer,
	`outbound_clicks` integer,
	`leads` integer,
	`sales` integer,
	`approved_conversions` integer,
	`merchant_revenue_minor` integer,
	`commissions_minor` integer,
	`refunds` integer,
	`guaranteed_compensation_minor` integer,
	`campaign_costs_minor` integer,
	`attribution_method` text NOT NULL,
	`maturity` text NOT NULL,
	`data_source` text NOT NULL,
	`import_batch_id` text,
	`notes` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`import_batch_id`) REFERENCES `import_batches`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `observations_campaign_idx` ON `campaign_observations` (`campaign_id`,`observed_at`);--> statement-breakpoint
CREATE TABLE `campaigns` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`creator_id` text NOT NULL,
	`opportunity_id` text,
	`sponsor_id` text NOT NULL,
	`program_id` text,
	`name` text NOT NULL,
	`product` text,
	`funnel_type` text NOT NULL,
	`placement` text DEFAULT 'integration' NOT NULL,
	`content_url` text,
	`published_at` text,
	`measurement_window_days` integer DEFAULT 30 NOT NULL,
	`guaranteed_fee_minor` integer DEFAULT 0 NOT NULL,
	`commission_pct` real,
	`payout_per_conversion_minor` integer,
	`campaign_costs_minor` integer DEFAULT 0 NOT NULL,
	`currency` text DEFAULT 'USD' NOT NULL,
	`original_forecast_id` text,
	`status` text DEFAULT 'active' NOT NULL,
	`applied_to_forecasts_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`creator_id`) REFERENCES `creator_profiles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`opportunity_id`) REFERENCES `outreach_opportunities`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`sponsor_id`) REFERENCES `sponsors`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`original_forecast_id`) REFERENCES `forecast_snapshots`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `campaigns_user_idx` ON `campaigns` (`user_id`);--> statement-breakpoint
CREATE INDEX `campaigns_creator_idx` ON `campaigns` (`creator_id`);--> statement-breakpoint
CREATE TABLE `content_classifications` (
	`id` text PRIMARY KEY NOT NULL,
	`content_id` text NOT NULL,
	`user_id` text NOT NULL,
	`primary_niche` text,
	`secondary_niche` text,
	`topic` text,
	`format` text NOT NULL,
	`commercial_intent` text NOT NULL,
	`product_verticals` text DEFAULT '[]' NOT NULL,
	`placements` text DEFAULT '[]' NOT NULL,
	`offer_types` text DEFAULT '[]' NOT NULL,
	`markets` text DEFAULT '[]' NOT NULL,
	`explanation` text NOT NULL,
	`evidence` text,
	`confidence_note` text,
	`is_corrected` integer DEFAULT false NOT NULL,
	`classifier_version` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`content_id`) REFERENCES `content_records`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `content_classifications_content_id_unique` ON `content_classifications` (`content_id`);--> statement-breakpoint
CREATE TABLE `content_records` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`creator_id` text NOT NULL,
	`external_id` text,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`transcript` text,
	`views` integer,
	`likes` integer,
	`comments` integer,
	`published_at` text,
	`duration_seconds` integer,
	`thumbnail_url` text,
	`is_sponsored` integer DEFAULT false NOT NULL,
	`source` text DEFAULT 'manual' NOT NULL,
	`import_batch_id` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`creator_id`) REFERENCES `creator_profiles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`import_batch_id`) REFERENCES `import_batches`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `content_creator_idx` ON `content_records` (`creator_id`);--> statement-breakpoint
CREATE TABLE `creator_hitlists` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`creator_id` text NOT NULL,
	`sponsor_id` text NOT NULL,
	`program_id` text,
	`latest_forecast_id` text,
	`previous_forecast_id` text,
	`notes` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`creator_id`) REFERENCES `creator_profiles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`sponsor_id`) REFERENCES `sponsors`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`latest_forecast_id`) REFERENCES `forecast_snapshots`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`previous_forecast_id`) REFERENCES `forecast_snapshots`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `hitlist_creator_sponsor` ON `creator_hitlists` (`creator_id`,`sponsor_id`);--> statement-breakpoint
CREATE INDEX `hitlist_user_idx` ON `creator_hitlists` (`user_id`);--> statement-breakpoint
CREATE TABLE `creator_profiles` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`creator_name` text NOT NULL,
	`channel_name` text NOT NULL,
	`platform` text NOT NULL,
	`channel_url` text,
	`subscribers` integer,
	`median_views` integer NOT NULL,
	`uploads_per_month` real,
	`primary_niche` text NOT NULL,
	`secondary_niches` text DEFAULT '[]' NOT NULL,
	`scenario_ctr` real,
	`campaign_assumptions` text DEFAULT '{}' NOT NULL,
	`avatar_url` text,
	`version` integer DEFAULT 1 NOT NULL,
	`is_demo` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `creator_profiles_user_idx` ON `creator_profiles` (`user_id`);--> statement-breakpoint
CREATE TABLE `forecast_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`creator_id` text NOT NULL,
	`sponsor_id` text NOT NULL,
	`program_id` text,
	`kind` text NOT NULL,
	`label` text,
	`profile_version` integer,
	`program_version` integer,
	`catalog_version` text,
	`horizon_days` integer NOT NULL,
	`assumptions` text NOT NULL,
	`benchmark_ids` text DEFAULT '[]' NOT NULL,
	`model_version` text NOT NULL,
	`data_availability` text NOT NULL,
	`limitations` text DEFAULT '[]' NOT NULL,
	`family` text NOT NULL,
	`status` text NOT NULL,
	`expected_approved` real,
	`net_earnings_minor` integer,
	`currency` text NOT NULL,
	`result` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`creator_id`) REFERENCES `creator_profiles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`sponsor_id`) REFERENCES `sponsors`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `forecasts_creator_idx` ON `forecast_snapshots` (`creator_id`,`sponsor_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `forecasts_user_idx` ON `forecast_snapshots` (`user_id`);--> statement-breakpoint
CREATE TABLE `import_batches` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`creator_id` text,
	`kind` text NOT NULL,
	`filename` text,
	`row_count` integer DEFAULT 0 NOT NULL,
	`accepted` integer DEFAULT 0 NOT NULL,
	`rejected` integer DEFAULT 0 NOT NULL,
	`errors` text DEFAULT '[]' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`creator_id`) REFERENCES `creator_profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `import_batches_user_idx` ON `import_batches` (`user_id`);--> statement-breakpoint
CREATE TABLE `marketing_benchmarks` (
	`id` text PRIMARY KEY NOT NULL,
	`source` text NOT NULL,
	`source_url` text NOT NULL,
	`license` text,
	`funnel_stage` text NOT NULL,
	`acquisition_channel` text NOT NULL,
	`product_vertical` text,
	`merchant` text,
	`rate` real,
	`evidence_class` text NOT NULL,
	`verified_at` text,
	`record` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `benchmarks_stage_idx` ON `marketing_benchmarks` (`funnel_stage`,`product_vertical`);--> statement-breakpoint
CREATE TABLE `model_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`version` text NOT NULL,
	`kind` text NOT NULL,
	`description` text,
	`metrics` text,
	`artifact_path` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `oauth_states` (
	`state` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`code_verifier` text NOT NULL,
	`expires_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `outreach_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`opportunity_id` text NOT NULL,
	`user_id` text NOT NULL,
	`direction` text NOT NULL,
	`kind` text,
	`subject` text NOT NULL,
	`body` text NOT NULL,
	`status` text NOT NULL,
	`channel` text NOT NULL,
	`sent_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`opportunity_id`) REFERENCES `outreach_opportunities`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `messages_opportunity_idx` ON `outreach_messages` (`opportunity_id`);--> statement-breakpoint
CREATE TABLE `outreach_notes` (
	`id` text PRIMARY KEY NOT NULL,
	`opportunity_id` text NOT NULL,
	`user_id` text NOT NULL,
	`body` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`opportunity_id`) REFERENCES `outreach_opportunities`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `notes_opportunity_idx` ON `outreach_notes` (`opportunity_id`);--> statement-breakpoint
CREATE TABLE `outreach_opportunities` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`creator_id` text NOT NULL,
	`sponsor_id` text NOT NULL,
	`program_id` text,
	`stage` text NOT NULL,
	`forecast_id` text,
	`contact_name` text,
	`contact_email` text,
	`contact_url` text,
	`contact_provenance` text,
	`contact_verified_at` text,
	`proposed_terms` text,
	`agreed_terms` text,
	`agreed_guaranteed_fee_minor` integer,
	`agreed_commission_pct` real,
	`agreed_payout_minor` integer,
	`opted_out` integer DEFAULT false NOT NULL,
	`follow_ups_sent` integer DEFAULT 0 NOT NULL,
	`last_contacted_at` text,
	`closed_reason` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`creator_id`) REFERENCES `creator_profiles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`sponsor_id`) REFERENCES `sponsors`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`forecast_id`) REFERENCES `forecast_snapshots`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `opportunity_creator_sponsor` ON `outreach_opportunities` (`creator_id`,`sponsor_id`);--> statement-breakpoint
CREATE INDEX `opportunity_user_stage_idx` ON `outreach_opportunities` (`user_id`,`stage`);--> statement-breakpoint
CREATE TABLE `outreach_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`opportunity_id` text NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`due_date` text NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`note` text,
	`completed_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`opportunity_id`) REFERENCES `outreach_opportunities`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `tasks_user_due_idx` ON `outreach_tasks` (`user_id`,`status`,`due_date`);--> statement-breakpoint
CREATE TABLE `rate_limits` (
	`key` text PRIMARY KEY NOT NULL,
	`window_start` integer NOT NULL,
	`count` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`csrf_token` text NOT NULL,
	`expires_at` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `sessions_user_idx` ON `sessions` (`user_id`);--> statement-breakpoint
CREATE TABLE `social_connections` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`creator_id` text,
	`provider` text NOT NULL,
	`external_channel_id` text,
	`scopes` text,
	`access_token_enc` text,
	`refresh_token_enc` text,
	`token_expires_at` text,
	`last_synced_at` text,
	`status` text DEFAULT 'connected' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`creator_id`) REFERENCES `creator_profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `social_connections_user_provider` ON `social_connections` (`user_id`,`provider`);--> statement-breakpoint
CREATE TABLE `sponsor_contacts` (
	`id` text PRIMARY KEY NOT NULL,
	`sponsor_id` text NOT NULL,
	`owner_user_id` text,
	`type` text NOT NULL,
	`value` text NOT NULL,
	`source_url` text,
	`verified_at` text,
	FOREIGN KEY (`sponsor_id`) REFERENCES `sponsors`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`owner_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `sponsor_contacts_sponsor_idx` ON `sponsor_contacts` (`sponsor_id`);--> statement-breakpoint
CREATE TABLE `sponsor_products` (
	`id` text PRIMARY KEY NOT NULL,
	`sponsor_id` text NOT NULL,
	`name` text NOT NULL,
	`vertical` text NOT NULL,
	`price_min_minor` integer,
	`price_max_minor` integer,
	`currency` text,
	`source_url` text,
	FOREIGN KEY (`sponsor_id`) REFERENCES `sponsors`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `sponsor_products_sponsor_idx` ON `sponsor_products` (`sponsor_id`);--> statement-breakpoint
CREATE TABLE `sponsor_programs` (
	`id` text PRIMARY KEY NOT NULL,
	`sponsor_id` text NOT NULL,
	`name` text NOT NULL,
	`program_type` text NOT NULL,
	`status` text NOT NULL,
	`network` text,
	`program_url` text,
	`application_url` text,
	`compensation_models` text DEFAULT '[]' NOT NULL,
	`commission_rate_pct` real,
	`commission_rate_max_pct` real,
	`payout_per_conversion_minor` integer,
	`currency` text,
	`cookie_days` integer,
	`conversion_event` text,
	`terms_excerpt` text,
	`terms_source_url` text,
	`is_fictional` integer DEFAULT false NOT NULL,
	`demo_assumptions` text,
	`version` integer DEFAULT 1 NOT NULL,
	`verified_at` text,
	FOREIGN KEY (`sponsor_id`) REFERENCES `sponsors`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `sponsor_programs_sponsor_idx` ON `sponsor_programs` (`sponsor_id`);--> statement-breakpoint
CREATE INDEX `sponsor_programs_status_idx` ON `sponsor_programs` (`status`);--> statement-breakpoint
CREATE TABLE `sponsor_sources` (
	`id` text PRIMARY KEY NOT NULL,
	`sponsor_id` text NOT NULL,
	`url` text NOT NULL,
	`title` text,
	`kind` text,
	`accessed_at` text,
	FOREIGN KEY (`sponsor_id`) REFERENCES `sponsors`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `sponsor_sources_sponsor_idx` ON `sponsor_sources` (`sponsor_id`);--> statement-breakpoint
CREATE TABLE `sponsors` (
	`id` text PRIMARY KEY NOT NULL,
	`brand_name` text NOT NULL,
	`website` text,
	`description` text,
	`logo_url` text,
	`industry` text,
	`product_verticals` text DEFAULT '[]' NOT NULL,
	`target_markets` text DEFAULT '[]' NOT NULL,
	`owner_user_id` text,
	`is_fictional` integer DEFAULT false NOT NULL,
	`catalog_version` text,
	`verified_at` text,
	`verification_method` text,
	`notes` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`owner_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `sponsors_owner_idx` ON `sponsors` (`owner_user_id`);--> statement-breakpoint
CREATE INDEX `sponsors_industry_idx` ON `sponsors` (`industry`);--> statement-breakpoint
CREATE INDEX `sponsors_name_idx` ON `sponsors` (`brand_name`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`name` text NOT NULL,
	`password_hash` text NOT NULL,
	`password_salt` text NOT NULL,
	`password_iterations` integer NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);