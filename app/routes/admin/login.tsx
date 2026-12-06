import { data, Form, redirect, useNavigation } from "react-router";
import {
  LOGIN_FAILED_MESSAGE,
  adminSessionCookie,
  attemptLogin,
  getAdminFromRequest,
} from "~/server/admin-auth.server";
import { getDb } from "~/server/db.server";
import { assertSameOrigin } from "~/server/http.server";
import type { Route } from "./+types/login";

export const meta: Route.MetaFunction = () => [
  { title: "로그인 · etitoo 관리자" },
  { name: "robots", content: "noindex, nofollow" },
];

export async function loader({ request, context }: Route.LoaderArgs) {
  if (await getAdminFromRequest(request, context.cloudflare.env)) throw redirect("/admin");
  return null;
}

export async function action({ request, context }: Route.ActionArgs) {
  assertSameOrigin(request);
  const { env } = context.cloudflare;
  const form = await request.formData();
  const email = String(form.get("email") ?? "").slice(0, 200);
  const password = String(form.get("password") ?? "").slice(0, 200);
  const now = new Date();
  const result = await attemptLogin(getDb(env.DB), email, password, now);
  if (!result.ok) return data({ error: LOGIN_FAILED_MESSAGE }, { status: 401 });
  return redirect("/admin", {
    headers: { "Set-Cookie": await adminSessionCookie(result.userId, env.SESSION_SECRET, now) },
  });
}

export default function Login({ actionData }: Route.ComponentProps) {
  const busy = useNavigation().state !== "idle";
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6">
      <h1 className="text-center font-serif text-2xl font-bold text-pine-deep">etitoo 관리자</h1>
      <Form method="post" className="mt-10 space-y-3">
        <input
          name="email"
          type="email"
          autoComplete="username"
          placeholder="이메일"
          required
          className="block w-full rounded-md border border-line bg-white px-3 py-2.5"
        />
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          placeholder="비밀번호"
          required
          className="block w-full rounded-md border border-line bg-white px-3 py-2.5"
        />
        {actionData?.error && (
          <p role="alert" className="text-sm text-red-700">
            {actionData.error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-md bg-pine py-2.5 font-semibold text-white disabled:opacity-60"
        >
          로그인
        </button>
      </Form>
    </main>
  );
}
