import { useEffect, useState } from "react";
import { Button } from "./ui";

// QR은 관리자 브라우저에서 만든다 (Workers 런타임 호환 문제를 피함).
// 오류 정정 M, 여백 4칸, PNG는 1024×1024.
const QR_OPTIONS = { errorCorrectionLevel: "M" as const, margin: 4 };

async function loadQr() {
  const mod = await import("qrcode");
  return (mod as unknown as { default?: typeof mod }).default ?? mod;
}

/** 고객별 링크. slug가 없으면 공용 QR 주소(/r) */
export function readingUrl(siteUrl: string, slug?: string) {
  const base = `${siteUrl.replace(/\/+$/, "")}/r`;
  return slug ? `${base}/${slug}` : base;
}

function qrFileName(customerName: string, slug: string | undefined, ext: "png" | "svg") {
  if (!slug) return `etitoo_공용QR.${ext}`;
  const safe = customerName.replace(/[\\/:*?"<>|\s]+/g, "_").slice(0, 40) || "customer";
  return `etitoo_${safe}_${slug}.${ext}`;
}

function download(href: string, filename: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function CopyLinkButton({ url, className = "" }: { url: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      className={className}
      onClick={async () => {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? "복사됨" : "링크 복사"}
    </Button>
  );
}

export function QrPanel({
  siteUrl,
  slug,
  customerName,
}: {
  siteUrl: string;
  /** 없으면 모든 고객이 쓰는 공용 QR */
  slug?: string;
  customerName: string;
}) {
  const url = readingUrl(siteUrl, slug);
  const [svg, setSvg] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    loadQr()
      .then((QR) => QR.toString(url, { ...QR_OPTIONS, type: "svg" }))
      .then((s) => alive && setSvg(s));
    return () => {
      alive = false;
    };
  }, [url]);

  return (
    <div>
      <div className="mx-auto aspect-square w-44 border border-line bg-white">
        {svg && (
          <img
            src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
            alt={`${customerName} 풀이 QR 코드`}
            className="h-full w-full"
            data-testid="qr-preview"
          />
        )}
      </div>
      <p className="mt-2 break-all text-center text-xs text-muted" data-testid="reading-url">
        {url}
      </p>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <Button
          variant="primary"
          onClick={async () => {
            const QR = await loadQr();
            download(
              await QR.toDataURL(url, { ...QR_OPTIONS, width: 1024 }),
              qrFileName(customerName, slug, "png"),
            );
          }}
        >
          PNG
        </Button>
        <Button
          onClick={async () => {
            const QR = await loadQr();
            const blob = new Blob([await QR.toString(url, { ...QR_OPTIONS, type: "svg" })], {
              type: "image/svg+xml",
            });
            const href = URL.createObjectURL(blob);
            download(href, qrFileName(customerName, slug, "svg"));
            setTimeout(() => URL.revokeObjectURL(href), 1000);
          }}
        >
          SVG
        </Button>
        <CopyLinkButton url={url} />
      </div>
      <p className="mt-2 text-center text-xs text-muted">인쇄 시 최소 2cm × 2cm 권장</p>
    </div>
  );
}
