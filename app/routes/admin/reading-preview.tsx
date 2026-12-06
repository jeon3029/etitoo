import { data } from "react-router";
import { ReadingView } from "~/components/ReadingView";
import { requireAdmin } from "~/server/admin-auth.server";
import { getDb } from "~/server/db.server";
import { findReadingById, toPublicReading } from "~/server/readings.server";
import type { Route } from "./+types/reading-preview";

// 관리자 세션으로 고객 화면을 미리 본다. 고객 화면과 같은 컴포넌트를 쓰고, 열람 수·기록에는 넣지 않는다.

export const meta: Route.MetaFunction = ({ data }) => [
  { title: `미리보기 · ${data?.reading.title ?? ""}` },
  { name: "robots", content: "noindex, nofollow" },
];

export async function loader(args: Route.LoaderArgs) {
  await requireAdmin(args);
  const reading = await findReadingById(getDb(args.context.cloudflare.env.DB), args.params.id);
  if (!reading) throw data(null, { status: 404 });
  return { reading: toPublicReading(reading) };
}

export default function Preview({ loaderData }: Route.ComponentProps) {
  return (
    <>
      <ReadingView reading={loaderData.reading} />
      <p className="no-print fixed right-3 bottom-3 rounded-full bg-ink/80 px-3 py-1 text-xs text-white">
        관리자 미리보기
      </p>
    </>
  );
}
