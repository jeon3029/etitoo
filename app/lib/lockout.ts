// 시도 제한: 연속 5회 실패하면 15분 잠근다. 성공하면 횟수를 초기화한다.
// 실제 DB 갱신은 같은 규칙을 단일 UPDATE 문으로 수행한다 (app/server/lockout.server.ts).

export const MAX_ATTEMPTS = 5;
export const LOCK_MINUTES = 15;

export function isLocked(lockedUntil: string | null, now: Date): boolean {
  return lockedUntil !== null && lockedUntil > now.toISOString();
}

export function lockUntilFrom(now: Date): string {
  return new Date(now.getTime() + LOCK_MINUTES * 60_000).toISOString();
}

/** 실패 1회를 반영한 다음 상태 */
export function nextFailureState(
  failedCount: number,
  now: Date,
): { failedCount: number; lockedUntil: string | null; justLocked: boolean } {
  const next = failedCount + 1;
  if (next >= MAX_ATTEMPTS) {
    return { failedCount: 0, lockedUntil: lockUntilFrom(now), justLocked: true };
  }
  return { failedCount: next, lockedUntil: null, justLocked: false };
}

export function remainingAttempts(failedCount: number): number {
  return Math.max(0, MAX_ATTEMPTS - failedCount);
}

/** 잠금이 풀리기까지 남은 분 (올림, 최소 1) */
export function minutesUntilUnlock(lockedUntil: string, now: Date): number {
  const ms = new Date(lockedUntil).getTime() - now.getTime();
  return Math.max(1, Math.ceil(ms / 60_000));
}
