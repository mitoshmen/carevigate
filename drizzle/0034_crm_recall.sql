ALTER TABLE `clinic_crm_cases` ADD `noShowSlot` varchar(16);
--> statement-breakpoint
ALTER TABLE `clinic_crm_cases` ADD `invitedAt` timestamp NULL;
--> statement-breakpoint
ALTER TABLE `appointment_requests` ADD `recallConsentAt` timestamp NULL;
