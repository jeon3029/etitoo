import { data, redirect } from "react-router";
import { UnavailableScreen } from "~/components/CustomerShell";
import { KeyEntry, lockedMessage, wrongKeyMessage } from "~/components/KeyEntry";
import { ReadingView } from "~/components/ReadingView";
import { MAX_KEY_INPUT_LENGTH } from "~/lib/key";
import { isLocked, minutesUntilUnlock } from "~/lib/lockout";
import { READER_TOKEN_TTL_SECONDS, isReaderTokenValid } from "~/lib/token";
import { getDb } from "~/server/db.server";
import { assertSameOrigin, getCookie, requestMeta, serializeCookie } from "~/server/http.server";
import {
  attemptUnlock,
  findReadingBySlug,
  isAccessible,
  recordView,
  toPublicReading,
} from "~/server/readings.server";
import type { Route } from "./+types/reading";

// 고객 화면 /r/:slug. 서버가 상태에 따라 접근 불가 / 키 입력 / 풀이 화면을 그린다.

export const meta: Route.MetaFunction = ({ data }) => [
  { title: data?.state === "unlocked" ? data.reading.title : "etitoo" },
  { name: "robots", content: "noindex, nofollow" },
];

// Path=/r: /r/{slug}.data 요청에도 쿠키가 실려야 한다. 고객끼리는 쿠키 이름과 rid로 구분한다.
const cookieName = (slug: string) => `r_${slug}`;

function unavailable() {
  return data({ state: "unavailable" as const }, { status: 404 });
}

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const { env } = context.cloudflare;
  const db = getDb(env.DB);
  const now = new Date();
  const reading = await findReadingBySlug(db, params.slug);
  if (!reading || !isAccessible(reading, now)) return unavailable();

  const token = getCookie(request, cookieName(reading.slug));
  if (await isReaderTokenValid(token, reading, env.SESSION_SECRET, now)) {
    await recordView(db, reading, await requestMeta(request, env.IP_HASH_SALT), now);
    return { state: "unlocked" as const, reading: toPublicReading(reading) };
  }

  // 잠금 해제 전에는 이름·제목 등 개인정보를 내보내지 않는다
  return {
    state: "locked" as const,
    hint: reading.keyHint,
    numeric: reading.keyType === "birthdate",
    lockedMinutes: isLocked(reading.lockedUntil, now)
      ? minutesUntilUnlock(reading.lockedUntil!, now)
      : null,
  };
}

export async function action({ request, params, context }: Route.ActionArgs) {
  assertSameOrigin(request);
  const { env } = context.cloudflare;
  const form = await request.formData();
  const key = String(form.get("key") ?? "").slice(0, MAX_KEY_INPUT_LENGTH + 1);
  const result = await attemptUnlock(
    { db: getDb(env.DB), secret: env.SESSION_SECRET },
    params.slug,
    key,
    await requestMeta(request, env.IP_HASH_SALT),
    new Date(),
  );
  switch (result.kind) {
    case "unavailable":
      return unavailable();
    case "locked":
      return data({ error: "locked" as const, minutes: result.minutes }, { status: 429 });
    case "wrong":
      return data({ error: "wrong" as const, remaining: result.remaining }, { status: 401 });
    case "ok":
      return redirect(`/r/${params.slug}`, {
        headers: {
          "Set-Cookie": serializeCookie(cookieName(params.slug), result.token, {
            path: "/r",
            maxAge: READER_TOKEN_TTL_SECONDS,
          }),
        },
      });
  }
}

export default function ReadingRoute({ loaderData, actionData }: Route.ComponentProps) {
  if (loaderData.state === "unavailable" || (actionData && "state" in actionData)) {
    return <UnavailableScreen />;
  }
  if (loaderData.state === "unlocked") return <ReadingView reading={loaderData.reading} />;

  let message: string | null = null;
  if (actionData && "error" in actionData) {
    message =
      actionData.error === "wrong"
        ? wrongKeyMessage(actionData.remaining)
        : lockedMessage(actionData.minutes);
  } else if (loaderData.lockedMinutes !== null) {
    message = lockedMessage(loaderData.lockedMinutes);
  }

  return <KeyEntry hint={loaderData.hint} numeric={loaderData.numeric} message={message} />;
}
