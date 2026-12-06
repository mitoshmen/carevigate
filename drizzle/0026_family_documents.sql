CREATE TABLE `family_documents` (
	`id` varchar(36) NOT NULL,
	`userId` varchar(36) NOT NULL,
	`familyId` varchar(36),
	`kind` enum('certificate','test','vaccination','prescription','other') NOT NULL,
	`title` varchar(160) NOT NULL,
	`docDate` varchar(10),
	`nextDate` varchar(10),
	`note` varchar(500),
	`image` mediumtext,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `family_documents_id` PRIMARY KEY(`id`)
);--> statement-breakpoint
ALTER TABLE `family_documents` ADD CONSTRAINT `family_documents_userId_fk` FOREIGN KEY (`userId`) REFERENCES `social_users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `family_documents` ADD CONSTRAINT `family_documents_familyId_fk` FOREIGN KEY (`familyId`) REFERENCES `care_family`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `family_doc_user_idx` ON `family_documents` (`userId`);--> statement-breakpoint
ALTER TABLE `notification_events` MODIFY COLUMN `kind` enum('hour','day','appointment','plan','reply','test','queue','recall','waitlist','review','medication','document') NOT NULL;
