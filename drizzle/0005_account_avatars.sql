CREATE TABLE `social_avatars` (
 `userId` varchar(36) NOT NULL,
 `image` mediumtext NOT NULL,
 `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 PRIMARY KEY (`userId`),
 CONSTRAINT `social_avatar_user_fk` FOREIGN KEY (`userId`) REFERENCES `social_users` (`id`) ON DELETE CASCADE
);
