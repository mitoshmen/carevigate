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
import type { HospitalMap } from '../shared/hospital-routing';

export const hospitalVisitNotes=mysqlTable('hospital_visit_notes',{
 appointmentId:varchar('appointmentId',{length:36}).primaryKey().references(()=>appointmentRequests.id,{onDelete:'cascade'}),
 userId:varchar('userId',{length:36}).notNull().references(()=>socialUsers.id,{onDelete:'cascade'}),
 checklist:json('checklist').$type<string[]>(),rating:int('rating'),feedback:varchar('feedback',{length:500}),feedbackAt:timestamp('feedbackAt'),updatedAt:timestamp('updatedAt').defaultNow().onUpdateNow().notNull(),
},t=>({userIndex:index('hospital_visit_notes_user_idx').on(t.userId)}));

export const hospitalProfiles=mysqlTable('hospital_profiles',{
 clinicId:varchar('clinicId',{length:36}).primaryKey().references(()=>bookingClinics.id,{onDelete:'cascade'}),
 kind:mysqlEnum('kind',['hospital','clinic','oncology']).default('hospital').notNull(),
 queueEnabled:boolean('queueEnabled').default(false).notNull(),remoteQueueEnabled:boolean('remoteQueueEnabled').default(false).notNull(),checkInBefore:int('checkInBefore').default(60).notNull(),checkInAfter:int('checkInAfter').default(120).notNull(),published:boolean('published').default(false).notNull(),
 map:json('map').$type<HospitalMap>(),verifiedAt:timestamp('verifiedAt'),updatedAt:timestamp('updatedAt').defaultNow().onUpdateNow().notNull(),
});
export const hospitalQueue=mysqlTable('hospital_queue',{
 id:varchar('id',{length:36}).primaryKey(),appointmentId:varchar('appointmentId',{length:36}).notNull().unique().references(()=>appointmentRequests.id,{onDelete:'cascade'}),
 userId:varchar('userId',{length:36}).notNull().references(()=>socialUsers.id,{onDelete:'cascade'}),clinicId:varchar('clinicId',{length:36}).notNull().references(()=>bookingClinics.id,{onDelete:'cascade'}),
 arrivedAt:timestamp('arrivedAt'),ticket:varchar('ticket',{length:16}).notNull().unique(),visitDate:varchar('visitDate',{length:10}).notNull(),visitTime:varchar('visitTime',{length:5}).notNull(),
 status:mysqlEnum('status',['waiting','called','completed','skipped','cancelled']).default('waiting').notNull(),priority:int('priority').default(0).notNull(),destination:varchar('destination',{length:40}),lastActor:varchar('lastActor',{length:36}),
 createdAt:timestamp('createdAt').defaultNow().notNull(),updatedAt:timestamp('updatedAt').defaultNow().onUpdateNow().notNull(),
},t=>({dayIndex:index('hospital_queue_day_idx').on(t.clinicId,t.visitDate),userIndex:index('hospital_queue_user_idx').on(t.userId)}));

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
    provider: mysqlEnum("provider", ["google", "telegram", "email"]).notNull(),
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
 roleLocked:boolean("roleLocked").default(true).notNull(),
 language: mysqlEnum("language", ["ru","en","kk"]).default("ru").notNull(),
 phone: varchar("phone", {length:25}),
 city: varchar("city", {length:80}),
 updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

