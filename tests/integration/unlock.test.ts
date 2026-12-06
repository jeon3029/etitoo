import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { hashSecret } from "~/lib/crypto";
import { isReaderTokenValid } from "~/lib/token";
import { recentAccessLogs, purgeOldAccessLogs, logAccess } from "~/server/access-log.server";
import { getDb } from "~/server/db.server";
import {
  READER_KEY_ITERATIONS,
  attemptSharedUnlock,
  attemptUnlock,
  DUPLICATE_KEY_MESSAGE,
  changeReadingKey,
  createReading,
  findReadingById,
  readKeyForAdmin,
  reissueSlug,
  softDeleteReading,
  toPublicReading,
  unlockReading,
  updateReading,
  type ReadingFields,
} from "~/server/readings.server";
import { entryThrottle, readings, type Reading } from "~/server/schema";

const db = getDb(env.DB);
const secret = env.SESSION_SECRET;
const meta = { ipHash: "iphash", userAgent: "vitest" };
const now = new Date("2026-12-01T00:00:00.000Z");
const later = (minutes: number) => new Date(now.getTime() + minutes * 60_000);

function fields(overrides: Partial<ReadingFields> = {}): ReadingFields {
  return {
    customerName: "홍길동",
    orderNo: "ORD-1",
    adminMemo: "비밀 메모",
    title: "",
    contentMd: "# 본문",
    keyHint: "생년월일",
    status: "published",
    expiresAt: null,
    ...overrides,
  };
}

async function make(
  overrides: Partial<ReadingFields> = {},
  key: { keyType: "birthdate" | "name" | "custom"; rawKey: string } = {
    keyType: "birthdate",
    rawKey: "1990-01-01",
  },
): Promise<Reading> {
  return createReading(db, fields(overrides), key, now, secret);
}

const unlock = (slug: string, key: string, at = now) =>
  attemptUnlock({ db, secret }, slug, key, meta, at);

describe("풀이 생성", () => {
  it("slug 10자, 제목 기본값, 키 원문은 저장하지 않음", async () => {
    const r = await make();
    expect(r.slug).toMatch(/^[A-Za-z0-9]{10}$/);
    expect(r.title).toBe("홍길동님의 사주풀이");
    expect(r.keyHash.startsWith(`pbkdf2$${READER_KEY_ITERATIONS}$`)).toBe(true);
    expect(JSON.stringify(r)).not.toContain("19900101");
    expect(r.publishedAt).toBe(now.toISOString());
  });

  it("생년월일이 유효하지 않으면 거부", async () => {
    await expect(make({}, { keyType: "birthdate", rawKey: "1990-02-30" })).rejects.toThrow(/8자리/);
  });

  it("고객용 필드는 허용 목록만", async () => {
    const r = await make();
    expect(Object.keys(toPublicReading(r)).sort()).toEqual(["contentMd", "customerName", "title"]);
  });
});

