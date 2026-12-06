import { createRequestHandler } from "react-router";
import { purgeOldAccessLogs } from "../app/server/access-log.server";
import { getAdminFromRequest } from "../app/server/admin-auth.server";
import { getDb } from "../app/server/db.server";
import { purgeEntryThrottle } from "../app/server/readings.server";
import { generateNonce, withSecurityHeaders } from "../app/server/http.server";

declare module "react-router" {
  export interface AppLoadContext {
    cloudflare: { env: Env; ctx: ExecutionContext };
    nonce: string;
    /** React Router 데이터 요청(*.data)인지. loader에서는 URL의 .data가 지워진 채 보이므로 여기서 알려준다. */
    isDataRequest: boolean;
  }
}

const requestHandler = createRequestHandler(
  () => import("virtual:react-router/server-build"),
  import.meta.env.MODE,
);

const ADMIN_PUBLIC = /^\/admin\/login(\.data)?$/;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const nonce = generateNonce();
    const isDataRequest = url.pathname.endsWith(".data");
    const secure = (res: Response) =>
      withSecurityHeaders(res, { pathname: url.pathname, nonce, dev: import.meta.env.DEV });

    // 관리자 데이터 요청은 세션이 없으면 여기서 바로 401 (각 loader/action의 requireAdmin과 별도의 1차 방어)
    if (
      isDataRequest &&
      url.pathname.startsWith("/admin") &&
      !ADMIN_PUBLIC.test(url.pathname) &&
      !(await getAdminFromRequest(request, env))
    ) {
      return secure(Response.json({ error: "unauthorized" }, { status: 401 }));
    }

    const response = await requestHandler(request, {
      cloudflare: { env, ctx },
      nonce,
      isDataRequest,
    });
    return secure(response);
  },

  async scheduled(_controller, env, ctx) {
    const db = getDb(env.DB);
    const now = new Date();
    ctx.waitUntil(Promise.all([purgeOldAccessLogs(db, now), purgeEntryThrottle(db, now)]));
  },
} satisfies ExportedHandler<Env>;
