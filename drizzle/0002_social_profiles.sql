CREATE TABLE IF NOT EXISTS `social_profiles` (
 `userId` varchar(36) NOT NULL,
 `name` varchar(80) NOT NULL,
 `role` enum('patient','doctor') NOT NULL,
 `language` enum('ru','en','kk') NOT NULL DEFAULT 'ru',
 `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 PRIMARY KEY (`userId`),
 CONSTRAINT `social_profiles_user_fk` FOREIGN KEY (`userId`) REFERENCES `social_users` (`id`) ON DELETE CASCADE
);