/** One pending sign-in code per address; an empty hash means it has been used. */
export const emailLoginCodes = mysqlTable("email_login_codes", {
  email: varchar("email", { length: 254 }).primaryKey(),
  codeHash: varchar("codeHash", { length: 64 }).notNull(),
  expiresAt: timestamp("expiresAt").defaultNow().notNull(),
  tries: int("tries").default(0).notNull(),
  sends: int("sends").default(0).notNull(),
  sentAt: timestamp("sentAt").defaultNow().notNull(),
  pending: text("pending"),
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
 id:varchar('id',{length:36}).primaryKey(),userId:varchar('userId',{length:36}).notNull().references(()=>socialUsers.id,{onDelete:'cascade'}),clinicId:varchar('clinicId',{length:36}).notNull().references(()=>bookingClinics.id),familyId:varchar('familyId',{length:36}).references(()=>careFamily.id,{onDelete:'set null'}),clinicName:varchar('clinicName',{length:120}).notNull(),name:varchar('name',{length:80}).notNull(),phone:varchar('phone',{length:25}).notNull(),requestedDate:varchar('requestedDate',{length:10}).notNull(),requestedTime:varchar('requestedTime',{length:5}).notNull(),confirmedDate:varchar('confirmedDate',{length:10}),confirmedTime:varchar('confirmedTime',{length:5}),status:mysqlEnum('status',['requested','confirmed','cancelled','completed']).default('requested').notNull(),providerKey:varchar('providerKey',{length:36}),serviceKey:varchar('serviceKey',{length:36}),durationMinutes:int('durationMinutes'),source:mysqlEnum('source',['site','qr','rebook','waitlist']).default('site').notNull(),slotKey:varchar('slotKey',{length:64}).unique(),consentAt:timestamp('consentAt').notNull(),recallConsentAt:timestamp('recallConsentAt'),createdAt:timestamp('createdAt').defaultNow().notNull(),updatedAt:timestamp('updatedAt').defaultNow().onUpdateNow().notNull(),
},t=>({userIndex:index('appointment_user_idx').on(t.userId),scheduleDateIndex:index('clinic_schedule_date_idx').on(t.clinicId,t.status,t.confirmedDate),crmPageIndex:index('crm_appointments_page_idx').on(t.clinicId,t.createdAt,t.id)}));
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
 id:varchar('id',{length:36}).primaryKey(),userId:varchar('userId',{length:36}).notNull().references(()=>socialUsers.id,{onDelete:'cascade'}),clinicId:varchar('clinicId',{length:36}).notNull().references(()=>bookingClinics.id),familyId:varchar('familyId',{length:36}).references(()=>careFamily.id,{onDelete:'set null'}),name:varchar('name',{length:80}).notNull(),phone:varchar('phone',{length:25}).notNull(),dateFrom:varchar('dateFrom',{length:10}).notNull(),dateTo:varchar('dateTo',{length:10}).notNull(),timeFrom:varchar('timeFrom',{length:5}).notNull(),timeTo:varchar('timeTo',{length:5}).notNull(),status:mysqlEnum('status',['waiting','offered','requested','cancelled','declined']).default('waiting').notNull(),offerDate:varchar('offerDate',{length:10}),offerTime:varchar('offerTime',{length:5}),expiresAt:timestamp('expiresAt'),consentAt:timestamp('consentAt').notNull(),createdAt:timestamp('createdAt').defaultNow().notNull(),autoOffer:boolean('autoOffer').default(false).notNull(),skipSlot:varchar('skipSlot',{length:16}),
},t=>({userIndex:index('care_wait_user_idx').on(t.userId)}));

