import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ReadingContent } from "~/components/reading/ReadingContent";

const render = (markdown: string) => renderToStaticMarkup(<ReadingContent markdown={markdown} />);

describe("ReadingContent", () => {
  it("붙여넣은 줄바꿈을 유지한다", () => {
    expect(render("첫 줄\n둘째 줄")).toContain("첫 줄<br/>");
  });

  it("raw HTML과 스크립트는 그리지 않는다", () => {
    const html = render(
      '<script>alert(1)</script>\n\n<img src=x onerror="alert(1)">\n\n[링크](javascript:alert(1))\n\n<b onclick="x">굵게</b>',
    );
    expect(html).not.toContain("<script");
    expect(html).not.toContain("onerror");
    expect(html).not.toContain("onclick");
    expect(html).not.toContain("javascript:");
    expect(html).not.toMatch(/<img/);
  });

  it("강조 상자와 라벨", () => {
    const html = render(
      ":::roast\n강조 문장\n:::\n\n:::note[참고]\n참고 문장\n:::\n\n:::final[FINAL ROAST]\n끝\n:::",
    );
    expect(html).toContain(
      '<aside class="callout callout-roast"><div class="callout-label">ROAST</div>',
    );
    expect(html).toContain(
      '<aside class="callout callout-note"><div class="callout-label">참고</div>',
    );
    expect(html).toContain(
      '<aside class="callout callout-final"><div class="callout-label">FINAL ROAST</div>',
    );
  });

  it("섹션 라벨과 제목 단계", () => {
    const html = render("::eyebrow[SAJU ANALYSIS / 01]\n# 원국 해부\n## 소제목");
    expect(html).toContain('<p class="eyebrow">SAJU ANALYSIS / 01</p>');
    expect(html).toContain('<h2 class="section-title">원국 해부</h2>');
    expect(html).toContain("<h3>소제목</h3>");
  });

  it("지시문처럼 보이는 일반 글자는 그대로 둔다", () => {
    const html = render("비율 3:2, Note:this, 시간 13:10\n\n::unknown[x]\n\n:::other\n안쪽\n:::");
    expect(html).toContain("비율 3:2, Note:this, 시간 13:10");
    expect(html).toContain("::unknown[x]");
    expect(html).toContain(":::other");
    expect(html).toContain("안쪽");
  });

  it("특수 블록을 그린다", () => {
    const html = render(
      "```pillars\n時 壬午 임오\n```\n\n```ohaeng\n목 木 2\n```\n\n```flow\n水 | 학습\n木 | 기반\n```\n\n```bracelet\nA | 목 | 3\nB | 수 | 2\n```",
    );
    expect(html.match(/class="pillar"/g)).toHaveLength(1);
    expect(html).toContain('class="ohaeng-row"');
    expect(html.match(/class="flow-step"/g)).toHaveLength(2);
    expect(html.match(/<circle/g)).toHaveLength(5);
  });

  it("알 수 없는 코드 블록은 글자 그대로", () => {
    const html = render("```\n酉\n巳 ── 丑\n```");
    expect(html).toContain('<pre class="plain">酉\n巳 ── 丑</pre>');
  });

  it("표와 체크리스트", () => {
    const html = render("| a | b |\n|---|---|\n| 1 | 2 |\n\n- [ ] 항목");
    expect(html).toContain('<div class="table-wrap"><table>');
    expect(html).toContain('type="checkbox"');
  });
});
