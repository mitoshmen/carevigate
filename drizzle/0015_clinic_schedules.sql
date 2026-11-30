CREATE TABLE `clinic_schedules` (
 `clinicId` varchar(36) NOT NULL PRIMARY KEY,
 `configuration` json NOT NULL,
 `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CONSTRAINT `clinic_schedules_clinic_fk` FOREIGN KEY (`clinicId`) REFERENCES `booking_clinics` (`id`) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE `appointment_requests` ADD `providerKey` varchar(36), ADD `serviceKey` varchar(36), ADD `durationMinutes` int, ADD INDEX `clinic_schedule_date_idx` (`clinicId`,`status`,`confirmedDate`);
--> statement-breakpoint
CREATE TABLE `appointment_attendance` (
 `appointmentId` varchar(36) NOT NULL PRIMARY KEY,
 `userId` varchar(36) NOT NULL,
 `slotStamp` varchar(64) NOT NULL,
 `acceptedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT `appointment_attendance_visit_fk` FOREIGN KEY (`appointmentId`) REFERENCES `appointment_requests` (`id`) ON DELETE CASCADE,
 CONSTRAINT `appointment_attendance_user_fk` FOREIGN KEY (`userId`) REFERENCES `social_users` (`id`) ON DELETE CASCADE
);