export const clinicalStaff=mysqlTable('clinical_staff',{
 id:varchar('id',{length:36}).primaryKey(),userId:varchar('userId',{length:36}).notNull().references(()=>socialUsers.id,{onDelete:'cascade'}),clinicId:varchar('clinicId',{length:36}).notNull().references(()=>bookingClinics.id,{onDelete:'cascade'}),qualification:varchar('qualification',{length:500}).notNull(),verifiedName:varchar('verifiedName',{length:80}),status:mysqlEnum('status',['pending','verified','revoked']).default('pending').notNull(),verifiedAt:timestamp('verifiedAt'),createdAt:timestamp('createdAt').defaultNow().notNull(),
},t=>({memberUnique:uniqueIndex('clinical_staff_uq').on(t.userId,t.clinicId)}));
export const clinicalGrants=mysqlTable('clinical_grants',{
 appointmentId:varchar('appointmentId',{length:36}).primaryKey().references(()=>appointmentRequests.id,{onDelete:'cascade'}),userId:varchar('userId',{length:36}).notNull().references(()=>socialUsers.id,{onDelete:'cascade'}),clinicId:varchar('clinicId',{length:36}).notNull().references(()=>bookingClinics.id),consentAt:timestamp('consentAt').notNull(),revokedAt:timestamp('revokedAt'),
});
export const clinicalPlans=mysqlTable('clinical_plans',{
 id:varchar('id',{length:36}).primaryKey(),appointmentId:varchar('appointmentId',{length:36}).notNull().references(()=>appointmentRequests.id,{onDelete:'cascade'}),userId:varchar('userId',{length:36}).notNull().references(()=>socialUsers.id,{onDelete:'cascade'}),clinicId:varchar('clinicId',{length:36}).notNull().references(()=>bookingClinics.id),authorId:varchar('authorId',{length:36}).references(()=>socialUsers.id,{onDelete:'set null'}),authorName:varchar('authorName',{length:80}).notNull(),title:varchar('title',{length:160}).notNull(),body:text('body').notNull(),status:mysqlEnum('status',['published','retracted']).default('published').notNull(),createdAt:timestamp('createdAt').defaultNow().notNull(),
});
export const clinicalMessages=mysqlTable('clinical_messages',{
 id:varchar('id',{length:36}).primaryKey(),planId:varchar('planId',{length:36}).notNull().references(()=>clinicalPlans.id,{onDelete:'cascade'}),authorId:varchar('authorId',{length:36}).references(()=>socialUsers.id,{onDelete:'set null'}),authorRole:mysqlEnum('authorRole',['patient','doctor']).notNull(),body:text('body').notNull(),createdAt:timestamp('createdAt').defaultNow().notNull(),
});
export const clinicalDocuments=mysqlTable('clinical_documents',{
 id:varchar('id',{length:36}).primaryKey(),appointmentId:varchar('appointmentId',{length:36}).notNull().references(()=>appointmentRequests.id,{onDelete:'cascade'}),userId:varchar('userId',{length:36}).notNull().references(()=>socialUsers.id,{onDelete:'cascade'}),title:varchar('title',{length:160}).notNull(),image:mediumtext('image').notNull(),createdAt:timestamp('createdAt').defaultNow().notNull(),
});
export const appointmentReschedules=mysqlTable('appointment_reschedules',{
 id:varchar('id',{length:36}).primaryKey(),appointmentId:varchar('appointmentId',{length:36}).notNull().references(()=>appointmentRequests.id,{onDelete:'cascade'}),userId:varchar('userId',{length:36}).notNull().references(()=>socialUsers.id,{onDelete:'cascade'}),clinicId:varchar('clinicId',{length:36}).notNull().references(()=>bookingClinics.id),date:varchar('date',{length:10}).notNull(),time:varchar('time',{length:5}).notNull(),previousDate:varchar('previousDate',{length:10}).notNull(),previousTime:varchar('previousTime',{length:5}).notNull(),status:mysqlEnum('status',['pending','approved','declined','cancelled']).default('pending').notNull(),pendingKey:varchar('pendingKey',{length:36}).unique(),createdAt:timestamp('createdAt').defaultNow().notNull(),
});
export const notificationSettings=mysqlTable('notification_settings',{
 userId:varchar('userId',{length:36}).primaryKey().references(()=>socialUsers.id,{onDelete:'cascade'}),emailEnabled:boolean('emailEnabled').default(false).notNull(),telegramEnabled:boolean('telegramEnabled').default(false).notNull(),pushEnabled:boolean('pushEnabled').default(false).notNull(),hourBefore:boolean('hourBefore').default(true).notNull(),dayBefore:boolean('dayBefore').default(false).notNull(),recallMonths:int('recallMonths').default(0).notNull(),optedOut:boolean('optedOut').default(false).notNull(),telegramChatId:varchar('telegramChatId',{length:40}),telegramLinkHash:varchar('telegramLinkHash',{length:64}).unique(),telegramLinkExpiresAt:timestamp('telegramLinkExpiresAt'),consentedAt:timestamp('consentedAt').defaultNow().notNull(),
 contactEmail:varchar('contactEmail',{length:320}),pendingEmail:varchar('pendingEmail',{length:320}),emailCodeHash:varchar('emailCodeHash',{length:64}),emailCodeExpiresAt:timestamp('emailCodeExpiresAt'),emailCodeTries:int('emailCodeTries').default(0).notNull(),emailCodeSends:int('emailCodeSends').default(0).notNull(),emailCodeSentAt:timestamp('emailCodeSentAt'),
});
export const notificationEvents=mysqlTable('notification_events',{
 id:varchar('id',{length:36}).primaryKey(),eventKey:varchar('eventKey',{length:255}).notNull().unique(),userId:varchar('userId',{length:36}).notNull().references(()=>socialUsers.id,{onDelete:'cascade'}),channel:mysqlEnum('channel',['email','telegram','push']).notNull(),kind:mysqlEnum('kind',['hour','day','appointment','plan','reply','test','queue','recall','waitlist','review','medication','document','reschedule']).notNull(),referenceId:varchar('referenceId',{length:36}),snapshot:varchar('snapshot',{length:100}),state:mysqlEnum('state',['pending','sending','sent','failed','skipped','scheduled']).default('pending').notNull(),createdAt:timestamp('createdAt').defaultNow().notNull(),sentAt:timestamp('sentAt'),scheduledFor:timestamp('scheduledFor'),providerId:varchar('providerId',{length:100}),
});

