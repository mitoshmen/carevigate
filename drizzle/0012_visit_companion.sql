ALTER TABLE `hospital_profiles` ADD COLUMN `checkInBefore` int NOT NULL DEFAULT 60, ADD COLUMN `checkInAfter` int NOT NULL DEFAULT 120;
--> statement-breakpoint
CREATE TABLE `hospital_visit_notes` (
 `appointmentId` varchar(36) NOT NULL PRIMARY KEY,
 `userId` varchar(36) NOT NULL,
 `checklist` json,
 `rating` int,
 `feedback` varchar(500),
 `feedbackAt` timestamp NULL,
 `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CONSTRAINT `hospital_visit_notes_appointment_fk` FOREIGN KEY (`appointmentId`) REFERENCES `appointment_requests`(`id`) ON DELETE CASCADE,
 CONSTRAINT `hospital_visit_notes_user_fk` FOREIGN KEY (`userId`) REFERENCES `social_users`(`id`) ON DELETE CASCADE,
 INDEX `hospital_visit_notes_user_idx` (`userId`)
);
