CREATE TABLE `clinic_reviews` (
	`appointmentId` varchar(36) NOT NULL,
	`userId` varchar(36) NOT NULL,
	`clinicId` varchar(36) NOT NULL,
	`rating` int NOT NULL,
	`comment` varchar(500),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `clinic_reviews_appointmentId` PRIMARY KEY(`appointmentId`)
);--> statement-breakpoint
ALTER TABLE `clinic_reviews` ADD CONSTRAINT `clinic_reviews_appointmentId_fk` FOREIGN KEY (`appointmentId`) REFERENCES `appointment_requests`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `clinic_reviews` ADD CONSTRAINT `clinic_reviews_userId_fk` FOREIGN KEY (`userId`) REFERENCES `social_users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `clinic_reviews` ADD CONSTRAINT `clinic_reviews_clinicId_fk` FOREIGN KEY (`clinicId`) REFERENCES `booking_clinics`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `clinic_reviews_clinic_idx` ON `clinic_reviews` (`clinicId`);--> statement-breakpoint
ALTER TABLE `notification_events` MODIFY COLUMN `kind` enum('hour','day','appointment','plan','reply','test','queue','recall','waitlist','review') NOT NULL;