export const pushSubscriptions=mysqlTable('push_subscriptions',{
 id:varchar('id',{length:36}).primaryKey(),userId:varchar('userId',{length:36}).notNull().references(()=>socialUsers.id,{onDelete:'cascade'}),endpointHash:varchar('endpointHash',{length:64}).notNull().unique(),endpoint:text('endpoint').notNull(),p256dh:varchar('p256dh',{length:120}).notNull(),auth:varchar('auth',{length:40}).notNull(),device:varchar('device',{length:60}).notNull(),createdAt:timestamp('createdAt').defaultNow().notNull(),
},t=>({userIndex:index('push_user_idx').on(t.userId)}));

export const roleAudit=mysqlTable('role_audit',{id:varchar('id',{length:36}).primaryKey(),userId:varchar('userId',{length:36}).notNull().references(()=>socialUsers.id,{onDelete:'cascade'}),fromRole:varchar('fromRole',{length:10}).notNull(),toRole:varchar('toRole',{length:10}).notNull(),reason:varchar('reason',{length:300}).notNull(),createdAt:timestamp('createdAt').defaultNow().notNull()});
export const smileItems=mysqlTable('smile_items',{
 id:varchar('id',{length:36}).primaryKey(),userId:varchar('userId',{length:36}).notNull().references(()=>socialUsers.id,{onDelete:'cascade'}),appointmentId:varchar('appointmentId',{length:36}).references(()=>appointmentRequests.id,{onDelete:'cascade'}),kind:mysqlEnum('kind',['note','step','routine']).notNull(),source:mysqlEnum('source',['patient','doctor']).notNull(),tooth:int('tooth'),label:varchar('label',{length:160}).notNull(),body:text('body').notNull(),priceKzt:int('priceKzt'),dueDate:varchar('dueDate',{length:10}),state:mysqlEnum('state',['planned','in_progress','done']).default('planned').notNull(),authorId:varchar('authorId',{length:36}).references(()=>socialUsers.id,{onDelete:'set null'}),authorName:varchar('authorName',{length:80}),version:int('version').default(0).notNull(),createdAt:timestamp('createdAt').defaultNow().notNull(),updatedAt:timestamp('updatedAt').defaultNow().onUpdateNow().notNull(),
},t=>({userIndex:index('smile_user_idx').on(t.userId)}));
export const smileChecks=mysqlTable('smile_checks',{id:varchar('id',{length:36}).primaryKey(),itemId:varchar('itemId',{length:36}).notNull().references(()=>smileItems.id,{onDelete:'cascade'}),userId:varchar('userId',{length:36}).notNull().references(()=>socialUsers.id,{onDelete:'cascade'}),date:varchar('date',{length:10}).notNull(),checked:boolean('checked').notNull()},t=>({dayUnique:uniqueIndex('smile_check_day_uq').on(t.itemId,t.date)}));

export const lifePlans=mysqlTable('life_plans',{id:varchar('id',{length:36}).primaryKey(),appointmentId:varchar('appointmentId',{length:36}).notNull().unique().references(()=>appointmentRequests.id,{onDelete:'cascade'}),userId:varchar('userId',{length:36}).notNull().references(()=>socialUsers.id,{onDelete:'cascade'}),monthlyBudget:int('monthlyBudget'),weekdays:json('weekdays').notNull(),timeWindow:mysqlEnum('timeWindow',['any','morning','afternoon','evening']).notNull(),worries:varchar('worries',{length:1000}).notNull(),importantDate:varchar('importantDate',{length:10}),eventNote:varchar('eventNote',{length:160}).notNull(),status:mysqlEnum('status',['draft','submitted','reviewed','changes_requested']).notNull().default('draft'),version:int('version').notNull().default(1),allocations:json('allocations').notNull(),reviewNote:text('reviewNote'),reviewerName:varchar('reviewerName',{length:80}),reviewedStepsHash:varchar('reviewedStepsHash',{length:64}),submittedAt:timestamp('submittedAt'),reviewedAt:timestamp('reviewedAt'),updatedAt:timestamp('updatedAt').defaultNow().onUpdateNow().notNull()});