describe("키 검증", () => {
  it("생년월일 키: 1990-01-01, 1990.01.01, 19900101, 1990 01 01 모두 열린다", async () => {
    const r = await make();
    for (const key of ["1990-01-01", "1990.01.01", "19900101", "1990 01 01"]) {
      const res = await unlock(r.slug, key);
      expect(res.kind).toBe("ok");
    }
  });

  it("예전 10만 회 해시로 저장된 키도 그대로 열린다", async () => {
    const r = await make();
    await db
      .update(readings)
      .set({ keyHash: await hashSecret("19900101", 100_000) })
      .where(eq(readings.id, r.id));
    expect((await unlock(r.slug, "1990-01-01")).kind).toBe("ok");
    expect((await unlock(r.slug, "20000101")).kind).toBe("wrong");
  });

  it("이름 키: 홍 길동 = 홍길동", async () => {
    const r = await make({}, { keyType: "name", rawKey: "홍길동" });
    expect((await unlock(r.slug, "홍 길동")).kind).toBe("ok");
    expect((await unlock(r.slug, "홍길동")).kind).toBe("ok");
  });

  it("발급된 쿠키 토큰은 이 풀이에만 유효", async () => {
    const a = await make();
    const b = await make({}, { keyType: "birthdate", rawKey: "1991-02-02" });
    const res = await unlock(a.slug, "19900101");
    if (res.kind !== "ok") throw new Error("unlock failed");
    expect(await isReaderTokenValid(res.token, a, secret, now)).toBe(true);
    expect(await isReaderTokenValid(res.token, b, secret, now)).toBe(false);
  });

  it("틀리면 남은 횟수를 알려주고, 5회째에 15분 잠금", async () => {
    const r = await make();
    for (let i = 1; i <= 4; i++) {
      expect(await unlock(r.slug, "20000101")).toEqual({ kind: "wrong", remaining: 5 - i });
    }
    expect(await unlock(r.slug, "20000101")).toEqual({ kind: "locked", minutes: 15 });
    const row = await findReadingById(db, r.id);
    expect(row?.failedCount).toBe(0);
    expect(row?.lockedUntil).toBe(later(15).toISOString());
  });

  it("잠긴 동안에는 맞는 키도 거부, 15분 뒤에는 열림", async () => {
    const r = await make();
    for (let i = 0; i < 5; i++) await unlock(r.slug, "20000101");
    expect((await unlock(r.slug, "19900101", later(1))).kind).toBe("locked");
    expect((await unlock(r.slug, "19900101", later(14))).kind).toBe("locked");
    expect((await unlock(r.slug, "19900101", later(15))).kind).toBe("ok");
  });

  it("성공하면 실패 횟수 초기화", async () => {
    const r = await make();
    await unlock(r.slug, "20000101");
    await unlock(r.slug, "20000101");
    expect((await findReadingById(db, r.id))?.failedCount).toBe(2);
    await unlock(r.slug, "19900101");
    expect((await findReadingById(db, r.id))?.failedCount).toBe(0);
    expect(await unlock(r.slug, "20000101")).toEqual({ kind: "wrong", remaining: 4 });
  });

  it("동시에 실패해도 횟수가 빠지지 않는다", async () => {
    const r = await make();
    const results = await Promise.all(Array.from({ length: 5 }, () => unlock(r.slug, "20000101")));
    expect(results.filter((x) => x.kind === "locked")).toHaveLength(1);
    expect((await findReadingById(db, r.id))?.lockedUntil).not.toBeNull();
  });

  it("관리자가 잠금을 풀 수 있다", async () => {
    const r = await make();
    for (let i = 0; i < 5; i++) await unlock(r.slug, "20000101");
    await unlockReading(db, r.id, later(1));
    expect((await unlock(r.slug, "19900101", later(2))).kind).toBe("ok");
  });

  it("열람 기록: 실패, 잠금, 성공", async () => {
    const r = await make();
    for (let i = 0; i < 5; i++) await unlock(r.slug, "20000101");
    await unlockReading(db, r.id, now);
    await unlock(r.slug, "19900101");
    const events = (await recentAccessLogs(db, r.id)).map((l) => l.event);
    expect(events.filter((e) => e === "unlock_fail")).toHaveLength(5);
    expect(events.filter((e) => e === "locked")).toHaveLength(1);
    expect(events.filter((e) => e === "unlock_ok")).toHaveLength(1);
  });
});

describe("접근 불가", () => {
  it.each([
    ["draft", { status: "draft" as const }],
    ["hidden", { status: "hidden" as const }],
    ["expired", { expiresAt: "2026-11-30T00:00:00.000Z" }],
  ])("%s는 맞는 키여도 unavailable", async (_label, overrides) => {
    const r = await make(overrides);
    expect(await unlock(r.slug, "19900101")).toEqual({ kind: "unavailable" });
  });

  it("삭제된 풀이", async () => {
    const r = await make();
    await softDeleteReading(db, r.id, now);
    expect(await unlock(r.slug, "19900101")).toEqual({ kind: "unavailable" });
  });

  it("없는 slug와 형식이 틀린 slug", async () => {
    expect(await unlock("ZZZZZZZZZZ", "19900101")).toEqual({ kind: "unavailable" });
    expect(await unlock("../etc", "19900101")).toEqual({ kind: "unavailable" });
  });
});

