import type { Paragraph, Root, RootContent, Text } from "mdast";
import type { ContainerDirective, LeafDirective, TextDirective } from "mdast-util-directive";
import { visit, SKIP } from "unist-util-visit";

// remark-directive로 읽은 지시문 중 우리가 쓰는 것만 HTML 요소로 바꾼다.
//   :::roast / :::note / :::final   강조 상자 (라벨: :::roast[라벨])
//   ::eyebrow[SAJU ANALYSIS / 01]   섹션 위 작은 라벨
// 그 밖의 지시문은 원래 글자로 되돌린다. 예: "비율 3:2"나 "Note:this"가 사라지지 않게.

const CALLOUTS: Record<string, string | null> = { roast: "ROAST", note: null, final: null };

type Directive = ContainerDirective | LeafDirective | TextDirective;

function isDirective(node: { type: string }): node is Directive {
  return (
    node.type === "containerDirective" ||
    node.type === "leafDirective" ||
    node.type === "textDirective"
  );
}

function plainText(node: { children?: unknown[]; value?: unknown }): string {
  if (typeof node.value === "string") return node.value;
  return (node.children ?? []).map((c) => plainText(c as typeof node)).join("");
}

function restore(node: Directive): RootContent[] {
  const marker =
    node.type === "containerDirective" ? ":::" : node.type === "leafDirective" ? "::" : ":";
  const label = node.type === "containerDirective" ? "" : plainText(node);
  const head: Text = { type: "text", value: `${marker}${node.name}${label ? `[${label}]` : ""}` };
  if (node.type === "textDirective") return [head];
  if (node.type === "leafDirective") return [{ type: "paragraph", children: [head] }];
  return [{ type: "paragraph", children: [head] }, ...(node.children as RootContent[])];
}

export function remarkEtitoo() {
  return (tree: Root) => {
    visit(tree, (node, index, parent) => {
      if (!isDirective(node) || !parent || index === undefined) return;

      if (node.type === "containerDirective" && node.name in CALLOUTS) {
        const children = [...node.children];
        let label = CALLOUTS[node.name];
        const first = children[0] as Paragraph & { data?: { directiveLabel?: boolean } };
        if (first?.type === "paragraph" && first.data?.directiveLabel) {
          label = plainText(first);
          children.shift();
        }
        const labelNode: Paragraph[] = label
          ? [
              {
                type: "paragraph",
                children: [{ type: "text", value: label }],
                data: { hName: "div", hProperties: { className: ["callout-label"] } },
              },
            ]
          : [];
        node.children = [...labelNode, ...children] as ContainerDirective["children"];
        node.data = {
          hName: "aside",
          hProperties: { className: ["callout", `callout-${node.name}`] },
        };
        return;
      }

      if (node.type === "leafDirective" && node.name === "eyebrow") {
        node.data = { hName: "p", hProperties: { className: ["eyebrow"] } };
        return;
      }

      parent.children.splice(index, 1, ...(restore(node) as typeof parent.children));
      return [SKIP, index];
    });
  };
}
