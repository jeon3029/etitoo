import { and, count, desc, eq, inArray, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { dummyHash, hashSecret, verifySecret } from "~/lib/crypto";
import { MAX_KEY_INPUT_LENGTH, lookupCandidates, normalizeKey, type KeyType } from "~/lib/key";
import { decryptKey, encryptKey, keyLookup } from "~/lib/key-cipher";
import { isLocked, minutesUntilUnlock, remainingAttempts, LOCK_MINUTES } from "~/lib/lockout";
import { generateUniqueSlug, isSlugFormat } from "~/lib/slug";
import { issueReaderToken } from "~/lib/token";
import { logAccess } from "./access-log.server";
import type { Db } from "./db.server";
import type { RequestMeta } from "./http.server";
import { recordFailure, recordSuccess } from "./lockout.server";
import { entryThrottle, readings, type Reading, type ReadingStatus } from "./schema";

export const PAGE_SIZE = 30;

/**
 * 고객 접속 키 해시의 PBKDF2 반복 횟수.
 * 10만 회면 키 확인 한 번에 CPU 34~78ms(2026-12-01 실측)라 Workers 무료 플랜 한도(10ms)를 넘는다.
 * 생년월일·이름 키는 가능한 값이 적어 DB가 새면 반복 횟수와 관계없이 풀리므로, 실제 방어는
 * 추측할 수 없는 slug와 5회 잠금이 맡는다. 그래서 고객 키는 1만 회로 낮춘다. 관리자 비밀번호는 10만 회 유지.
 * 저장된 해시에 반복 횟수가 들어 있어, 이전 해시도 그대로 검증된다.
 */
export const READER_KEY_ITERATIONS = 10_000;
const READER_DUMMY_HASH = dummyHash(READER_KEY_ITERATIONS);

export function defaultTitle(customerName: string): string {
  return `${customerName}님의 사주풀이`;
}

/** 고객이 볼 수 있는 상태인지: 발행됨 + 삭제 안 됨 + 만료 안 됨 */
export function isAccessible(reading: Reading, now: Date): boolean {
  return (
    reading.status === "published" &&
    reading.deletedAt === null &&
    (reading.expiresAt === null || reading.expiresAt > now.toISOString())
  );
}

export async function findReadingBySlug(db: Db, slug: string): Promise<Reading | null> {
  if (!isSlugFormat(slug)) return null;
  const row = await db.query.readings.findFirst({ where: eq(readings.slug, slug) });
  return row ?? null;
}

export async function findReadingById(db: Db, id: string): Promise<Reading | null> {
  const row = await db.query.readings.findFirst({
    where: and(eq(readings.id, id), isNull(readings.deletedAt)),
  });
  return row ?? null;
}

/** 고객 화면에 내보내는 필드 (허용 목록). key_hash, admin_memo 등은 절대 포함하지 않는다. */
export type PublicReading = { title: string; customerName: string; contentMd: string };

export function toPublicReading(reading: Reading): PublicReading {
  return { title: reading.title, customerName: reading.customerName, contentMd: reading.contentMd };
}

export async function recordView(db: Db, reading: Reading, meta: RequestMeta, now: Date) {
  await db
    .update(readings)
    .set({ viewCount: sql`${readings.viewCount} + 1`, lastViewedAt: now.toISOString() })
    .where(eq(readings.id, reading.id));
  await logAccess(db, reading.id, "view", meta, now);
}

export type UnlockResult =
  | { kind: "unavailable" }
  | { kind: "locked"; minutes: number }
  | { kind: "wrong"; remaining: number }
  | { kind: "ok"; token: string };

/**
 * 접속 키 검증 (지시서 6.1 (c)).
 * 존재하지 않는 slug에도 더미 해시 비교를 해서 응답 시간으로 존재 여부가 드러나지 않게 한다.
 */
export async function attemptUnlock(
  deps: { db: Db; secret: string },
  slug: string,
  rawKey: string,
  meta: RequestMeta,
  now: Date,
): Promise<UnlockResult> {
  const { db, secret } = deps;
  const reading = await findReadingBySlug(db, slug);
  if (!reading || !isAccessible(reading, now)) {
    await verifySecret("dummy", READER_DUMMY_HASH);
    return { kind: "unavailable" };
  }
  if (isLocked(reading.lockedUntil, now)) {
    return { kind: "locked", minutes: minutesUntilUnlock(reading.lockedUntil!, now) };
  }

  const normalized =
    rawKey.length <= MAX_KEY_INPUT_LENGTH ? normalizeKey(reading.keyType, rawKey) : null;
  const matched =
    normalized !== null
      ? await verifySecret(normalized, reading.keyHash)
      : (await verifySecret("dummy", READER_DUMMY_HASH), false);

  if (matched) {
    if (!(await recordSuccess(db, "readings", reading.id, now))) {
      return { kind: "locked", minutes: LOCK_MINUTES };
    }
    await logAccess(db, reading.id, "unlock_ok", meta, now);
    return { kind: "ok", token: await issueReaderToken(reading, secret, now) };
  }

  const failure = await recordFailure(db, "readings", reading.id, now);
  if (failure.kind === "locked_already") {
    return { kind: "locked", minutes: LOCK_MINUTES };
  }
  await logAccess(db, reading.id, "unlock_fail", meta, now);
  if (failure.kind === "locked_now") {
    await logAccess(db, reading.id, "locked", meta, now);
    return { kind: "locked", minutes: LOCK_MINUTES };
  }
  return { kind: "wrong", remaining: remainingAttempts(failure.failedCount) };
}

// ---------- 관리자 ----------

export type ReadingListFilter = { q: string; status: ReadingStatus | "all"; page: number };

export async function listReadings(db: Db, filter: ReadingListFilter) {
  const conditions: SQL[] = [isNull(readings.deletedAt)];
  const q = filter.q.trim();
  if (q) {
    const pattern = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    conditions.push(
      or(
        sql`${readings.customerName} LIKE ${pattern} ESCAPE '\\'`,
        sql`${readings.orderNo} LIKE ${pattern} ESCAPE '\\'`,
      )!,
    );
  }
  if (filter.status !== "all") conditions.push(eq(readings.status, filter.status));
  const where = and(...conditions);
  const page = Math.max(1, filter.page);
  const [rows, [{ total }]] = await Promise.all([
    db
      .select({
        id: readings.id,
        slug: readings.slug,
        customerName: readings.customerName,
        orderNo: readings.orderNo,
        status: readings.status,
        keyType: readings.keyType,
        viewCount: readings.viewCount,
        lastViewedAt: readings.lastViewedAt,
        lockedUntil: readings.lockedUntil,
        updatedAt: readings.updatedAt,
      })
      .from(readings)
      .where(where)
      .orderBy(desc(readings.updatedAt), desc(readings.id))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
    db.select({ total: count() }).from(readings).where(where),
  ]);
  return { rows, total, page, pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

async function slugExists(db: Db, slug: string): Promise<boolean> {
  const row = await db
    .select({ id: readings.id })
    .from(readings)
    .where(eq(readings.slug, slug))
    .get();
  return Boolean(row);
}

export type ReadingFields = {
  customerName: string;
  orderNo: string | null;
  adminMemo: string | null;
  title: string;
  contentMd: string;
  keyHint: string;
  status: ReadingStatus;
  expiresAt: string | null;
};

export class KeyValidationError extends Error {}

export const DUPLICATE_KEY_MESSAGE =
  "다른 고객의 풀이가 같은 키를 쓰고 있습니다. 공용 QR에서 구분할 수 없으니 다른 키를 정해주세요 (예: 이름이나 직접 입력).";

/** 키 검증용 해시와 공용 QR 조회용 값을 만든다. 다른 풀이(삭제 제외)와 키가 겹치면 거부한다. */
async function prepareKey(
  db: Db,
  keyType: KeyType,
  rawKey: string,
  keySecret: string,
  exceptId: string | null,
): Promise<{ keyHash: string; keyLookup: string }> {
  const normalized = normalizeKey(keyType, rawKey);
  if (normalized === null) {
    throw new KeyValidationError(
      keyType === "birthdate"
        ? "생년월일은 8자리 날짜로 입력해주세요 (예: 19900101)"
        : "접속 키를 입력해주세요",
    );
  }
  const lookup = await keyLookup(normalized, keySecret);
  const conditions = [eq(readings.keyLookup, lookup), isNull(readings.deletedAt)];
  if (exceptId) conditions.push(ne(readings.id, exceptId));
  const taken = await db
    .select({ id: readings.id })
    .from(readings)
    .where(and(...conditions))
    .get();
  if (taken) throw new KeyValidationError(DUPLICATE_KEY_MESSAGE);
  return { keyHash: await hashSecret(normalized, READER_KEY_ITERATIONS), keyLookup: lookup };
}

/** 관리자 화면에서 다시 볼 수 있게 입력한 키를 암호화한다 (검증은 key_hash로만) */
function encryptKeyForAdmin(rawKey: string, keySecret: string, readingId: string) {
  return encryptKey(rawKey.normalize("NFC").trim(), keySecret, readingId);
}

/** 관리자 화면 표시용 키. 키를 다시 설정하기 전(암호문 없음)이거나 풀 수 없으면 null */
export function readKeyForAdmin(reading: Reading, keySecret: string): Promise<string | null> {
  return decryptKey(reading.keyEncrypted, keySecret, reading.id);
}

export async function createReading(
  db: Db,
  fields: ReadingFields,
  key: { keyType: KeyType; rawKey: string },
  now: Date,
  keySecret: string,
): Promise<Reading> {
  const { keyHash, keyLookup: lookup } = await prepareKey(
    db,
    key.keyType,
    key.rawKey,
    keySecret,
    null,
  );
  const slug = await generateUniqueSlug((s) => slugExists(db, s));
  const nowIso = now.toISOString();
  const id = crypto.randomUUID();
  const [row] = await db
    .insert(readings)
    .values({
      id,
      slug,
      ...fields,
      title: fields.title || defaultTitle(fields.customerName),
      keyType: key.keyType,
      keyHash,
      keyLookup: lookup,
      keyEncrypted: await encryptKeyForAdmin(key.rawKey, keySecret, id),
      publishedAt: fields.status === "published" ? nowIso : null,
      createdAt: nowIso,
      updatedAt: nowIso,
    })
    .returning();
  return row;
}

export async function updateReading(db: Db, id: string, fields: ReadingFields, now: Date) {
  const nowIso = now.toISOString();
  await db
    .update(readings)
    .set({
      ...fields,
      title: fields.title || defaultTitle(fields.customerName),
      // 처음 발행할 때만 published_at을 기록한다
      publishedAt:
        fields.status === "published"
          ? sql`COALESCE(${readings.publishedAt}, ${nowIso})`
          : sql`${readings.publishedAt}`,
      updatedAt: nowIso,
    })
    .where(and(eq(readings.id, id), isNull(readings.deletedAt)));
}

/** 키 변경: 새 키 저장 + session_version +1 (기존 기기 쿠키 무효) */
export async function changeReadingKey(
  db: Db,
  id: string,
  key: { keyType: KeyType; rawKey: string; keyHint: string },
  now: Date,
  keySecret: string,
) {
  const { keyHash, keyLookup: lookup } = await prepareKey(
    db,
    key.keyType,
    key.rawKey,
    keySecret,
    id,
  );
  await db
    .update(readings)
    .set({
      keyType: key.keyType,
      keyHash,
      keyLookup: lookup,
      keyEncrypted: await encryptKeyForAdmin(key.rawKey, keySecret, id),
      keyHint: key.keyHint,
      sessionVersion: sql`${readings.sessionVersion} + 1`,
      failedCount: 0,
      lockedUntil: null,
      updatedAt: now.toISOString(),
    })
    .where(and(eq(readings.id, id), isNull(readings.deletedAt)));
}

/** 링크 재발급: 새 slug + session_version +1 (예전 링크와 쿠키 무효) */
export async function reissueSlug(db: Db, id: string, now: Date): Promise<string> {
  const slug = await generateUniqueSlug((s) => slugExists(db, s));
  await db
    .update(readings)
    .set({
      slug,
      sessionVersion: sql`${readings.sessionVersion} + 1`,
      updatedAt: now.toISOString(),
    })
    .where(and(eq(readings.id, id), isNull(readings.deletedAt)));
  return slug;
}

export async function unlockReading(db: Db, id: string, now: Date) {
  await db
    .update(readings)
    .set({ failedCount: 0, lockedUntil: null, updatedAt: now.toISOString() })
    .where(eq(readings.id, id));
}

export async function softDeleteReading(db: Db, id: string, now: Date) {
  await db
    .update(readings)
    // 삭제한 풀이의 키는 다른 고객이 다시 쓸 수 있게 풀어 준다
    .set({ deletedAt: now.toISOString(), updatedAt: now.toISOString(), keyLookup: null })
    .where(eq(readings.id, id));
}

// ---------- 공용 QR ----------

export type SharedUnlockResult =
  | { kind: "locked"; minutes: number }
  | { kind: "wrong"; remaining: number }
  | { kind: "ok"; slug: string; token: string };

/**
 * 공용 QR(/r)에서 키만으로 풀이를 찾아 연다.
 * - 입력을 모든 키 종류로 정규화해 조회값(HMAC)으로 찾고, 찾은 풀이의 해시로 한 번 더 확인한다.
 * - 풀이를 특정할 수 없으므로 시도 제한은 IP 해시 기준(연속 5회 실패 → 15분)이다.
 * - 찾지 못한 이유(없음·비공개·만료·겹침)는 구분하지 않는다.
 */
export async function attemptSharedUnlock(
  deps: { db: Db; secret: string },
  rawKey: string,
  meta: RequestMeta,
  now: Date,
): Promise<SharedUnlockResult> {
  const { db, secret } = deps;
  const nowIso = now.toISOString();
  const throttleId = meta.ipHash ?? "unknown";
  await db
    .insert(entryThrottle)
    .values({ id: throttleId, updatedAt: nowIso })
    .onConflictDoUpdate({ target: entryThrottle.id, set: { updatedAt: nowIso } });
  const throttle = await db
    .select({ lockedUntil: entryThrottle.lockedUntil })
    .from(entryThrottle)
    .where(eq(entryThrottle.id, throttleId))
    .get();
  if (isLocked(throttle?.lockedUntil ?? null, now)) {
    return { kind: "locked", minutes: minutesUntilUnlock(throttle!.lockedUntil!, now) };
  }

  const candidates = rawKey.length <= MAX_KEY_INPUT_LENGTH ? lookupCandidates(rawKey) : [];
  const lookups = await Promise.all(candidates.map((c) => keyLookup(c, secret)));
  const matches = lookups.length
    ? await db
        .select()
        .from(readings)
        .where(and(inArray(readings.keyLookup, lookups), isNull(readings.deletedAt)))
    : [];
  const open = matches.filter((r) => isAccessible(r, now));
  const reading = open.length === 1 ? open[0] : null;

  let matched = false;
  if (reading) {
    const normalized = normalizeKey(reading.keyType, rawKey);
    matched = normalized !== null && (await verifySecret(normalized, reading.keyHash));
  } else {
    await verifySecret("dummy", READER_DUMMY_HASH);
  }

  if (matched && reading) {
    if (isLocked(reading.lockedUntil, now)) {
      return { kind: "locked", minutes: minutesUntilUnlock(reading.lockedUntil!, now) };
    }
    if (!(await recordSuccess(db, "readings", reading.id, now))) {
      return { kind: "locked", minutes: LOCK_MINUTES };
    }
    await recordSuccess(db, "entry_throttle", throttleId, now);
    await logAccess(db, reading.id, "unlock_ok", meta, now);
    return {
      kind: "ok",
      slug: reading.slug,
      token: await issueReaderToken(reading, secret, now),
    };
  }

  const failure = await recordFailure(db, "entry_throttle", throttleId, now);
  if (failure.kind !== "counted") return { kind: "locked", minutes: LOCK_MINUTES };
  return { kind: "wrong", remaining: remainingAttempts(failure.failedCount) };
}

/** Cron: 하루 넘게 쓰이지 않은 공용 QR 시도 기록 삭제 */
export async function purgeEntryThrottle(db: Db, now: Date): Promise<void> {
  const cutoff = new Date(now.getTime() - 86400_000).toISOString();
  await db
    .delete(entryThrottle)
    .where(
      and(
        sql`${entryThrottle.updatedAt} < ${cutoff}`,
        or(
          isNull(entryThrottle.lockedUntil),
          sql`${entryThrottle.lockedUntil} < ${now.toISOString()}`,
        ),
      ),
    );
}
