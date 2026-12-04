ALTER TABLE `notification_events` MODIFY COLUMN `state` enum('pending','sending','sent','failed','skipped','scheduled') NOT NULL DEFAULT 'pending';--> statement-breakpoint
ALTER TABLE `notification_events` ADD `scheduledFor` timestamp;--> statement-breakpoint
ALTER TABLE `notification_events` ADD `providerId` varchar(100);
