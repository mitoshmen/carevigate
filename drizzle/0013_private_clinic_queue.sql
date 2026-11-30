ALTER TABLE `hospital_profiles` ADD `remoteQueueEnabled` boolean NOT NULL DEFAULT false;
--> statement-breakpoint
ALTER TABLE `hospital_queue` ADD `arrivedAt` timestamp NULL;
--> statement-breakpoint
UPDATE `hospital_queue` SET `arrivedAt` = `createdAt`;
