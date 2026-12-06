import { describe, expect, it } from "vitest";
import { decryptKey, encryptKey } from "~/lib/key-cipher";

const secret = "unit-test-secret-0123456789abcdef0123456789";

describe("관리자 표시용 키 암호화", () => {
  it("암호화한 값은 같은 비밀값·id로 풀린다", async () => {
    const token = await encryptKey("홍 길동", secret, "rid-1");
    expect(token.startsWith("v1.")).toBe(true);
    expect(token).not.toContain("홍");
    expect(await decryptKey(token, secret, "rid-1")).toBe("홍 길동");
  });

  it("같은 값도 매번 다른 암호문", async () => {
    expect(await encryptKey("19900101", secret, "r")).not.toBe(
      await encryptKey("19900101", secret, "r"),
    );
  });

  it("다른 비밀값, 다른 풀이 id, 변조, 빈 값은 null", async () => {
    const token = await encryptKey("19900101", secret, "rid-1");
    expect(await decryptKey(token, "another-secret-0123456789abcdef012345", "rid-1")).toBeNull();
    expect(await decryptKey(token, secret, "rid-2")).toBeNull();
    const [v, iv, ct] = token.split(".");
    const flipped = (ct[0] === "A" ? "B" : "A") + ct.slice(1);
    expect(await decryptKey(`${v}.${iv}.${flipped}`, secret, "rid-1")).toBeNull();
    expect(await decryptKey("garbage", secret, "rid-1")).toBeNull();
    expect(await decryptKey(null, secret, "rid-1")).toBeNull();
  });
});
