import { useRef, useState } from "react";
import { Form, Link, useSearchParams } from "react-router";
import { CopyLinkButton, QrPanel, readingUrl } from "~/components/admin/QrPanel";
import { Button, Select, StatusBadge, TextInput, formatDateTime } from "~/components/admin/ui";
import { KEY_TYPE_LABELS } from "~/lib/key";
import { isLocked } from "~/lib/lockout";
import { requireAdmin } from "~/server/admin-auth.server";
import { getDb } from "~/server/db.server";
import { listReadings } from "~/server/readings.server";
import type { Route } from "./+types/index";

const STATUS_FILTERS = ["all", "draft", "published", "hidden"] as const;

export async function loader(args: Route.LoaderArgs) {
  await requireAdmin(args);
  const { env } = args.context.cloudflare;
  const url = new URL(args.request.url);
  const statusParam = url.searchParams.get("status") ?? "all";
  const status = (STATUS_FILTERS as readonly string[]).includes(statusParam)
    ? (statusParam as (typeof STATUS_FILTERS)[number])
    : "all";
  const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
  const q = (url.searchParams.get("q") ?? "").slice(0, 100);
  const result = await listReadings(getDb(env.DB), { q, status, page });
  const now = new Date();
  return {
    ...result,
    q,
    status,
    siteUrl: env.SITE_URL,
    rows: result.rows.map(({ lockedUntil, ...r }) => ({
      ...r,
      locked: isLocked(lockedUntil, now),
    })),
  };
}

export default function ReadingList({ loaderData }: Route.ComponentProps) {
  const { rows, total, page, pageCount, q, status, siteUrl } = loaderData;
  const [searchParams] = useSearchParams();
  // slug가 없으면 공용 QR
  const [qrTarget, setQrTarget] = useState<{ slug?: string; customerName: string } | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const pageHref = (p: number) => {
    const sp = new URLSearchParams(searchParams);
    sp.set("page", String(p));
    return `?${sp}`;
  };

  return (
    <div>
      <div className="flex flex-wrap items-end gap-3">
        <h1 className="mr-auto text-xl font-bold">풀이 목록</h1>
        <Button
          onClick={() => {
            setQrTarget({ customerName: "공용" });
            dialogRef.current?.showModal();
          }}
        >
          공용 QR
        </Button>
        <Link
          to="/admin/readings/new"
          className="rounded-md bg-pine px-4 py-2 text-sm font-semibold text-white"
        >
          + 새 풀이
        </Link>
      </div>

      <Form method="get" className="mt-4 flex flex-wrap gap-2" role="search">
        <TextInput name="q" defaultValue={q} placeholder="고객명 또는 주문번호" className="w-56" />
        <Select name="status" defaultValue={status} className="w-32">
          <option value="all">전체</option>
          <option value="draft">임시저장</option>
          <option value="published">발행</option>
          <option value="hidden">비공개</option>
        </Select>
        <Button type="submit">검색</Button>
        <span className="self-center text-sm text-muted">{total}건</span>
      </Form>

      <div className="mt-4 overflow-x-auto rounded-lg border border-line bg-white">
        <table className="w-full min-w-[880px] text-sm">
          <thead className="bg-stone-50 text-left text-xs text-muted">
            <tr>
              <th className="px-3 py-2 font-medium">고객명</th>
              <th className="px-3 py-2 font-medium">주문번호</th>
              <th className="px-3 py-2 font-medium">상태</th>
              <th className="px-3 py-2 font-medium">키 종류</th>
              <th className="px-3 py-2 text-right font-medium">열람 수</th>
              <th className="px-3 py-2 font-medium">마지막 열람</th>
              <th className="px-3 py-2 font-medium">잠금</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={8} className="px-3 py-10 text-center text-muted">
                  풀이가 없습니다.
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-line">
                <td className="px-3 py-2 font-medium">
                  <Link to={`/admin/readings/${r.id}`} className="hover:underline">
                    {r.customerName}
                  </Link>
                </td>
                <td className="px-3 py-2 text-ink-soft">{r.orderNo ?? "-"}</td>
                <td className="px-3 py-2">
                  <StatusBadge status={r.status} />
                </td>
                <td className="px-3 py-2 text-ink-soft">{KEY_TYPE_LABELS[r.keyType]}</td>
                <td className="px-3 py-2 text-right tabular-nums">{r.viewCount}</td>
                <td className="px-3 py-2 text-ink-soft tabular-nums">
                  {formatDateTime(r.lastViewedAt)}
                </td>
                <td className="px-3 py-2">
                  {r.locked ? <span className="text-red-700">잠김</span> : "-"}
                </td>
                <td className="px-3 py-2">
                  <div className="flex justify-end gap-1.5">
                    <Link
                      to={`/admin/readings/${r.id}`}
                      className="rounded-md border border-line px-3 py-2 text-sm font-medium hover:bg-stone-50"
                    >
                      편집
                    </Link>
                    <Button
                      onClick={() => {
                        setQrTarget({ slug: r.slug, customerName: r.customerName });
                        dialogRef.current?.showModal();
                      }}
                    >
                      QR
                    </Button>
                    <CopyLinkButton url={readingUrl(siteUrl, r.slug)} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {pageCount > 1 && (
        <nav className="mt-4 flex items-center justify-center gap-3 text-sm">
          {page > 1 ? (
            <Link to={pageHref(page - 1)}>← 이전</Link>
          ) : (
            <span className="text-muted">← 이전</span>
          )}
          <span>
            {page} / {pageCount}
          </span>
          {page < pageCount ? (
            <Link to={pageHref(page + 1)}>다음 →</Link>
          ) : (
            <span className="text-muted">다음 →</span>
          )}
        </nav>
      )}

      <dialog
        ref={dialogRef}
        className="m-auto w-[22rem] rounded-lg p-5 backdrop:bg-black/40"
        onClose={() => setQrTarget(null)}
      >
        {qrTarget && (
          <>
            <h2 className="mb-3 font-semibold">{qrTarget.customerName} QR 코드</h2>
            {!qrTarget.slug && (
              <p className="mb-3 text-xs leading-5 text-muted">
                모든 고객이 같은 QR을 씁니다. 고객은 자기 접속 키만 입력하면 자기 풀이로 이동합니다.
                고객별 QR도 그대로 쓸 수 있습니다.
              </p>
            )}
            <QrPanel siteUrl={siteUrl} slug={qrTarget.slug} customerName={qrTarget.customerName} />
            <form method="dialog" className="mt-4 text-right">
              <Button type="submit" variant="ghost">
                닫기
              </Button>
            </form>
          </>
        )}
      </dialog>
    </div>
  );
}
