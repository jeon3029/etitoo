import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

// 날짜는 ISO 8601 문자열(UTC)로 저장한다. 문자열 비교로 시각 비교가 가능하다.

export const readings = sqliteTable(
  "readings",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull(),
    customerName: text("customer_name").notNull(),
    orderNo: text("order_no"),
    adminMemo: text("admin_memo"),
    keyType: text("key_type", { enum: ["birthdate", "name", "custom"] }).notNull(),
    keyHash: text("key_hash").notNull(),
    /** 관리자 표시용 키 (AES-GCM 암호문, app/lib/key-cipher.ts). 검증에는 쓰지 않는다 */
    keyEncrypted: text("key_encrypted"),
    /** 공용 QR에서 키로 풀이를 찾기 위한 값: HMAC(정규화한 키). 삭제되지 않은 풀이끼리 겹치지 않게 앱에서 막는다 */
    keyLookup: text("key_lookup"),
    keyHint: text("key_hint").notNull(),
    title: text("title").notNull(),
    contentMd: text("content_md").notNull().default(""),
    status: text("status", { enum: ["draft", "published", "hidden"] })
      .notNull()
      .default("draft"),
    expiresAt: text("expires_at"),
    sessionVersion: integer("session_version").notNull().default(1),
    failedCount: integer("failed_count").notNull().default(0),
    lockedUntil: text("locked_until"),
    viewCount: integer("view_count").notNull().default(0),
    lastViewedAt: text("last_viewed_at"),
    publishedAt: text("published_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    deletedAt: text("deleted_at"),
  },
  (t) => [
    uniqueIndex("readings_slug_unique").on(t.slug),
    index("readings_customer_name_idx").on(t.customerName),
    index("readings_order_no_idx").on(t.orderNo),
    index("readings_updated_at_idx").on(t.updatedAt),
    index("readings_key_lookup_idx").on(t.keyLookup),
  ],
);

export const adminUsers = sqliteTable("admin_users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  failedCount: integer("failed_count").notNull().default(0),
  lockedUntil: text("locked_until"),
  lastLoginAt: text("last_login_at"),
  createdAt: text("created_at").notNull(),
});

export const accessLogs = sqliteTable(
  "access_logs",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    readingId: text("reading_id").notNull(),
    event: text("event", { enum: ["unlock_ok", "unlock_fail", "locked", "view"] }).notNull(),
    ipHash: text("ip_hash"),
    userAgent: text("user_agent"),
    createdAt: text("created_at").notNull(),
  },
  (t) => [index("access_logs_reading_created_idx").on(t.readingId, t.createdAt)],
);

/** 공용 QR 키 입력 시도 제한 (IP 해시별 연속 실패 수). id = IP 해시 */
export const entryThrottle = sqliteTable("entry_throttle", {
  id: text("id").primaryKey(),
  failedCount: integer("failed_count").notNull().default(0),
  lockedUntil: text("locked_until"),
  updatedAt: text("updated_at").notNull(),
});

export const appSettings = sqliteTable("app_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull().default(""),
  updatedAt: text("updated_at")
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
});

export type Reading = typeof readings.$inferSelect;
export type ReadingStatus = Reading["status"];
export type KeyType = Reading["keyType"];
export type AccessEvent = (typeof accessLogs.$inferSelect)["event"];
