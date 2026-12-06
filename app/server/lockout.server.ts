import { sql } from "drizzle-orm";
import { LOCK_MINUTES, MAX_ATTEMPTS, lockUntilFrom } from "~/lib/lockout";
import type { Db } from "./db.server";

// 잠금 규칙(app/lib/lockout.ts)을 단일 UPDATE 문으로 수행한다.
// 동시에 여러 요청이 와도 횟수가 빠지지 않고, 잠긴 동안에는 갱신되지 않는다.
// SQLite의 UPDATE에서 SET 식은 모두 갱신 전 값을 본다.

type LockTable = "readings" | "admin_users" | "entry_throttle";

export type FailureResult =
  | { kind: "locked_already" }
  | { kind: "counted"; failedCount: number }
  | { kind: "locked_now"; lockedUntil: string };

export async function recordFailure(
  db: Db,
  table: LockTable,
  id: string,
  now: Date,
): Promise<FailureResult> {
  const nowIso = now.toISOString();
  const lockUntil = lockUntilFrom(now);
  const row = await db.get<{ failed_count: number; locked_until: string | null }>(sql`
    UPDATE ${sql.identifier(table)}
    SET failed_count = CASE WHEN failed_count + 1 >= ${MAX_ATTEMPTS} THEN 0 ELSE failed_count + 1 END,
        locked_until = CASE WHEN failed_count + 1 >= ${MAX_ATTEMPTS} THEN ${lockUntil} ELSE locked_until END
    WHERE id = ${id} AND (locked_until IS NULL OR locked_until <= ${nowIso})
    RETURNING failed_count, locked_until
  `);
  if (!row) return { kind: "locked_already" };
  if (row.locked_until === lockUntil) return { kind: "locked_now", lockedUntil: lockUntil };
  return { kind: "counted", failedCount: row.failed_count };
}

/** 성공 시 횟수를 초기화한다. 그사이 잠겼다면 false (잠금 중에는 맞는 키도 거부). */
export async function recordSuccess(
  db: Db,
  table: LockTable,
  id: string,
  now: Date,
): Promise<boolean> {
  const nowIso = now.toISOString();
  const row = await db.get<{ id: string }>(sql`
    UPDATE ${sql.identifier(table)}
    SET failed_count = 0, locked_until = NULL
    WHERE id = ${id} AND (locked_until IS NULL OR locked_until <= ${nowIso})
    RETURNING id
  `);
  return Boolean(row);
}

export { LOCK_MINUTES, MAX_ATTEMPTS };
