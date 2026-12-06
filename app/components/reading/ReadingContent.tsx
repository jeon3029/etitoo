import type { Element as HastElement, ElementContent } from "hast";
import Markdown, { type Components } from "react-markdown";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import remarkBreaks from "remark-breaks";
import remarkDirective from "remark-directive";
import remarkGfm from "remark-gfm";
import { BLOCKS, PlainBlock } from "./blocks";
import { remarkEtitoo } from "./remark-etitoo";

// 풀이 본문을 그리는 유일한 컴포넌트. 고객 화면, 관리자 미리보기, 인쇄가 모두 이것을 쓴다.
// 형식(docs/format.md): 마크다운 + 지시서 9.2 샘플에서 뽑은 블록 몇 가지.
// raw HTML은 그리지 않고(react-markdown 기본), rehype-sanitize로 한 번 더 거른다.

const schema = {
  ...defaultSchema,
  tagNames: [...(defaultSchema.tagNames ?? []), "aside"],
  attributes: {
    ...defaultSchema.attributes,
    aside: [["className", "callout", "callout-roast", "callout-note", "callout-final"]],
    div: [...(defaultSchema.attributes?.div ?? []), ["className", "callout-label"]],
    p: [...(defaultSchema.attributes?.p ?? []), ["className", "eyebrow"]],
  },
};

function textOf(nodes: ElementContent[]): string {
  return nodes
    .map((n) => (n.type === "text" ? n.value : n.type === "element" ? textOf(n.children) : ""))
    .join("");
}

function languageOf(code: HastElement): string | null {
  const cls = code.properties?.className;
  const list = Array.isArray(cls) ? cls : [];
  const lang = list.map(String).find((c) => c.startsWith("language-"));
  return lang ? lang.slice("language-".length) : null;
}

const components: Components = {
  // 본문 제목은 페이지 제목(h1) 아래 단계로 내린다
  h1: ({ node: _n, ...props }) => <h2 className="section-title" {...props} />,
  h2: ({ node: _n, ...props }) => <h3 {...props} />,
  h3: ({ node: _n, ...props }) => <h4 {...props} />,
  h4: ({ node: _n, ...props }) => <h5 {...props} />,
  table: ({ node: _n, ...props }) => (
    <div className="table-wrap">
      <table {...props} />
    </div>
  ),
  a: ({ node: _n, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer" />,
  pre: ({ node }) => {
    const code = node?.children.find(
      (c): c is HastElement => c.type === "element" && c.tagName === "code",
    );
    if (!code) return null;
    const text = textOf(code.children).replace(/\n$/, "");
    const lang = languageOf(code);
    const Block = lang ? BLOCKS[lang] : undefined;
    return Block ? <Block text={text} /> : <PlainBlock text={text} />;
  },
};

export function ReadingContent({ markdown }: { markdown: string }) {
  return (
    <div className="reading-content">
      <Markdown
        remarkPlugins={[remarkGfm, remarkBreaks, remarkDirective, remarkEtitoo]}
        rehypePlugins={[[rehypeSanitize, schema]]}
        components={components}
      >
        {markdown}
      </Markdown>
    </div>
  );
}