describe("관리자 표시용 키", () => {
  it("입력한 키를 암호화해 저장하고 관리자용으로만 풀린다", async () => {
    const r = await make({}, { keyType: "birthdate", rawKey: " 1990-01-01 " });
    expect(r.keyEncrypted?.startsWith("v1.")).toBe(true);
    expect(r.keyEncrypted).not.toContain("1990");
    expect(await readKeyForAdmin(r, secret)).toBe("1990-01-01");
    expect(await readKeyForAdmin(r, "another-secret-0123456789abcdef012345")).toBeNull();
    // 고객에게 나가는 필드에는 없다
    expect(JSON.stringify(toPublicReading(r))).not.toContain(r.keyEncrypted!);
  });

  it("키를 바꾸면 표시용 키도 바뀐다", async () => {
    const r = await make();
    await changeReadingKey(
      db,
      r.id,
      { keyType: "custom", rawKey: "Lucky 7", keyHint: "" },
      now,
      secret,
    );
    expect(await readKeyForAdmin((await findReadingById(db, r.id))!, secret)).toBe("Lucky 7");
  });

  it("예전 풀이(암호문 없음)는 null", async () => {
    const r = await make();
    await db.update(readings).set({ keyEncrypted: null }).where(eq(readings.id, r.id));
    expect(await readKeyForAdmin((await findReadingById(db, r.id))!, secret)).toBeNull();
  });
});

describe("키 변경과 링크 재발급", () => {
  it("키를 바꾸면 session_version이 올라 기존 토큰이 무효", async () => {
    const r = await make();
    const res = await unlock(r.slug, "19900101");
    if (res.kind !== "ok") throw new Error();
    await changeReadingKey(
      db,
      r.id,
      { keyType: "name", rawKey: "홍길동", keyHint: "이름" },
      now,
      secret,
    );
    const after = (await findReadingById(db, r.id))!;
    expect(after.sessionVersion).toBe(2);
    expect(await isReaderTokenValid(res.token, after, secret, now)).toBe(false);
    expect((await unlock(r.slug, "19900101")).kind).toBe("wrong");
    expect((await unlock(r.slug, "홍길동")).kind).toBe("ok");
  });

  it("링크를 재발급하면 예전 slug는 열리지 않는다", async () => {
    const r = await make();
    const newSlug = await reissueSlug(db, r.id, now);
    expect(newSlug).not.toBe(r.slug);
    expect(await unlock(r.slug, "19900101")).toEqual({ kind: "unavailable" });
    expect((await unlock(newSlug, "19900101")).kind).toBe("ok");
    expect((await findReadingById(db, r.id))?.sessionVersion).toBe(2);
  });
});

describe("수정", () => {
  it("처음 발행할 때만 published_at 기록", async () => {
    const r = await make({ status: "draft" });
    expect(r.publishedAt).toBeNull();
    await updateReading(db, r.id, fields({ status: "published" }), later(10));
    const first = (await findReadingById(db, r.id))!.publishedAt;
    expect(first).toBe(later(10).toISOString());
    await updateReading(db, r.id, fields({ status: "hidden" }), later(20));
    await updateReading(db, r.id, fields({ status: "published" }), later(30));
    expect((await findReadingById(db, r.id))!.publishedAt).toBe(first);
  });
});

describe("Cron: 90일 지난 기록 삭제", () => {
  it("오래된 기록만 지운다", async () => {
    const r = await make();
    await logAccess(db, r.id, "view", meta, new Date("2026-08-01T00:00:00.000Z"));
    await logAccess(db, r.id, "view", meta, new Date("2026-11-01T00:00:00.000Z"));
    const deleted = await purgeOldAccessLogs(db, now);
    expect(deleted).toBeGreaterThanOrEqual(1);
    const left = await recentAccessLogs(db, r.id);
    expect(left.map((l) => l.createdAt)).toEqual(["2026-11-01T00:00:00.000Z"]);
  });
});

