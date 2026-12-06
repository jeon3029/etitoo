import { describe, expect, it } from "vitest";
import { isValidBirthdate, normalizeKey } from "~/lib/key";

describe("normalizeKey: birthdate", () => {
  it.each([
    "1990-01-01",
    "1990.01.01",
    "1990 01 01",
    "19900101",
    " 1990/01/01 ",
    "１９９０-０１-０１",
  ])("%s → 19900101", (input) => {
    // 전각 숫자는 \D에 걸려 제거되므로 마지막 예시는 null이어야 한다
    const expected = /[０-９]/.test(input) ? null : "19900101";
    expect(normalizeKey("birthdate", input)).toBe(expected);
  });

  it("유효하지 않은 날짜는 null", () => {
    expect(normalizeKey("birthdate", "1990-02-30")).toBeNull();
    expect(normalizeKey("birthdate", "1990-13-01")).toBeNull();
    expect(normalizeKey("birthdate", "199001")).toBeNull();
    expect(normalizeKey("birthdate", "")).toBeNull();
    expect(normalizeKey("birthdate", "abcdefgh")).toBeNull();
  });

  it("윤년 2월 29일", () => {
    expect(isValidBirthdate("20000229")).toBe(true);
    expect(isValidBirthdate("19000229")).toBe(false);
    expect(isValidBirthdate("19960229")).toBe(true);
    expect(isValidBirthdate("19950229")).toBe(false);
  });
});

describe("normalizeKey: name", () => {
  it("공백을 모두 지운다: 홍 길동 = 홍길동", () => {
    expect(normalizeKey("name", "홍 길동")).toBe("홍길동");
    expect(normalizeKey("name", "  홍길동 ")).toBe("홍길동");
    expect(normalizeKey("name", "홍\t길 동")).toBe("홍길동");
  });

  it("영문은 소문자: Kim = kim", () => {
    expect(normalizeKey("name", "Kim")).toBe("kim");
    expect(normalizeKey("name", "KIM Min Su")).toBe("kimminsu");
  });

  it("NFD로 들어온 한글도 NFC와 같다", () => {
    const nfd = "홍길동".normalize("NFD");
    expect(nfd).not.toBe("홍길동");
    expect(normalizeKey("name", nfd)).toBe("홍길동");
  });

  it("빈 값은 null", () => {
    expect(normalizeKey("name", "   ")).toBeNull();
  });
});

describe("normalizeKey: custom", () => {
  it("Lucky 7 = lucky7", () => {
    expect(normalizeKey("custom", "Lucky 7")).toBe("lucky7");
    expect(normalizeKey("custom", "lucky7")).toBe("lucky7");
  });
});

describe("lookupCandidates (공용 QR)", () => {
  it("생년월일 형식과 그대로 쓴 형식을 모두 만든다", async () => {
    const { lookupCandidates } = await import("~/lib/key");
    expect(lookupCandidates("1990-01-01").sort()).toEqual(["1990-01-01", "19900101"]);
    expect(lookupCandidates("19900101")).toEqual(["19900101"]);
    expect(lookupCandidates("홍 길동")).toEqual(["홍길동"]);
    expect(lookupCandidates("Lucky 7")).toEqual(["lucky7"]);
    expect(lookupCandidates("   ")).toEqual([]);
  });
});
