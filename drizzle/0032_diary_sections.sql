ALTER TABLE `diary_entries` MODIFY COLUMN `kind` enum('therapy','oncology','pediatrics','pregnancy','endocrinology','neurology','pulmonology','rehab','wellbeing') NOT NULL;
--> statement-breakpoint
ALTER TABLE `diary_shares` ADD `kinds` json;
