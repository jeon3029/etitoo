import { describe, expect, it } from "vitest";
import { generateSlug, generateUniqueSlug, isSlugFormat } from "~/lib/slug";

describe("slug", () => {
  it("영문 대소문자와 숫자 10자", () => {
    for (let i = 0; i < 200; i++) {
      const slug = generateSlug();
      expect(slug).toMatch(/^[A-Za-z0-9]{10}$/);
      expect(isSlugFormat(slug)).toBe(true);
    }
  });

  it("반복 생성해도 겹치지 않는다", () => {
    const set = new Set(Array.from({ length: 5000 }, () => generateSlug()));
    expect(set.size).toBe(5000);
  });

  it("62개 문자를 모두 쓴다", () => {
    const chars = new Set(Array.from({ length: 2000 }, () => generateSlug()).join(""));
    expect(chars.size).toBe(62);
  });

  it("형식 검사", () => {
    expect(isSlugFormat("k3Xa9QmP2z")).toBe(true);
    expect(isSlugFormat("k3Xa9QmP2")).toBe(false);
    expect(isSlugFormat("k3Xa9QmP2z!")).toBe(false);
    expect(isSlugFormat("k3Xa9-mP2z")).toBe(false);
  });

  it("충돌하면 다시 만든다", async () => {
    let calls = 0;
    const slug = await generateUniqueSlug(async () => ++calls < 3);
    expect(calls).toBe(3);
    expect(isSlugFormat(slug)).toBe(true);
  });

  it("계속 충돌하면 오류", async () => {
    await expect(generateUniqueSlug(async () => true, 3)).rejects.toThrow();
  });
});
