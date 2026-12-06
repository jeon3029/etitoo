import { useState } from "react";
import { Button } from "./ui";

// 본문 작성 형식 요약. 자세한 설명은 docs/format.md.

const CHEATSHEET = `# 섹션 제목            ::eyebrow[SAJU ANALYSIS / 01]  (제목 위 작은 라벨)
## 소제목              **굵게**   - 목록   - [ ] 체크 항목
| 표 | 머리 |           (첫 줄이 머리, 둘째 줄 |---|---|)

:::roast               :::note              :::final[FINAL ROAST]
강조 문장              참고 문장            마지막 큰 문장
:::                    :::                  :::

\`\`\`pillars             \`\`\`ohaeng             \`\`\`flow
時 壬午 임오           목 木 2              水 인성 | 학습·회복
日 乙巳 을사           화 火 3              木 일간 | 자기 기반
月 丁丑 정축           토 土 2              火 식상 | 생산·표현
年 甲戌 갑술           금 金 0              \`\`\`
\`\`\`                    수 水 1
                       \`\`\`
\`\`\`bracelet
그린 아벤츄린 | 목 | 17 | 성장, 주체성
아쿠아마린 | 수 | 11 | 회복, 유연성
center: 60 : 40
caption: 28 BEADS
6mm 원석 기준 · 실버 파츠 별도
\`\`\``;

const AI_INSTRUCTIONS = `아래 사주풀이를 etitoo 웹 열람용 마크다운으로 바꿔줘. 내용은 바꾸지 말고 형식만 맞춰줘.
- 큰 섹션은 "# 제목", 그 위에 "::eyebrow[SAJU ANALYSIS / 01]"처럼 번호 라벨(선택)
- 소제목은 "## 소제목", 표는 마크다운 표, 체크리스트는 "- [ ] 항목"
- 강조 문장(ROAST)은 ":::roast" 줄과 ":::" 줄 사이에, 참고·주의 문장은 ":::note"와 ":::" 사이에
- 마지막 큰 문장은 ":::final[FINAL ROAST]"와 ":::" 사이에
- 사주 네 기둥은 \`\`\`pillars 블록에 "時 壬午 임오"처럼 한 줄에 하나 (시·일·월·년 순)
- 오행 개수는 \`\`\`ohaeng 블록에 "목 木 2"처럼 한 줄에 하나
- 흐름 도식은 \`\`\`flow 블록에 "水 인성 | 학습·회복"처럼 한 줄에 한 단계
- 팔찌 구성은 \`\`\`bracelet 블록에 "원석 이름 | 오행 | 알 수 | 설명", 필요하면 "center: 60 : 40", "caption: 28 BEADS", 그 밖의 줄은 안내 문구
- HTML 태그는 쓰지 마`;

export function FormatHelp() {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  return (
    <div className="rounded-md border border-line bg-stone-50 text-sm">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between px-3 py-2 text-left font-medium"
      >
        작성 형식 보기
        <span className="text-muted">{open ? "접기" : "펼치기"}</span>
      </button>
      {open && (
        <div className="border-t border-line px-3 py-3">
          <pre className="overflow-x-auto text-xs leading-5 text-ink-soft">{CHEATSHEET}</pre>
          <p className="mt-3 text-xs text-muted">
            줄바꿈은 그대로 유지됩니다. 기존 종이 풀이 글을 그대로 붙여넣어도 됩니다. 위 블록은
            필요한 것만 골라 씁니다.
          </p>
          <Button
            className="mt-3"
            onClick={async () => {
              await navigator.clipboard.writeText(AI_INSTRUCTIONS);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? "복사됨" : "AI에게 줄 형식 안내문 복사"}
          </Button>
        </div>
      )}
    </div>
  );
}
