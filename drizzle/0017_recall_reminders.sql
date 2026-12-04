ALTER TABLE `notification_settings` ADD `recallMonths` int NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE `notification_events` MODIFY COLUMN `kind` enum('hour','day','appointment','plan','reply','test','queue','recall') NOT NULL;
