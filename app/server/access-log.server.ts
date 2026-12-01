import { and, desc, eq, lt } from "drizzle-orm";
import type { Db } from "./db.server";
import type { RequestMeta } from "./http.server";
import { accessLogs, type AccessEvent } from "./schema";

export const ACCESS_LOG_RETENTION_DAYS = 90;

export async function logAccess(
  db: Db,
  readingId: string,
  event: AccessEvent,
  meta: RequestMeta,
  now: Date,
): Promise<void> {
  await db.insert(accessLogs).values({
    readingId,
    event,
    ipHash: meta.ipHash,
    userAgent: meta.userAgent,
    createdAt: now.toISOString(),
  });
}

export function recentAccessLogs(db: Db, readingId: string, limit = 50) {
  return db
    .select({ id: accessLogs.id, event: accessLogs.event, createdAt: accessLogs.createdAt })
    .from(accessLogs)
    .where(and(eq(accessLogs.readingId, readingId)))
    .orderBy(desc(accessLogs.createdAt), desc(accessLogs.id))
    .limit(limit);
}

/** Cron: 보관 기간이 지난 열람 기록 삭제 */
export async function purgeOldAccessLogs(db: Db, now: Date): Promise<number> {
  const cutoff = new Date(now.getTime() - ACCESS_LOG_RETENTION_DAYS * 86400_000).toISOString();
  const deleted = await db
    .delete(accessLogs)
    .where(lt(accessLogs.createdAt, cutoff))
    .returning({ id: accessLogs.id });
  return deleted.length;
}
