ALTER TABLE `notification_settings` ADD `pushEnabled` boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `notification_events` MODIFY COLUMN `channel` enum('email','telegram','push') NOT NULL;--> statement-breakpoint
CREATE TABLE `push_subscriptions` (
	`id` varchar(36) NOT NULL,
	`userId` varchar(36) NOT NULL,
	`endpointHash` varchar(64) NOT NULL,
	`endpoint` text NOT NULL,
	`p256dh` varchar(120) NOT NULL,
	`auth` varchar(40) NOT NULL,
	`device` varchar(60) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `push_subscriptions_id` PRIMARY KEY(`id`),
	CONSTRAINT `push_subscriptions_endpointHash_unique` UNIQUE(`endpointHash`)
);--> statement-breakpoint
ALTER TABLE `push_subscriptions` ADD CONSTRAINT `push_subscriptions_userId_social_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `social_users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `push_user_idx` ON `push_subscriptions` (`userId`);
