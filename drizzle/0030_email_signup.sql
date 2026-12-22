ALTER TABLE `social_identities` MODIFY COLUMN `provider` enum('google','telegram','email') NOT NULL;
--> statement-breakpoint
ALTER TABLE `social_profiles` ADD COLUMN `phone` varchar(25);
--> statement-breakpoint
ALTER TABLE `social_profiles` ADD COLUMN `city` varchar(80);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `email_login_codes` (
	`email` varchar(254) NOT NULL,
	`codeHash` varchar(64) NOT NULL,
	`expiresAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`tries` int NOT NULL DEFAULT 0,
	`sends` int NOT NULL DEFAULT 0,
	`sentAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`pending` text,
	CONSTRAINT `email_login_codes_email` PRIMARY KEY(`email`)
);
