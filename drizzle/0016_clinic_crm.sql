CREATE TABLE `clinic_crm_cases` (
 `appointmentId` varchar(36) NOT NULL PRIMARY KEY,
 `clinicId` varchar(36) NOT NULL,
 `stage` enum('new','contacted','waiting') NOT NULL DEFAULT 'new',
 `assigneeId` varchar(36),
 `note` varchar(1000) NOT NULL DEFAULT '',
 `version` int NOT NULL DEFAULT 0,
 `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CONSTRAINT `crm_cases_visit_fk` FOREIGN KEY (`appointmentId`) REFERENCES `appointment_requests` (`id`) ON DELETE CASCADE,
 CONSTRAINT `crm_cases_clinic_fk` FOREIGN KEY (`clinicId`) REFERENCES `booking_clinics` (`id`) ON DELETE CASCADE,
 CONSTRAINT `crm_cases_assignee_fk` FOREIGN KEY (`assigneeId`) REFERENCES `social_users` (`id`) ON DELETE SET NULL,
 INDEX `crm_cases_clinic_idx` (`clinicId`)
);
--> statement-breakpoint
CREATE TABLE `clinic_crm_tasks` (
 `id` varchar(36) NOT NULL PRIMARY KEY,
 `appointmentId` varchar(36) NOT NULL,
 `clinicId` varchar(36) NOT NULL,
 `title` varchar(160) NOT NULL,
 `dueAt` timestamp NOT NULL,
 `assigneeId` varchar(36),
 `state` enum('open','done') NOT NULL DEFAULT 'open',
 `version` int NOT NULL DEFAULT 0,
 `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
 `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CONSTRAINT `crm_tasks_visit_fk` FOREIGN KEY (`appointmentId`) REFERENCES `appointment_requests` (`id`) ON DELETE CASCADE,
 CONSTRAINT `crm_tasks_clinic_fk` FOREIGN KEY (`clinicId`) REFERENCES `booking_clinics` (`id`) ON DELETE CASCADE,
 CONSTRAINT `crm_tasks_assignee_fk` FOREIGN KEY (`assigneeId`) REFERENCES `social_users` (`id`) ON DELETE SET NULL,
 INDEX `crm_tasks_due_idx` (`clinicId`,`state`,`dueAt`),
 INDEX `crm_tasks_visit_idx` (`appointmentId`)
);
--> statement-breakpoint
ALTER TABLE `appointment_requests` ADD INDEX `crm_appointments_page_idx` (`clinicId`,`createdAt`,`id`);
