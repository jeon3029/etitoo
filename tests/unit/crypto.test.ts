import { describe, expect, it } from "vitest";
import {
  DUMMY_HASH,
  PBKDF2_ITERATIONS,
  dummyHash,
  hashSecret,
  sha256Hex,
  timingSafeEqual,
  verifySecret,
} from "~/lib/crypto";

describe("PBKDF2 해시", () => {
  it("형식: pbkdf2$100000$<salt>$<hash>", async () => {
    const hash = await hashSecret("19900101");
    const [alg, iter, salt, digest] = hash.split("$");
    expect(alg).toBe("pbkdf2");
    expect(Number(iter)).toBe(PBKDF2_ITERATIONS);
    expect(atob(salt)).toHaveLength(16);
    expect(atob(digest)).toHaveLength(32);
    expect(hash).not.toContain("19900101");
  });

  it("반복 횟수를 지정할 수 있고, 저장된 횟수로 검증한다", async () => {
    const hash = await hashSecret("19900101", 10_000);
    expect(hash.startsWith("pbkdf2$10000$")).toBe(true);
    expect(await verifySecret("19900101", hash)).toBe(true);
    expect(await verifySecret("19900102", hash)).toBe(false);
    expect(dummyHash(10_000).startsWith("pbkdf2$10000$")).toBe(true);
  });

  it("같은 값이라도 솔트가 달라 해시가 다르다", async () => {
    expect(await hashSecret("홍길동")).not.toBe(await hashSecret("홍길동"));
  });

  it("맞는 값은 통과, 틀린 값은 거부", async () => {
    const hash = await hashSecret("홍길동");
    expect(await verifySecret("홍길동", hash)).toBe(true);
    expect(await verifySecret("홍길순", hash)).toBe(false);
    expect(await verifySecret("", hash)).toBe(false);
  });

  it("깨진 저장값은 거부", async () => {
    expect(await verifySecret("x", "garbage")).toBe(false);
    expect(await verifySecret("x", "pbkdf2$abc$AA==$AA==")).toBe(false);
    expect(await verifySecret("x", "pbkdf2$100000$!!!$AA==")).toBe(false);
    expect(await verifySecret("x", "pbkdf2$999999$AA==$AA==")).toBe(false);
    expect(await verifySecret("x", DUMMY_HASH)).toBe(false);
  });
});

describe("timingSafeEqual", () => {
  it("같으면 true, 다르면 false", () => {
    expect(timingSafeEqual(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 3]))).toBe(true);
    expect(timingSafeEqual(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 4]))).toBe(false);
    expect(timingSafeEqual(new Uint8Array([1, 2]), new Uint8Array([1, 2, 0]))).toBe(false);
    expect(timingSafeEqual(new Uint8Array([]), new Uint8Array([]))).toBe(true);
  });
});

describe("sha256Hex", () => {
  it("알려진 값", async () => {
    expect(await sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});
