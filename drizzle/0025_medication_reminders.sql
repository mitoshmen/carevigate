CREATE TABLE `medication_reminders` (
	`id` varchar(36) NOT NULL,
	`userId` varchar(36) NOT NULL,
	`familyId` varchar(36),
	`name` varchar(80) NOT NULL,
	`dose` varchar(60),
	`times` varchar(60) NOT NULL,
	`startDate` varchar(10) NOT NULL,
	`endDate` varchar(10),
	`showName` boolean NOT NULL DEFAULT false,
	`active` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `medication_reminders_id` PRIMARY KEY(`id`)
);--> statement-breakpoint
CREATE TABLE `medication_doses` (
	`id` varchar(36) NOT NULL,
	`reminderId` varchar(36) NOT NULL,
	`userId` varchar(36) NOT NULL,
	`date` varchar(10) NOT NULL,
	`time` varchar(5) NOT NULL,
	`takenAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `medication_doses_id` PRIMARY KEY(`id`),
	CONSTRAINT `med_dose_uq` UNIQUE(`reminderId`,`date`,`time`)
);--> statement-breakpoint
ALTER TABLE `medication_reminders` ADD CONSTRAINT `medication_reminders_userId_fk` FOREIGN KEY (`userId`) REFERENCES `social_users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `medication_reminders` ADD CONSTRAINT `medication_reminders_familyId_fk` FOREIGN KEY (`familyId`) REFERENCES `care_family`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `medication_doses` ADD CONSTRAINT `medication_doses_reminderId_fk` FOREIGN KEY (`reminderId`) REFERENCES `medication_reminders`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `medication_doses` ADD CONSTRAINT `medication_doses_userId_fk` FOREIGN KEY (`userId`) REFERENCES `social_users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `med_user_idx` ON `medication_reminders` (`userId`);--> statement-breakpoint
ALTER TABLE `notification_events` MODIFY COLUMN `kind` enum('hour','day','appointment','plan','reply','test','queue','recall','waitlist','review','medication') NOT NULL;
