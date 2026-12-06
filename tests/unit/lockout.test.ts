import { describe, expect, it } from "vitest";
import {
  LOCK_MINUTES,
  MAX_ATTEMPTS,
  isLocked,
  minutesUntilUnlock,
  nextFailureState,
  remainingAttempts,
} from "~/lib/lockout";

const now = new Date("2026-12-01T00:00:00.000Z");

describe("잠금 규칙", () => {
  it("5회, 15분", () => {
    expect(MAX_ATTEMPTS).toBe(5);
    expect(LOCK_MINUTES).toBe(15);
  });

  it("4회째까지는 횟수만 올린다", () => {
    let count = 0;
    for (let i = 1; i < 5; i++) {
      const s = nextFailureState(count, now);
      expect(s).toEqual({ failedCount: i, lockedUntil: null, justLocked: false });
      count = s.failedCount;
    }
    expect(remainingAttempts(count)).toBe(1);
  });

  it("5회째 실패하면 15분 잠그고 횟수를 0으로", () => {
    const s = nextFailureState(4, now);
    expect(s.justLocked).toBe(true);
    expect(s.failedCount).toBe(0);
    expect(s.lockedUntil).toBe("2026-12-01T00:15:00.000Z");
  });

  it("잠금 시각 전에는 잠김, 지나면 풀림", () => {
    const until = "2026-12-01T00:15:00.000Z";
    expect(isLocked(until, now)).toBe(true);
    expect(isLocked(until, new Date("2026-12-01T00:14:59.999Z"))).toBe(true);
    expect(isLocked(until, new Date("2026-12-01T00:15:00.000Z"))).toBe(false);
    expect(isLocked(null, now)).toBe(false);
  });

  it("남은 분은 올림", () => {
    expect(minutesUntilUnlock("2026-12-01T00:15:00.000Z", now)).toBe(15);
    expect(minutesUntilUnlock("2026-12-01T00:00:30.000Z", now)).toBe(1);
  });
});
