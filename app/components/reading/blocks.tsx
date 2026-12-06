import {
  arrangeBeads,
  parseBracelet,
  parseFlow,
  parseOhaeng,
  parsePillars,
  type Element,
} from "./blocks-parse";

const BAR_COLORS: Record<Element, string> = {
  wood: "var(--color-wood)",
  fire: "var(--color-fire)",
  earth: "var(--color-earth)",
  metal: "var(--color-metal)",
  water: "var(--color-water)",
};

const BEAD_COLORS: Record<Element, { fill: string; stroke: string }> = {
  wood: { fill: "#5f9478", stroke: "#4a7a61" },
  fire: { fill: "#cf7a66", stroke: "#b0604e" },
  earth: { fill: "#cfae73", stroke: "#b08f55" },
  metal: { fill: "#dfe3e6", stroke: "#a9b1b6" },
  water: { fill: "#a9cde0", stroke: "#7fa9c0" },
};
const BEAD_FALLBACK = { fill: "#c9c3b6", stroke: "#a39d90" };

export function PillarsBlock({ text }: { text: string }) {
  const pillars = parsePillars(text);
  if (pillars.length === 0) return <PlainBlock text={text} />;
  return (
    <div className="pillars" role="group" aria-label="사주 원국">
      {pillars.map((p, i) => (
        <div className="pillar" key={i}>
          <div className="pillar-label">{p.label}</div>
          <span className="pillar-char">{p.stem}</span>
          <span className="pillar-char">{p.branch}</span>
          {p.reading && <div className="pillar-reading">{p.reading}</div>}
        </div>
      ))}
    </div>
  );
}

export function OhaengBlock({ text }: { text: string }) {
  const rows = parseOhaeng(text);
  if (rows.length === 0) return <PlainBlock text={text} />;
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div role="list">
      {rows.map((r, i) => (
        <div className="ohaeng-row" role="listitem" key={i}>
          <span>{r.label}</span>
          <div className="ohaeng-track">
            <div
              className="ohaeng-bar"
              style={{
                width: `${(r.value / max) * 100}%`,
                background: r.element ? BAR_COLORS[r.element] : "var(--color-sage)",
              }}
            />
          </div>
          <span className="ohaeng-value">{r.value}</span>
        </div>
      ))}
    </div>
  );
}

export function FlowBlock({ text }: { text: string }) {
  const steps = parseFlow(text);
  if (steps.length === 0) return <PlainBlock text={text} />;
  return (
    <div className="flow">
      {steps.map((s, i) => (
        <div key={i} className="contents">
          {i > 0 && <div className="flow-arrow" aria-hidden="true" />}
          <div className="flow-step">
            <div className="flow-title">{s.title}</div>
            {s.sub && <div className="flow-sub">{s.sub}</div>}
          </div>
        </div>
      ))}
    </div>
  );
}

export function BraceletBlock({ text }: { text: string }) {
  const b = parseBracelet(text);
  if (b.items.length === 0) return <PlainBlock text={text} />;
  const order = arrangeBeads(b.items.map((i) => i.count));
  const size = 210;
  const c = size / 2;
  const ringR = 84;
  // 구슬이 서로 겹치지 않는 크기
  const beadR = Math.min(13, Math.max(4, (Math.PI * ringR) / order.length - 0.8));
  return (
    <div className="bracelet">
      <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`팔찌 구성 ${b.center}`}>
        {order.map((itemIndex, k) => {
          const angle = (k / order.length) * Math.PI * 2 - Math.PI / 2;
          const color = BEAD_COLORS[b.items[itemIndex].element ?? "metal"] ?? BEAD_FALLBACK;
          return (
            <circle
              key={k}
              cx={c + ringR * Math.cos(angle)}
              cy={c + ringR * Math.sin(angle)}
              r={beadR}
              fill={color.fill}
              stroke={color.stroke}
              strokeWidth={0.8}
            />
          );
        })}
        <text x={c} y={c + 2} textAnchor="middle" fontSize="26" fill="var(--color-pine-deep)">
          {b.center}
        </text>
        <text x={c} y={c + 26} textAnchor="middle" fontSize="13" fill="var(--color-ink-soft)">
          {b.caption}
        </text>
      </svg>
      <div>
        {b.items.map((item, i) => {
          const color = item.element ? BEAD_COLORS[item.element] : BEAD_FALLBACK;
          return (
            <div className="bracelet-item" key={i}>
              <div className="bracelet-name">
                <span className="bracelet-swatch" style={{ background: color.fill }} />
                {item.name} · {item.count}알
              </div>
              <div className="bracelet-desc">
                {item.elementLabel}
                {item.desc && ` / ${item.desc}`}
              </div>
            </div>
          );
        })}
        {b.notes.map((n, i) => (
          <p className="bracelet-note" key={i}>
            {n}
          </p>
        ))}
      </div>
    </div>
  );
}

export function PlainBlock({ text }: { text: string }) {
  return <pre className="plain">{text}</pre>;
}

export const BLOCKS: Record<string, (props: { text: string }) => React.ReactElement> = {
  pillars: PillarsBlock,
  ohaeng: OhaengBlock,
  flow: FlowBlock,
  bracelet: BraceletBlock,
};
