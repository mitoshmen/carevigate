import {
  json,
  boolean,
  index,
  int,
  mysqlEnum,
  mysqlTable,
  text,
  mediumtext,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";

/** Existing Manus-authenticated users table from the starter. Kept intact. */
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

/** App-owned account namespace for Google/Telegram login; separate from Manus OAuth users. */
export const socialUsers = mysqlTable("social_users", {
  id: varchar("id", { length: 36 }).primaryKey(),
  displayName: varchar("displayName", { length: 255 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const socialIdentities = mysqlTable(
  "social_identities",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: varchar("userId", { length: 36 })
      .notNull()
      .references(() => socialUsers.id, { onDelete: "cascade" }),
    provider: mysqlEnum("provider", ["google", "telegram"]).notNull(),
    providerSubject: varchar("providerSubject", { length: 255 }).notNull(),
    email: varchar("email", { length: 320 }),
    emailVerified: boolean("emailVerified").default(false).notNull(),
    displayName: varchar("displayName", { length: 255 }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
  },
  table => ({
    providerSubjectUnique: uniqueIndex("social_identity_provider_subject_uq").on(
      table.provider,
      table.providerSubject
    ),
    userProviderUnique: uniqueIndex("social_identity_user_provider_uq").on(
      table.userId,
      table.provider
    ),
    userIndex: index("social_identity_user_idx").on(table.userId),
  })
);

export const socialSessions = mysqlTable(
  "social_sessions",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: varchar("userId", { length: 36 })
      .notNull()
      .references(() => socialUsers.id, { onDelete: "cascade" }),
    tokenHash: varchar("tokenHash", { length: 64 }).notNull().unique(),
    authenticatedAt: timestamp("authenticatedAt").defaultNow().notNull(),
    expiresAt: timestamp("expiresAt").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => ({ userIndex: index("social_session_user_idx").on(table.userId) })
);

export const oauthAttempts = mysqlTable(
  "social_oauth_attempts",
  {
    id: int("id").autoincrement().primaryKey(),
    stateHash: varchar("stateHash", { length: 64 }).notNull().unique(),
    provider: mysqlEnum("provider", ["google", "telegram"]).notNull(),
    intent: mysqlEnum("intent", ["login", "link", "reauth"]).notNull(),
    userId: varchar("userId", { length: 36 }),
    sessionId: varchar("sessionId", { length: 36 }),
    nonce: varchar("nonce", { length: 128 }).notNull(),
    codeVerifier: varchar("codeVerifier", { length: 128 }).notNull(),
    expiresAt: timestamp("expiresAt").notNull(),
    consumedAt: timestamp("consumedAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => ({ expiresIndex: index("social_oauth_attempt_expiry_idx").on(table.expiresAt) })
);

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
export type SocialUser = typeof socialUsers.$inferSelect;
export type SocialIdentity = typeof socialIdentities.$inferSelect;
export type SocialSession = typeof socialSessions.$inferSelect;
export type OAuthAttempt = typeof oauthAttempts.$inferSelect;

/** Self-declared account preferences; role is not a clinical credential or admin grant. */
export const socialProfiles = mysqlTable("social_profiles", {
 userId: varchar("userId", {length:36}).primaryKey().references(()=>socialUsers.id,{onDelete:"cascade"}),
 name: varchar("name", {length:80}).notNull(),
 role: mysqlEnum("role", ["patient","doctor"]).notNull(),
 language: mysqlEnum("language", ["ru","en","kk"]).default("ru").notNull(),
 updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const appSecrets=mysqlTable("app_secrets",{
 key:varchar("key",{length:64}).primaryKey(),
 encryptedValue:text("encryptedValue").notNull(),
 updatedAt:timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

/** Only clinics explicitly connected by the owner are offered for real requests. */
export const bookingClinics=mysqlTable('booking_clinics',{
 id:varchar('id',{length:36}).primaryKey(),name:varchar('name',{length:120}).notNull(),address:varchar('address',{length:240}).notNull(),phone:varchar('phone',{length:25}).notNull(),agreementConfirmed:boolean('agreementConfirmed').notNull(),active:boolean('active').default(false).notNull(),createdAt:timestamp('createdAt').defaultNow().notNull(),
});
export const careFamily=mysqlTable('care_family',{
 id:varchar('id',{length:36}).primaryKey(),userId:varchar('userId',{length:36}).notNull().references(()=>socialUsers.id,{onDelete:'cascade'}),name:varchar('name',{length:80}).notNull(),relationship:mysqlEnum('relationship',['child','relative']).notNull(),birthYear:int('birthYear'),consentAt:timestamp('consentAt').notNull(),createdAt:timestamp('createdAt').defaultNow().notNull(),
},t=>({userIndex:index('care_family_user_idx').on(t.userId)}));
export const appointmentRequests=mysqlTable('appointment_requests',{
 id:varchar('id',{length:36}).primaryKey(),userId:varchar('userId',{length:36}).notNull().references(()=>socialUsers.id,{onDelete:'cascade'}),clinicId:varchar('clinicId',{length:36}).notNull().references(()=>bookingClinics.id),familyId:varchar('familyId',{length:36}).references(()=>careFamily.id,{onDelete:'set null'}),clinicName:varchar('clinicName',{length:120}).notNull(),name:varchar('name',{length:80}).notNull(),phone:varchar('phone',{length:25}).notNull(),requestedDate:varchar('requestedDate',{length:10}).notNull(),requestedTime:varchar('requestedTime',{length:5}).notNull(),confirmedDate:varchar('confirmedDate',{length:10}),confirmedTime:varchar('confirmedTime',{length:5}),status:mysqlEnum('status',['requested','confirmed','cancelled','completed']).default('requested').notNull(),slotKey:varchar('slotKey',{length:64}).unique(),consentAt:timestamp('consentAt').notNull(),createdAt:timestamp('createdAt').defaultNow().notNull(),updatedAt:timestamp('updatedAt').defaultNow().onUpdateNow().notNull(),
},t=>({userIndex:index('appointment_user_idx').on(t.userId)}));
export const subscriptionRequests=mysqlTable('subscription_requests',{
 id:varchar('id',{length:36}).primaryKey(),userId:varchar('userId',{length:36}).notNull().references(()=>socialUsers.id,{onDelete:'cascade'}),plan:mysqlEnum('plan',['doctor','clinic']).notNull(),amount:int('amount').notNull(),status:mysqlEnum('status',['awaiting_provider']).default('awaiting_provider').notNull(),createdAt:timestamp('createdAt').defaultNow().notNull(),
},t=>({userPlanUnique:uniqueIndex('subscription_request_user_plan').on(t.userId,t.plan)}));

export const socialAvatars=mysqlTable("social_avatars",{userId:varchar("userId",{length:36}).primaryKey().references(()=>socialUsers.id,{onDelete:"cascade"}),image:mediumtext("image").notNull(),updatedAt:timestamp("updatedAt").defaultNow().onUpdateNow().notNull()});

export const careClinics=mysqlTable('care_clinics',{
 clinicId:varchar('clinicId',{length:36}).primaryKey().references(()=>bookingClinics.id,{onDelete:'cascade'}),details:json('details').$type<Record<string,unknown>>().notNull(),updatedAt:timestamp('updatedAt').defaultNow().onUpdateNow().notNull(),
});
export const careRecords=mysqlTable('care_records',{
 appointmentId:varchar('appointmentId',{length:36}).primaryKey().references(()=>appointmentRequests.id,{onDelete:'cascade'}),userId:varchar('userId',{length:36}).notNull().references(()=>socialUsers.id,{onDelete:'cascade'}),intake:json('intake').$type<Record<string,unknown>>(),aftercare:json('aftercare').$type<Record<string,unknown>>(),updatedAt:timestamp('updatedAt').defaultNow().onUpdateNow().notNull(),
});
export const careWaitlist=mysqlTable('care_waitlist',{
 id:varchar('id',{length:36}).primaryKey(),userId:varchar('userId',{length:36}).notNull().references(()=>socialUsers.id,{onDelete:'cascade'}),clinicId:varchar('clinicId',{length:36}).notNull().references(()=>bookingClinics.id),familyId:varchar('familyId',{length:36}).references(()=>careFamily.id,{onDelete:'set null'}),name:varchar('name',{length:80}).notNull(),phone:varchar('phone',{length:25}).notNull(),dateFrom:varchar('dateFrom',{length:10}).notNull(),dateTo:varchar('dateTo',{length:10}).notNull(),timeFrom:varchar('timeFrom',{length:5}).notNull(),timeTo:varchar('timeTo',{length:5}).notNull(),status:mysqlEnum('status',['waiting','offered','requested','cancelled','declined']).default('waiting').notNull(),offerDate:varchar('offerDate',{length:10}),offerTime:varchar('offerTime',{length:5}),expiresAt:timestamp('expiresAt'),consentAt:timestamp('consentAt').notNull(),createdAt:timestamp('createdAt').defaultNow().notNull(),
},t=>({userIndex:index('care_wait_user_idx').on(t.userId)}));
