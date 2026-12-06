import { data, redirect } from "react-router";
import { KeyEntry, lockedMessage, wrongKeyMessage } from "~/components/KeyEntry";
import { MAX_KEY_INPUT_LENGTH } from "~/lib/key";
import { isSlugFormat } from "~/lib/slug";
import { READER_TOKEN_TTL_SECONDS, isReaderTokenValid } from "~/lib/token";
import { getDb } from "~/server/db.server";
import {
  assertSameOrigin,
  getCookiesWithPrefix,
  requestMeta,
  serializeCookie,
} from "~/server/http.server";
import { attemptSharedUnlock, findReadingBySlug, isAccessible } from "~/server/readings.server";
import type { Route } from "./+types/reading-entry";

// 공용 QR /r. 모든 고객이 같은 QR로 들어와 자기 접속 키만 입력하면 자기 풀이(/r/:slug)로 이동한다.
// 이미 이 기기에서 연 풀이가 있으면(유효한 쿠키) 키 없이 바로 그 풀이로 보낸다.

export const meta: Route.MetaFunction = () => [
  { title: "etitoo 사주풀이" },
  { name: "robots", content: "noindex, nofollow" },
];

export async function loader({ request, context }: Route.LoaderArgs) {
  const { env } = context.cloudflare;
  const db = getDb(env.DB);
  const now = new Date();
  for (const cookie of getCookiesWithPrefix(request, "r_")) {
    const slug = cookie.name.slice(2);
    if (!isSlugFormat(slug)) continue;
    const reading = await findReadingBySlug(db, slug);
    if (
      reading &&
      isAccessible(reading, now) &&
      (await isReaderTokenValid(cookie.value, reading, env.SESSION_SECRET, now))
    ) {
      throw redirect(`/r/${reading.slug}`);
    }
  }
  return null;
}

export async function action({ request, context }: Route.ActionArgs) {
  assertSameOrigin(request);
  const { env } = context.cloudflare;
  const form = await request.formData();
  const key = String(form.get("key") ?? "").slice(0, MAX_KEY_INPUT_LENGTH + 1);
  const result = await attemptSharedUnlock(
    { db: getDb(env.DB), secret: env.SESSION_SECRET },
    key,
    await requestMeta(request, env.IP_HASH_SALT),
    new Date(),
  );
  switch (result.kind) {
    case "locked":
      return data({ error: "locked" as const, minutes: result.minutes }, { status: 429 });
    case "wrong":
      return data({ error: "wrong" as const, remaining: result.remaining }, { status: 401 });
    case "ok":
      return redirect(`/r/${result.slug}`, {
        headers: {
          "Set-Cookie": serializeCookie(`r_${result.slug}`, result.token, {
            path: "/r",
            maxAge: READER_TOKEN_TTL_SECONDS,
          }),
        },
      });
  }
}

export default function ReadingEntry({ actionData }: Route.ComponentProps) {
  const message = actionData
    ? actionData.error === "wrong"
      ? wrongKeyMessage(actionData.remaining)
      : lockedMessage(actionData.minutes)
    : null;
  return (
    <KeyEntry
      hint="안내받은 접속 키를 입력해주세요"
      subHint="생년월일이면 8자리 숫자 (예: 19900101)"
      numeric={false}
      message={message}
    />
  );
}
