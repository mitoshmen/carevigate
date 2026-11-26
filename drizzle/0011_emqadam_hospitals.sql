CREATE TABLE `hospital_profiles` (
 `clinicId` varchar(36) NOT NULL PRIMARY KEY,
 `kind` enum('hospital','clinic','oncology') NOT NULL DEFAULT 'hospital',
 `queueEnabled` boolean NOT NULL DEFAULT false,
 `published` boolean NOT NULL DEFAULT false,
 `map` json,
 `verifiedAt` timestamp NULL,
 `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CONSTRAINT `hospital_profiles_clinic_fk` FOREIGN KEY (`clinicId`) REFERENCES `booking_clinics`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `hospital_queue` (
 `id` varchar(36) NOT NULL PRIMARY KEY,
 `appointmentId` varchar(36) NOT NULL UNIQUE,
 `userId` varchar(36) NOT NULL,
 `clinicId` varchar(36) NOT NULL,
 `ticket` varchar(16) NOT NULL UNIQUE,
 `visitDate` varchar(10) NOT NULL,
 `visitTime` varchar(5) NOT NULL,
 `status` enum('waiting','called','completed','skipped','cancelled') NOT NULL DEFAULT 'waiting',
 `priority` int NOT NULL DEFAULT 0,
 `destination` varchar(40),
 `lastActor` varchar(36),
 `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
 `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CONSTRAINT `hospital_queue_appointment_fk` FOREIGN KEY (`appointmentId`) REFERENCES `appointment_requests`(`id`) ON DELETE CASCADE,
 CONSTRAINT `hospital_queue_user_fk` FOREIGN KEY (`userId`) REFERENCES `social_users`(`id`) ON DELETE CASCADE,
 CONSTRAINT `hospital_queue_clinic_fk` FOREIGN KEY (`clinicId`) REFERENCES `booking_clinics`(`id`) ON DELETE CASCADE,
 INDEX `hospital_queue_day_idx` (`clinicId`,`visitDate`),
 INDEX `hospital_queue_user_idx` (`userId`)
);
--> statement-breakpoint
ALTER TABLE `notification_events` MODIFY COLUMN `kind` enum('hour','day','appointment','plan','reply','test','queue') NOT NULL;
