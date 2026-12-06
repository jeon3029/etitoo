// 풀이 본문 특수 블록(```pillars 등)의 텍스트를 해석한다. 형식은 docs/format.md 참고.
// 잘못된 줄은 버리고, 해석할 수 있는 것만 그린다 (붙여넣은 글이 깨지지 않게).

export type Element = "wood" | "fire" | "earth" | "metal" | "water";

const ELEMENT_CHARS: Record<string, Element> = {
  목: "wood",
  木: "wood",
  화: "fire",
  火: "fire",
  토: "earth",
  土: "earth",
  금: "metal",
  金: "metal",
  수: "water",
  水: "water",
};

/** 글자 안에서 처음 나오는 오행 글자(목화토금수/木火土金水) */
export function detectElement(text: string): Element | null {
  for (const ch of text) {
    const el = ELEMENT_CHARS[ch];
    if (el) return el;
  }
  return null;
}

function lines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

export type Pillar = { label: string; stem: string; branch: string; reading: string };

/** "時 壬午 임오" → 기둥 하나 */
export function parsePillars(text: string): Pillar[] {
  const out: Pillar[] = [];
  for (const line of lines(text)) {
    const [label, ganji, ...rest] = line.split(/\s+/);
    if (!label || !ganji) continue;
    const chars = [...ganji];
    if (chars.length !== 2) continue;
    out.push({ label, stem: chars[0], branch: chars[1], reading: rest.join(" ") });
  }
  return out;
}

export type OhaengRow = { label: string; value: number; element: Element | null };

/** "목 木 2" → 이름 "목 木", 값 2 */
export function parseOhaeng(text: string): OhaengRow[] {
  const out: OhaengRow[] = [];
  for (const line of lines(text)) {
    const m = line.match(/^(.*?)[\s:]+(\d+(?:\.\d+)?)$/);
    if (!m || !m[1].trim()) continue;
    const label = m[1].trim();
    out.push({ label, value: Number(m[2]), element: detectElement(label) });
  }
  return out;
}

export type FlowStep = { title: string; sub: string };

/** "水 인성 | 학습·회복" */
export function parseFlow(text: string): FlowStep[] {
  return lines(text).map((line) => {
    const [title, ...sub] = line.split("|");
    return { title: title.trim(), sub: sub.join("|").trim() };
  });
}

export type BraceletItem = {
  name: string;
  element: Element | null;
  elementLabel: string;
  count: number;
  desc: string;
};

export type Bracelet = {
  items: BraceletItem[];
  total: number;
  center: string;
  caption: string;
  notes: string[];
};

/**
 * 팔찌 구성.
 *   그린 아벤츄린 | 목 | 17 | 성장, 주체성
 *   center: 60 : 40      (생략하면 개수 비율)
 *   caption: 28 BEADS    (생략하면 "28알")
 *   그 밖의 줄은 아래 안내 문구
 */
export function parseBracelet(text: string): Bracelet {
  const items: BraceletItem[] = [];
  const notes: string[] = [];
  let center: string | null = null;
  let caption: string | null = null;
  for (const line of lines(text)) {
    const kv = line.match(/^(center|caption|가운데|설명)\s*:\s*(.+)$/i);
    if (kv) {
      const key = kv[1].toLowerCase();
      if (key === "center" || key === "가운데") center = kv[2].trim();
      else caption = kv[2].trim();
      continue;
    }
    const parts = line.split("|").map((p) => p.trim());
    const count = Number(parts[2]);
    if (parts.length >= 3 && Number.isInteger(count) && count > 0 && count <= 200) {
      items.push({
        name: parts[0],
        elementLabel: parts[1],
        element: detectElement(parts[1]),
        count,
        desc: parts.slice(3).join(" | "),
      });
      continue;
    }
    notes.push(line);
  }
  const total = items.reduce((sum, i) => sum + i.count, 0);
  return {
    items,
    total,
    center: center ?? items.map((i) => Math.round((i.count / (total || 1)) * 100)).join(" : "),
    caption: caption ?? `${total}알`,
    notes,
  };
}

/** 구슬을 고르게 섞어 배치한다 (개수 비율대로 번갈아). 결과는 items의 인덱스 배열. */
export function arrangeBeads(counts: number[]): number[] {
  const total = counts.reduce((a, b) => a + b, 0);
  const placed = counts.map(() => 0);
  const out: number[] = [];
  for (let slot = 0; slot < total; slot++) {
    let best = -1;
    let bestScore = -Infinity;
    counts.forEach((c, i) => {
      if (placed[i] >= c) return;
      const score = (c * (slot + 1)) / total - placed[i];
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    });
    placed[best]++;
    out.push(best);
  }
  return out;
}
