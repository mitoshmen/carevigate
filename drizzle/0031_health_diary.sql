CREATE TABLE `diary_entries` (
	`id` varchar(36) NOT NULL,
	`userId` varchar(36) NOT NULL,
	`familyId` varchar(36),
	`kind` enum('therapy','oncology','pediatrics') NOT NULL,
	`date` varchar(10) NOT NULL,
	`values` json NOT NULL,
	`note` varchar(500) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `diary_entries_id` PRIMARY KEY(`id`),
	CONSTRAINT `diary_entries_user_fk` FOREIGN KEY (`userId`) REFERENCES `social_users`(`id`) ON DELETE cascade,
	CONSTRAINT `diary_entries_family_fk` FOREIGN KEY (`familyId`) REFERENCES `care_family`(`id`) ON DELETE cascade,
	INDEX `diary_entries_user_idx` (`userId`,`date`)
);
--> statement-breakpoint
CREATE TABLE `diary_shares` (
	`appointmentId` varchar(36) NOT NULL,
	`userId` varchar(36) NOT NULL,
	`clinicId` varchar(36) NOT NULL,
	`familyId` varchar(36),
	`consentAt` timestamp NOT NULL DEFAULT (now()),
	`revokedAt` timestamp NULL,
	CONSTRAINT `diary_shares_appointmentId` PRIMARY KEY(`appointmentId`),
	CONSTRAINT `diary_shares_appointment_fk` FOREIGN KEY (`appointmentId`) REFERENCES `appointment_requests`(`id`) ON DELETE cascade,
	CONSTRAINT `diary_shares_user_fk` FOREIGN KEY (`userId`) REFERENCES `social_users`(`id`) ON DELETE cascade,
	CONSTRAINT `diary_shares_family_fk` FOREIGN KEY (`familyId`) REFERENCES `care_family`(`id`) ON DELETE cascade,
	INDEX `diary_shares_clinic_idx` (`clinicId`)
);
