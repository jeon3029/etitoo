import { describe, expect, it } from "vitest";
import {
  issueAdminToken,
  issueReaderToken,
  isReaderTokenValid,
  readAdminToken,
  signToken,
  verifyToken,
} from "~/lib/token";

const secret = "unit-test-secret-0123456789abcdef0123456789";
const now = new Date("2026-12-01T00:00:00.000Z");
const reading = { id: "rid-1", sessionVersion: 1 };

describe("고객 토큰", () => {
  it("발급한 토큰은 유효", async () => {
    const token = await issueReaderToken(reading, secret, now);
    expect(await isReaderTokenValid(token, reading, secret, now)).toBe(true);
  });

  it("30일 뒤에는 만료", async () => {
    const token = await issueReaderToken(reading, secret, now);
    const day29 = new Date(now.getTime() + 29 * 86400_000);
    const day30 = new Date(now.getTime() + 30 * 86400_000);
    expect(await isReaderTokenValid(token, reading, secret, day29)).toBe(true);
    expect(await isReaderTokenValid(token, reading, secret, day30)).toBe(false);
  });

  it("session_version이 바뀌면 거부", async () => {
    const token = await issueReaderToken(reading, secret, now);
    expect(await isReaderTokenValid(token, { id: "rid-1", sessionVersion: 2 }, secret, now)).toBe(
      false,
    );
  });

  it("다른 풀이의 토큰은 거부", async () => {
    const token = await issueReaderToken(reading, secret, now);
    expect(await isReaderTokenValid(token, { id: "rid-2", sessionVersion: 1 }, secret, now)).toBe(
      false,
    );
  });

  it("변조하면 거부", async () => {
    const token = await issueReaderToken(reading, secret, now);
    const [body, sig] = token.split(".");
    const forged = btoa(JSON.stringify({ typ: "r", rid: "rid-1", sv: 1, exp: 9999999999 }))
      .replace(/=+$/, "")
      .replace(/\+/g, "-")
      .replace(/\//g, "_");
    expect(await isReaderTokenValid(`${forged}.${sig}`, reading, secret, now)).toBe(false);
    const flipped = sig[0] === "A" ? "B" + sig.slice(1) : "A" + sig.slice(1);
    expect(await isReaderTokenValid(`${body}.${flipped}`, reading, secret, now)).toBe(false);
    expect(await isReaderTokenValid(`${body}.`, reading, secret, now)).toBe(false);
    expect(await isReaderTokenValid("garbage", reading, secret, now)).toBe(false);
    expect(await isReaderTokenValid("", reading, secret, now)).toBe(false);
    expect(await isReaderTokenValid(null, reading, secret, now)).toBe(false);
  });

  it("다른 비밀키로 서명한 토큰은 거부", async () => {
    const token = await issueReaderToken(reading, "another-secret-0123456789abcdef012345", now);
    expect(await isReaderTokenValid(token, reading, secret, now)).toBe(false);
  });
});

describe("관리자 토큰", () => {
  it("발급과 확인", async () => {
    const token = await issueAdminToken("admin-1", secret, now);
    expect(await readAdminToken(token, secret, now)).toBe("admin-1");
  });

  it("12시간 뒤 만료", async () => {
    const token = await issueAdminToken("admin-1", secret, now);
    expect(await readAdminToken(token, secret, new Date(now.getTime() + 12 * 3600_000))).toBeNull();
  });

  it("고객 토큰을 관리자 토큰으로 쓸 수 없다", async () => {
    const token = await issueReaderToken(reading, secret, now);
    expect(await readAdminToken(token, secret, now)).toBeNull();
  });

  it("관리자 토큰을 고객 토큰으로 쓸 수 없다", async () => {
    const token = await issueAdminToken("rid-1", secret, now);
    expect(await isReaderTokenValid(token, reading, secret, now)).toBe(false);
  });
});

describe("signToken", () => {
  it("짧은 비밀키는 거부", async () => {
    await expect(signToken({ typ: "a", uid: "x", exp: 1 }, "short")).rejects.toThrow();
  });

  it("verifyToken은 payload를 돌려준다", async () => {
    const token = await signToken({ typ: "a", uid: "u", exp: 2000000000 }, secret);
    expect(await verifyToken(token, secret, now)).toEqual({ typ: "a", uid: "u", exp: 2000000000 });
  });
});