// Organization-specific operational access; does not grant clinical access.
export const clinicManagers=mysqlTable('clinic_managers',{
 id:varchar('id',{length:36}).primaryKey(),userId:varchar('userId',{length:36}).notNull().references(()=>socialUsers.id,{onDelete:'cascade'}),clinicId:varchar('clinicId',{length:36}).notNull().references(()=>bookingClinics.id,{onDelete:'cascade'}),active:boolean('active').default(true).notNull(),createdAt:timestamp('createdAt').defaultNow().notNull(),updatedAt:timestamp('updatedAt').defaultNow().onUpdateNow().notNull(),
},t=>({memberUnique:uniqueIndex('clinic_managers_uq').on(t.userId,t.clinicId)}));
export const clinicDeskAudit=mysqlTable('clinic_desk_audit',{
 id:varchar('id',{length:36}).primaryKey(),clinicId:varchar('clinicId',{length:36}).notNull().references(()=>bookingClinics.id,{onDelete:'cascade'}),actor:varchar('actor',{length:36}).notNull(),action:varchar('action',{length:80}).notNull(),referenceId:varchar('referenceId',{length:36}).notNull(),reason:varchar('reason',{length:300}),createdAt:timestamp('createdAt').defaultNow().notNull(),
},t=>({clinicIndex:index('clinic_desk_audit_clinic_idx').on(t.clinicId)}));

export const clinicSchedules=mysqlTable('clinic_schedules',{
 clinicId:varchar('clinicId',{length:36}).primaryKey().references(()=>bookingClinics.id,{onDelete:'cascade'}),configuration:json('configuration').$type<Record<string,unknown>>().notNull(),updatedAt:timestamp('updatedAt').defaultNow().onUpdateNow().notNull(),
});
export const appointmentDelays=mysqlTable('appointment_delays',{
 appointmentId:varchar('appointmentId',{length:36}).primaryKey().references(()=>appointmentRequests.id,{onDelete:'cascade'}),userId:varchar('userId',{length:36}).notNull().references(()=>socialUsers.id,{onDelete:'cascade'}),slot:varchar('slot',{length:16}).notNull(),minutes:int('minutes').notNull(),reportedAt:timestamp('reportedAt').defaultNow().onUpdateNow().notNull(),
});
export const appointmentAttendance=mysqlTable('appointment_attendance',{
 appointmentId:varchar('appointmentId',{length:36}).primaryKey().references(()=>appointmentRequests.id,{onDelete:'cascade'}),userId:varchar('userId',{length:36}).notNull().references(()=>socialUsers.id,{onDelete:'cascade'}),slotStamp:varchar('slotStamp',{length:64}).notNull(),acceptedAt:timestamp('acceptedAt').defaultNow().notNull(),
});

