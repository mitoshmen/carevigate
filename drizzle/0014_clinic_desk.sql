CREATE TABLE `clinic_managers` (
 `id` varchar(36) NOT NULL PRIMARY KEY,
 `userId` varchar(36) NOT NULL,
 `clinicId` varchar(36) NOT NULL,
 `active` boolean NOT NULL DEFAULT true,
 `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
 `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CONSTRAINT `clinic_managers_user_fk` FOREIGN KEY (`userId`) REFERENCES `social_users` (`id`) ON DELETE CASCADE,
 CONSTRAINT `clinic_managers_clinic_fk` FOREIGN KEY (`clinicId`) REFERENCES `booking_clinics` (`id`) ON DELETE CASCADE,
 CONSTRAINT `clinic_managers_uq` UNIQUE (`userId`,`clinicId`)
);
--> statement-breakpoint
CREATE TABLE `clinic_desk_audit` (
 `id` varchar(36) NOT NULL PRIMARY KEY,
 `clinicId` varchar(36) NOT NULL,
 `actor` varchar(36) NOT NULL,
 `action` varchar(80) NOT NULL,
 `referenceId` varchar(36) NOT NULL,
 `reason` varchar(300),
 `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT `clinic_desk_audit_clinic_fk` FOREIGN KEY (`clinicId`) REFERENCES `booking_clinics` (`id`) ON DELETE CASCADE,
 INDEX `clinic_desk_audit_clinic_idx` (`clinicId`)
);
