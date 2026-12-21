CREATE TABLE `care_family` (
 `id` varchar(36) NOT NULL PRIMARY KEY, `userId` varchar(36) NOT NULL, `name` varchar(80) NOT NULL, `relationship` enum('child','relative') NOT NULL, `birthYear` int NULL, `consentAt` timestamp NOT NULL, `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
 INDEX `care_family_user_idx` (`userId`), FOREIGN KEY (`userId`) REFERENCES `social_users` (`id`) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE `appointment_requests` ADD COLUMN `familyId` varchar(36) NULL;
--> statement-breakpoint
ALTER TABLE `appointment_requests` ADD CONSTRAINT `appointment_family_fk` FOREIGN KEY (`familyId`) REFERENCES `care_family` (`id`) ON DELETE SET NULL;
--> statement-breakpoint
CREATE TABLE `care_clinics` (
 `clinicId` varchar(36) NOT NULL PRIMARY KEY, `details` json NOT NULL, `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY (`clinicId`) REFERENCES `booking_clinics` (`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `care_records` (
 `appointmentId` varchar(36) NOT NULL PRIMARY KEY, `userId` varchar(36) NOT NULL, `intake` json NULL, `aftercare` json NULL, `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY (`appointmentId`) REFERENCES `appointment_requests` (`id`) ON DELETE CASCADE,
 FOREIGN KEY (`userId`) REFERENCES `social_users` (`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `care_waitlist` (
 `id` varchar(36) NOT NULL PRIMARY KEY, `userId` varchar(36) NOT NULL, `clinicId` varchar(36) NOT NULL, `familyId` varchar(36) NULL, `name` varchar(80) NOT NULL, `phone` varchar(25) NOT NULL, `dateFrom` varchar(10) NOT NULL, `dateTo` varchar(10) NOT NULL, `timeFrom` varchar(5) NOT NULL, `timeTo` varchar(5) NOT NULL,
 `status` enum('waiting','offered','requested','cancelled','declined') NOT NULL DEFAULT 'waiting', `offerDate` varchar(10) NULL, `offerTime` varchar(5) NULL, `expiresAt` timestamp NULL, `consentAt` timestamp NOT NULL, `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
 INDEX `care_wait_user_idx` (`userId`), FOREIGN KEY (`userId`) REFERENCES `social_users` (`id`) ON DELETE CASCADE,
 FOREIGN KEY (`clinicId`) REFERENCES `booking_clinics` (`id`), FOREIGN KEY (`familyId`) REFERENCES `care_family` (`id`) ON DELETE SET NULL
);
