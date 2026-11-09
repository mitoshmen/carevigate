CREATE TABLE IF NOT EXISTS `booking_clinics` (
 `id` varchar(36) PRIMARY KEY, `name` varchar(120) NOT NULL, `address` varchar(240) NOT NULL, `phone` varchar(25) NOT NULL, `agreementConfirmed` boolean NOT NULL, `active` boolean NOT NULL DEFAULT false, `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `appointment_requests` (
 `id` varchar(36) PRIMARY KEY, `userId` varchar(36) NOT NULL, `clinicId` varchar(36) NOT NULL, `clinicName` varchar(120) NOT NULL, `name` varchar(80) NOT NULL, `phone` varchar(25) NOT NULL, `requestedDate` varchar(10) NOT NULL, `requestedTime` varchar(5) NOT NULL, `confirmedDate` varchar(10), `confirmedTime` varchar(5), `status` enum('requested','confirmed','cancelled','completed') NOT NULL DEFAULT 'requested', `slotKey` varchar(64) UNIQUE, `consentAt` timestamp NOT NULL, `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP, `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 INDEX `appointment_user_idx` (`userId`), FOREIGN KEY (`userId`) REFERENCES `social_users` (`id`) ON DELETE CASCADE, FOREIGN KEY (`clinicId`) REFERENCES `booking_clinics` (`id`)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `subscription_requests` (
 `id` varchar(36) PRIMARY KEY, `userId` varchar(36) NOT NULL, `plan` enum('doctor','clinic') NOT NULL, `amount` int NOT NULL, `status` enum('awaiting_provider') NOT NULL DEFAULT 'awaiting_provider', `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE INDEX `subscription_request_user_plan` (`userId`,`plan`), FOREIGN KEY (`userId`) REFERENCES `social_users` (`id`) ON DELETE CASCADE
);