describe("공용 QR: 키만으로 풀이 찾기", () => {
  const shared = (key: string, ip = "ip-a", at = now) =>
    attemptSharedUnlock({ db, secret }, key, { ipHash: ip, userAgent: "vitest" }, at);

  it("생년월일 키는 어떤 형식으로 넣어도 그 풀이로", async () => {
    const r = await make();
    await make({}, { keyType: "birthdate", rawKey: "1991-02-02" });
    for (const key of ["1990-01-01", "1990.01.01", "19900101"]) {
      const res = await shared(key);
      expect(res.kind).toBe("ok");
      if (res.kind === "ok") {
        expect(res.slug).toBe(r.slug);
        expect(await isReaderTokenValid(res.token, r, secret, now)).toBe(true);
      }
    }
  });

  it("이름·직접 입력 키", async () => {
    const byName = await make({}, { keyType: "name", rawKey: "홍길동" });
    const byCustom = await make({}, { keyType: "custom", rawKey: "Lucky 7" });
    expect(await shared("홍 길동")).toMatchObject({ kind: "ok", slug: byName.slug });
    expect(await shared("lucky7")).toMatchObject({ kind: "ok", slug: byCustom.slug });
  });

  it("다른 풀이와 같은 키는 만들거나 바꿀 수 없고, 삭제하면 다시 쓸 수 있다", async () => {
    const r = await make();
    await expect(make()).rejects.toThrow(DUPLICATE_KEY_MESSAGE);
    // 이름 키 19900101과 생년월일 19900101도 같은 키로 본다
    await expect(make({}, { keyType: "custom", rawKey: "1990 0101" })).rejects.toThrow(
      DUPLICATE_KEY_MESSAGE,
    );
    const other = await make({}, { keyType: "birthdate", rawKey: "1991-02-02" });
    await expect(
      changeReadingKey(
        db,
        other.id,
        { keyType: "birthdate", rawKey: "19900101", keyHint: "" },
        now,
        secret,
      ),
    ).rejects.toThrow(DUPLICATE_KEY_MESSAGE);
    // 자기 키로 다시 바꾸는 것은 된다
    await changeReadingKey(
      db,
      r.id,
      { keyType: "birthdate", rawKey: "1990-01-01", keyHint: "" },
      now,
      secret,
    );
    await softDeleteReading(db, r.id, now);
    expect((await make()).slug).toMatch(/^[A-Za-z0-9]{10}$/);
  });

  it("발행되지 않았거나 삭제·만료된 풀이는 찾지 못한다", async () => {
    await make({ status: "hidden" });
    expect(await shared("19900101")).toEqual({ kind: "wrong", remaining: 4 });
  });

  it("같은 IP에서 5회 틀리면 15분 잠기고, 그동안은 맞는 키도 거부. 다른 IP는 영향 없음", async () => {
    const r = await make();
    for (let i = 1; i <= 4; i++) {
      expect(await shared("20000101")).toEqual({ kind: "wrong", remaining: 5 - i });
    }
    expect(await shared("20000101")).toEqual({ kind: "locked", minutes: 15 });
    expect((await shared("19900101", "ip-a", later(10))).kind).toBe("locked");
    expect(await shared("19900101", "ip-b")).toMatchObject({ kind: "ok", slug: r.slug });
    expect(await shared("19900101", "ip-a", later(15))).toMatchObject({ kind: "ok", slug: r.slug });
  });

  it("성공하면 그 IP의 실패 횟수를 초기화", async () => {
    await make();
    await shared("20000101");
    await shared("20000101");
    await shared("19900101");
    expect(await shared("20000101")).toEqual({ kind: "wrong", remaining: 4 });
  });

  it("풀이가 잠겨 있으면 공용 QR로도 열리지 않는다", async () => {
    const r = await make();
    for (let i = 0; i < 5; i++) await unlock(r.slug, "20000101");
    expect((await shared("19900101", "ip-c")).kind).toBe("locked");
  });

  it("예전 풀이(조회값 없음)는 공용 QR로 찾지 못하고, 고객별 링크로는 열린다", async () => {
    const r = await make();
    await db.update(readings).set({ keyLookup: null }).where(eq(readings.id, r.id));
    expect((await shared("19900101")).kind).toBe("wrong");
    expect((await unlock(r.slug, "19900101")).kind).toBe("ok");
  });
});

beforeEach(async () => {
  // 테스트끼리 영향을 주지 않도록 매번 비운다
  await db.delete(readings).where(eq(readings.customerName, "홍길동"));
  await db.delete(entryThrottle);
});
