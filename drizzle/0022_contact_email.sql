ALTER TABLE `notification_settings` ADD `contactEmail` varchar(320);--> statement-breakpoint
ALTER TABLE `notification_settings` ADD `pendingEmail` varchar(320);--> statement-breakpoint
ALTER TABLE `notification_settings` ADD `emailCodeHash` varchar(64);--> statement-breakpoint
ALTER TABLE `notification_settings` ADD `emailCodeExpiresAt` timestamp;--> statement-breakpoint
ALTER TABLE `notification_settings` ADD `emailCodeTries` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `notification_settings` ADD `emailCodeSends` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `notification_settings` ADD `emailCodeSentAt` timestamp;
