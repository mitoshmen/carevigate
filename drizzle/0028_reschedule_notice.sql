ALTER TABLE `notification_events` MODIFY COLUMN `kind` enum('hour','day','appointment','plan','reply','test','queue','recall','waitlist','review','medication','document','reschedule') NOT NULL;
