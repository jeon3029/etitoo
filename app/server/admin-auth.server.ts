import { eq } from "drizzle-orm";
import { data, redirect, type AppLoadContext } from "react-router";
import { DUMMY_HASH, hashSecret, verifySecret } from "~/lib/crypto";
import { isLocked } from "~/lib/lockout";
import { MIN_PASSWORD_LENGTH } from "~/lib/reading-form";
import { ADMIN_TOKEN_TTL_SECONDS, issueAdminToken, readAdminToken } from "~/lib/token";
import { getDb, type Db } from "./db.server";
import { getCookie, serializeCookie } from "./http.server";
import { recordFailure, recordSuccess } from "./lockout.server";
import { adminUsers } from "./schema";

export const ADMIN_COOKIE = "etitoo_admin";
export const LOGIN_FAILED_MESSAGE = "이메일 또는 비밀번호가 올바르지 않습니다.";

export type AdminUser = { id: string; email: string };

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * 모든 관리자 loader/action 첫 줄에서 호출한다.
 * 세션이 없으면 페이지 요청은 /admin/login으로 보내고, 데이터 요청은 401을 돌려준다.
 */
export async function requireAdmin({
  request,
  context,
}: {
  request: Request;
  context: AppLoadContext;
}): Promise<AdminUser> {
  const { env } = context.cloudflare;
  const uid = await readAdminToken(
    getCookie(request, ADMIN_COOKIE),
    env.SESSION_SECRET,
    new Date(),
  );
  if (uid) {
    const user = await getDb(env.DB)
      .select({ id: adminUsers.id, email: adminUsers.email })
      .from(adminUsers)
      .where(eq(adminUsers.id, uid))
      .get();
    if (user) return user;
  }
  if (context.isDataRequest || request.method !== "GET") {
    throw data({ error: "unauthorized" }, { status: 401 });
  }
  throw redirect("/admin/login");
}

export async function getAdminFromRequest(request: Request, env: Env): Promise<string | null> {
  return readAdminToken(getCookie(request, ADMIN_COOKIE), env.SESSION_SECRET, new Date());
}

export type LoginResult = { ok: true; userId: string } | { ok: false };

/** 로그인. 실패 이유(없는 이메일, 잠김, 비밀번호 틀림)는 구분해서 알려주지 않는다. */
export async function attemptLogin(
  db: Db,
  emailInput: string,
  password: string,
  now: Date,
): Promise<LoginResult> {
  const email = normalizeEmail(emailInput);
  const user = email
    ? await db.select().from(adminUsers).where(eq(adminUsers.email, email)).get()
    : undefined;
  if (!user) {
    await verifySecret(password, DUMMY_HASH);
    return { ok: false };
  }
  if (isLocked(user.lockedUntil, now)) {
    await verifySecret(password, DUMMY_HASH);
    return { ok: false };
  }
  if (await verifySecret(password, user.passwordHash)) {
    if (!(await recordSuccess(db, "admin_users", user.id, now))) return { ok: false };
    await db
      .update(adminUsers)
      .set({ lastLoginAt: now.toISOString() })
      .where(eq(adminUsers.id, user.id));
    return { ok: true, userId: user.id };
  }
  await recordFailure(db, "admin_users", user.id, now);
  return { ok: false };
}

export async function adminSessionCookie(userId: string, secret: string, now: Date) {
  const token = await issueAdminToken(userId, secret, now);
  return serializeCookie(ADMIN_COOKIE, token, { path: "/", maxAge: ADMIN_TOKEN_TTL_SECONDS });
}

export function clearAdminSessionCookie() {
  return serializeCookie(ADMIN_COOKIE, "", { path: "/", maxAge: 0 });
}

export async function changePassword(
  db: Db,
  userId: string,
  current: string,
  next: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await db.select().from(adminUsers).where(eq(adminUsers.id, userId)).get();
  if (!user || !(await verifySecret(current, user.passwordHash))) {
    return { ok: false, error: "현재 비밀번호가 올바르지 않습니다." };
  }
  if (next.length < MIN_PASSWORD_LENGTH) {
    return { ok: false, error: `새 비밀번호는 ${MIN_PASSWORD_LENGTH}자 이상이어야 합니다.` };
  }
  await db
    .update(adminUsers)
    .set({ passwordHash: await hashSecret(next) })
    .where(eq(adminUsers.id, userId));
  return { ok: true };
}