// Organizational CRM only. Patient contacts remain in appointment_requests.
export const clinicCrmCases=mysqlTable('clinic_crm_cases',{
 appointmentId:varchar('appointmentId',{length:36}).primaryKey().references(()=>appointmentRequests.id,{onDelete:'cascade'}),clinicId:varchar('clinicId',{length:36}).notNull().references(()=>bookingClinics.id,{onDelete:'cascade'}),stage:mysqlEnum('stage',['new','contacted','waiting']).default('new').notNull(),assigneeId:varchar('assigneeId',{length:36}).references(()=>socialUsers.id,{onDelete:'set null'}),note:varchar('note',{length:1000}).default('').notNull(),noShowSlot:varchar('noShowSlot',{length:16}),invitedAt:timestamp('invitedAt'),version:int('version').default(0).notNull(),updatedAt:timestamp('updatedAt').defaultNow().onUpdateNow().notNull(),
},t=>({clinicIndex:index('crm_cases_clinic_idx').on(t.clinicId)}));
export const clinicCrmTasks=mysqlTable('clinic_crm_tasks',{
 id:varchar('id',{length:36}).primaryKey(),appointmentId:varchar('appointmentId',{length:36}).notNull().references(()=>appointmentRequests.id,{onDelete:'cascade'}),clinicId:varchar('clinicId',{length:36}).notNull().references(()=>bookingClinics.id,{onDelete:'cascade'}),title:varchar('title',{length:160}).notNull(),dueAt:timestamp('dueAt').notNull(),assigneeId:varchar('assigneeId',{length:36}).references(()=>socialUsers.id,{onDelete:'set null'}),state:mysqlEnum('state',['open','done']).default('open').notNull(),version:int('version').default(0).notNull(),createdAt:timestamp('createdAt').defaultNow().notNull(),updatedAt:timestamp('updatedAt').defaultNow().onUpdateNow().notNull(),
},t=>({dueIndex:index('crm_tasks_due_idx').on(t.clinicId,t.state,t.dueAt),appointmentIndex:index('crm_tasks_visit_idx').on(t.appointmentId)}));
export const clinicReviews=mysqlTable('clinic_reviews',{
 appointmentId:varchar('appointmentId',{length:36}).primaryKey().references(()=>appointmentRequests.id,{onDelete:'cascade'}),userId:varchar('userId',{length:36}).notNull().references(()=>socialUsers.id,{onDelete:'cascade'}),clinicId:varchar('clinicId',{length:36}).notNull().references(()=>bookingClinics.id,{onDelete:'cascade'}),rating:int('rating').notNull(),comment:varchar('comment',{length:500}),createdAt:timestamp('createdAt').defaultNow().notNull(),updatedAt:timestamp('updatedAt').defaultNow().onUpdateNow().notNull(),
},t=>({clinicIndex:index('clinic_reviews_clinic_idx').on(t.clinicId)}));
export const medicationReminders=mysqlTable('medication_reminders',{
 id:varchar('id',{length:36}).primaryKey(),userId:varchar('userId',{length:36}).notNull().references(()=>socialUsers.id,{onDelete:'cascade'}),familyId:varchar('familyId',{length:36}).references(()=>careFamily.id,{onDelete:'set null'}),name:varchar('name',{length:80}).notNull(),dose:varchar('dose',{length:60}),times:varchar('times',{length:60}).notNull(),startDate:varchar('startDate',{length:10}).notNull(),endDate:varchar('endDate',{length:10}),showName:boolean('showName').default(false).notNull(),active:boolean('active').default(true).notNull(),createdAt:timestamp('createdAt').defaultNow().notNull(),
},t=>({userIndex:index('med_user_idx').on(t.userId)}));
export const medicationDoses=mysqlTable('medication_doses',{
 id:varchar('id',{length:36}).primaryKey(),reminderId:varchar('reminderId',{length:36}).notNull().references(()=>medicationReminders.id,{onDelete:'cascade'}),userId:varchar('userId',{length:36}).notNull().references(()=>socialUsers.id,{onDelete:'cascade'}),date:varchar('date',{length:10}).notNull(),time:varchar('time',{length:5}).notNull(),takenAt:timestamp('takenAt').defaultNow().notNull(),
},t=>({doseUnique:uniqueIndex('med_dose_uq').on(t.reminderId,t.date,t.time)}));
export const familyDocuments=mysqlTable('family_documents',{
 id:varchar('id',{length:36}).primaryKey(),userId:varchar('userId',{length:36}).notNull().references(()=>socialUsers.id,{onDelete:'cascade'}),familyId:varchar('familyId',{length:36}).references(()=>careFamily.id,{onDelete:'cascade'}),kind:mysqlEnum('kind',['certificate','test','vaccination','prescription','other']).notNull(),title:varchar('title',{length:160}).notNull(),docDate:varchar('docDate',{length:10}),nextDate:varchar('nextDate',{length:10}),note:varchar('note',{length:500}),image:mediumtext('image'),createdAt:timestamp('createdAt').defaultNow().notNull(),
},t=>({userIndex:index('family_doc_user_idx').on(t.userId)}));

export const diaryEntries=mysqlTable('diary_entries',{
 id:varchar('id',{length:36}).primaryKey(),userId:varchar('userId',{length:36}).notNull().references(()=>socialUsers.id,{onDelete:'cascade'}),familyId:varchar('familyId',{length:36}).references(()=>careFamily.id,{onDelete:'cascade'}),kind:mysqlEnum('kind',['therapy','oncology','pediatrics','pregnancy','endocrinology','neurology','pulmonology','rehab','wellbeing']).notNull(),date:varchar('date',{length:10}).notNull(),values:json('values').$type<Record<string,number>>().notNull(),note:varchar('note',{length:500}).notNull(),createdAt:timestamp('createdAt').defaultNow().notNull(),
},t=>({userIndex:index('diary_entries_user_idx').on(t.userId,t.date)}));
export const diaryShares=mysqlTable('diary_shares',{
 appointmentId:varchar('appointmentId',{length:36}).primaryKey().references(()=>appointmentRequests.id,{onDelete:'cascade'}),userId:varchar('userId',{length:36}).notNull().references(()=>socialUsers.id,{onDelete:'cascade'}),clinicId:varchar('clinicId',{length:36}).notNull(),familyId:varchar('familyId',{length:36}).references(()=>careFamily.id,{onDelete:'cascade'}),kinds:json('kinds').$type<string[]>(),consentAt:timestamp('consentAt').defaultNow().notNull(),revokedAt:timestamp('revokedAt'),
},t=>({clinicIndex:index('diary_shares_clinic_idx').on(t.clinicId)}));
