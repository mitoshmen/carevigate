ALTER TABLE `appointment_requests` ADD `source` enum('site','qr','rebook','waitlist') DEFAULT 'site' NOT NULL;
