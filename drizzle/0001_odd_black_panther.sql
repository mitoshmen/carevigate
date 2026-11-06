CREATE TABLE `social_oauth_attempts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`stateHash` varchar(64) NOT NULL,
	`provider` enum('google','telegram') NOT NULL,
	`intent` enum('login','link','reauth') NOT NULL,
	`userId` varchar(36),
	`sessionId` varchar(36),
	`nonce` varchar(128) NOT NULL,
	`codeVerifier` varchar(128) NOT NULL,
	`expiresAt` timestamp NOT NULL,
	`consumedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `social_oauth_attempts_id` PRIMARY KEY(`id`),
	CONSTRAINT `social_oauth_attempts_stateHash_unique` UNIQUE(`stateHash`)
);
--> statement-breakpoint
CREATE TABLE `social_identities` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` varchar(36) NOT NULL,
	`provider` enum('google','telegram') NOT NULL,
	`providerSubject` varchar(255) NOT NULL,
	`email` varchar(320),
	`emailVerified` boolean NOT NULL DEFAULT false,
	`displayName` varchar(255),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`lastSignedIn` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `social_identities_id` PRIMARY KEY(`id`),
	CONSTRAINT `social_identity_provider_subject_uq` UNIQUE(`provider`,`providerSubject`),
	CONSTRAINT `social_identity_user_provider_uq` UNIQUE(`userId`,`provider`)
);
--> statement-breakpoint
CREATE TABLE `social_sessions` (
	`id` varchar(36) NOT NULL,
	`userId` varchar(36) NOT NULL,
	`tokenHash` varchar(64) NOT NULL,
	`authenticatedAt` timestamp NOT NULL DEFAULT (now()),
	`expiresAt` timestamp NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `social_sessions_id` PRIMARY KEY(`id`),
	CONSTRAINT `social_sessions_tokenHash_unique` UNIQUE(`tokenHash`)
);
--> statement-breakpoint
CREATE TABLE `social_users` (
	`id` varchar(36) NOT NULL,
	`displayName` varchar(255),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `social_users_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `social_identities` ADD CONSTRAINT `social_identities_userId_social_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `social_users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `social_sessions` ADD CONSTRAINT `social_sessions_userId_social_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `social_users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `social_oauth_attempt_expiry_idx` ON `social_oauth_attempts` (`expiresAt`);--> statement-breakpoint
CREATE INDEX `social_identity_user_idx` ON `social_identities` (`userId`);--> statement-breakpoint
CREATE INDEX `social_session_user_idx` ON `social_sessions` (`userId`);