CREATE TABLE `appointment_delays` (
	`appointmentId` varchar(36) NOT NULL,
	`userId` varchar(36) NOT NULL,
	`slot` varchar(16) NOT NULL,
	`minutes` int NOT NULL,
	`reportedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `appointment_delays_appointmentId` PRIMARY KEY(`appointmentId`)
);--> statement-breakpoint
ALTER TABLE `appointment_delays` ADD CONSTRAINT `appointment_delays_appointmentId_fk` FOREIGN KEY (`appointmentId`) REFERENCES `appointment_requests`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `appointment_delays` ADD CONSTRAINT `appointment_delays_userId_fk` FOREIGN KEY (`userId`) REFERENCES `social_users`(`id`) ON DELETE cascade ON UPDATE no action;
