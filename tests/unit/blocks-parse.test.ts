import { describe, expect, it } from "vitest";
import {
  arrangeBeads,
  detectElement,
  parseBracelet,
  parseFlow,
  parseOhaeng,
  parsePillars,
} from "~/components/reading/blocks-parse";

describe("pillars", () => {
  it("한 줄에 기둥 하나", () => {
    expect(parsePillars("時 壬午 임오\n日 乙巳 을사\n\n月 丁丑\n잘못된줄")).toEqual([
      { label: "時", stem: "壬", branch: "午", reading: "임오" },
      { label: "日", stem: "乙", branch: "巳", reading: "을사" },
      { label: "月", stem: "丁", branch: "丑", reading: "" },
    ]);
  });
});

describe("ohaeng", () => {
  it("이름과 값, 오행 색", () => {
    expect(parseOhaeng("목 木 2\n화 火: 3\n금 金 0\n숫자없음")).toEqual([
      { label: "목 木", value: 2, element: "wood" },
      { label: "화 火", value: 3, element: "fire" },
      { label: "금 金", value: 0, element: "metal" },
    ]);
  });

  it("오행 글자 찾기", () => {
    expect(detectElement("水 인성")).toBe("water");
    expect(detectElement("토")).toBe("earth");
    expect(detectElement("없음")).toBeNull();
  });
});

describe("flow", () => {
  it("제목 | 설명", () => {
    expect(parseFlow("水 인성 | 학습·회복\n木 일간")).toEqual([
      { title: "水 인성", sub: "학습·회복" },
      { title: "木 일간", sub: "" },
    ]);
  });
});

describe("bracelet", () => {
  it("구슬, 가운데 글자, 안내 문구", () => {
    const b = parseBracelet(
      "그린 아벤츄린 | 목 | 17 | 성장, 주체성\n아쿠아마린 | 수 | 11 | 회복\ncenter: 60 : 40\ncaption: 28 BEADS\n6mm 원석 기준",
    );
    expect(b.total).toBe(28);
    expect(b.center).toBe("60 : 40");
    expect(b.caption).toBe("28 BEADS");
    expect(b.notes).toEqual(["6mm 원석 기준"]);
    expect(b.items.map((i) => [i.name, i.element, i.count])).toEqual([
      ["그린 아벤츄린", "wood", 17],
      ["아쿠아마린", "water", 11],
    ]);
  });

  it("가운데 글자를 생략하면 개수 비율", () => {
    const b = parseBracelet("A | 목 | 15\nB | 수 | 5");
    expect(b.center).toBe("75 : 25");
    expect(b.caption).toBe("20알");
  });

  it("구슬을 고르게 섞는다", () => {
    const order = arrangeBeads([17, 11]);
    expect(order).toHaveLength(28);
    expect(order.filter((i) => i === 0)).toHaveLength(17);
    // 같은 구슬이 3개 넘게 연속되지 않는다
    expect(order.join("")).not.toMatch(/(.)\1\1\1/);
  });
});
