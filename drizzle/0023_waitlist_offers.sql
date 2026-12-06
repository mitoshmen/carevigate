ALTER TABLE `care_waitlist` ADD `autoOffer` boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `care_waitlist` ADD `skipSlot` varchar(16);--> statement-breakpoint
ALTER TABLE `notification_events` MODIFY COLUMN `kind` enum('hour','day','appointment','plan','reply','test','queue','recall','waitlist') NOT NULL;
