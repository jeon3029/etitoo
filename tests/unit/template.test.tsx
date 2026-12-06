import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import template from "../../docs/template.md?raw";
import { ReadingContent } from "~/components/reading/ReadingContent";

// docs/template.md(관리자 기본 템플릿)가 깨지지 않고 모든 블록이 그려지는지
describe("풀이 템플릿", () => {
  const html = renderToStaticMarkup(<ReadingContent markdown={template} />);

  it("특수 블록이 모두 그려진다", () => {
    expect(html.match(/class="pillar"/g)).toHaveLength(4);
    expect(html.match(/class="ohaeng-row"/g)).toHaveLength(5);
    expect(html.match(/class="flow-step"/g)).toHaveLength(4);
    expect(html.match(/<circle/g)).toHaveLength(28);
    expect(html).toContain('class="callout callout-final"');
    expect(html.match(/class="eyebrow"/g)).toHaveLength(17);
  });

  it("지시문이 글자로 남지 않는다", () => {
    expect(html).not.toMatch(/:::(roast|note|final)|::eyebrow/);
  });
});
