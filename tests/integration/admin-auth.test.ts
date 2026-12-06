import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { hashSecret } from "~/lib/crypto";
import { attemptLogin, changePassword } from "~/server/admin-auth.server";
import { getDb } from "~/server/db.server";
import { listReadings, createReading } from "~/server/readings.server";
import { adminUsers } from "~/server/schema";

const db = getDb(env.DB);
const now = new Date("2026-12-01T00:00:00.000Z");
const later = (minutes: number) => new Date(now.getTime() + minutes * 60_000);

async function makeAdmin(email: string, password: string) {
  const id = crypto.randomUUID();
  await db.insert(adminUsers).values({
    id,
    email,
    passwordHash: await hashSecret(password),
    createdAt: now.toISOString(),
  });
  return id;
}

describe("관리자 로그인", () => {
  it("맞는 비밀번호로 로그인, 이메일 대소문자 무시", async () => {
    const id = await makeAdmin("a1@example.com", "correct-horse-1");
    expect(await attemptLogin(db, " A1@Example.com ", "correct-horse-1", now)).toEqual({
      ok: true,
      userId: id,
    });
  });

  it("없는 이메일과 틀린 비밀번호는 같은 결과", async () => {
    await makeAdmin("a2@example.com", "correct-horse-2");
    expect(await attemptLogin(db, "nobody@example.com", "x", now)).toEqual({ ok: false });
    expect(await attemptLogin(db, "a2@example.com", "wrong", now)).toEqual({ ok: false });
  });

  it("5회 틀리면 15분 잠기고, 잠긴 동안에는 맞는 비밀번호도 거부", async () => {
    await makeAdmin("a3@example.com", "correct-horse-3");
    for (let i = 0; i < 5; i++) await attemptLogin(db, "a3@example.com", "wrong", now);
    expect(await attemptLogin(db, "a3@example.com", "correct-horse-3", later(5))).toEqual({
      ok: false,
    });
    expect((await attemptLogin(db, "a3@example.com", "correct-horse-3", later(15))).ok).toBe(true);
  });

  it("비밀번호 변경", async () => {
    const id = await makeAdmin("a4@example.com", "correct-horse-4");
    expect(await changePassword(db, id, "wrong", "new-password-123")).toMatchObject({ ok: false });
    expect(await changePassword(db, id, "correct-horse-4", "short")).toMatchObject({ ok: false });
    expect(await changePassword(db, id, "correct-horse-4", "new-password-123")).toEqual({
      ok: true,
    });
    expect((await attemptLogin(db, "a4@example.com", "new-password-123", now)).ok).toBe(true);
  });
});

describe("풀이 목록", () => {
  it("검색, 필터, 최근 수정순", async () => {
    const base = {
      orderNo: null,
      adminMemo: null,
      title: "",
      contentMd: "",
      keyHint: "",
      expiresAt: null,
    };
    const key = (k: string) => ({ keyType: "custom" as const, rawKey: k });
    await createReading(
      db,
      { ...base, customerName: "목록A", status: "draft", orderNo: "X-100" },
      key("k1"),
      later(1),
      env.SESSION_SECRET,
    );
    await createReading(
      db,
      { ...base, customerName: "목록B", status: "published" },
      key("k2"),
      later(2),
      env.SESSION_SECRET,
    );
    await createReading(
      db,
      { ...base, customerName: "목록C_%", status: "hidden" },
      key("k3"),
      later(3),
      env.SESSION_SECRET,
    );

    const all = await listReadings(db, { q: "목록", status: "all", page: 1 });
    expect(all.rows.map((r) => r.customerName)).toEqual(["목록C_%", "목록B", "목록A"]);
    expect((await listReadings(db, { q: "X-100", status: "all", page: 1 })).rows).toHaveLength(1);
    expect((await listReadings(db, { q: "목록", status: "published", page: 1 })).rows).toHaveLength(
      1,
    );
    // %와 _는 와일드카드가 아니라 글자로 검색
    expect((await listReadings(db, { q: "C_%", status: "all", page: 1 })).rows).toHaveLength(1);
    expect((await listReadings(db, { q: "%", status: "all", page: 1 })).rows).toHaveLength(1);
    // 목록에는 키 해시, 메모, 본문이 없다
    expect(Object.keys(all.rows[0])).not.toContain("keyHash");
    expect(Object.keys(all.rows[0])).not.toContain("adminMemo");
  });
});
