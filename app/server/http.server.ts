import { data } from "react-router";
import { sha256Hex } from "~/lib/crypto";

export function getCookie(request: Request, name: string): string | null {
  const header = request.headers.get("Cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === name) {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

/** 이름이 prefix로 시작하는 쿠키를 모두 돌려준다 */
export function getCookiesWithPrefix(
  request: Request,
  prefix: string,
): { name: string; value: string }[] {
  const header = request.headers.get("Cookie");
  if (!header) return [];
  const out: { name: string; value: string }[] = [];
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const name = part.slice(0, eq).trim();
    if (!name.startsWith(prefix)) continue;
    try {
      out.push({ name, value: decodeURIComponent(part.slice(eq + 1).trim()) });
    } catch {
      // 깨진 쿠키는 무시
    }
  }
  return out;
}

export function serializeCookie(
  name: string,
  value: string,
  opts: { path: string; maxAge: number },
): string {
  return [
    `${name}=${encodeURIComponent(value)}`,
    `Path=${opts.path}`,
    `Max-Age=${opts.maxAge}`,
    "HttpOnly",
    "Secure",
    "SameSite=Lax",
  ].join("; ");
}

/**
 * 상태를 바꾸는 요청(POST)은 Origin이 우리 주소인지 확인한다 (CSRF 방지).
 * Origin이 없거나 다르면 403을 던진다.
 */
export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("Origin");
  if (!origin || origin !== new URL(request.url).origin) {
    throw data({ error: "forbidden" }, { status: 403 });
  }
}

export type RequestMeta = { ipHash: string | null; userAgent: string | null };

/** IP는 원문을 저장하지 않고 SHA-256(IP + 솔트)만 남긴다. UA는 200자까지. */
export async function requestMeta(request: Request, ipSalt: string): Promise<RequestMeta> {
  const ip = request.headers.get("CF-Connecting-IP");
  const ua = request.headers.get("User-Agent");
  return {
    ipHash: ip ? await sha256Hex(ip + ipSalt) : null,
    userAgent: ua ? ua.slice(0, 200) : null,
  };
}

const PRIVATE_PATH = /^\/(r|admin)(\/|\.data|$)/;

/** 모든 응답에 보안 헤더를 붙인다. 고객·관리자 경로는 캐시와 검색 노출을 막는다. */
export function withSecurityHeaders(
  response: Response,
  opts: { pathname: string; nonce: string; dev: boolean },
): Response {
  const res = new Response(response.body, response);
  const h = res.headers;
  h.set("X-Content-Type-Options", "nosniff");
  h.set("Referrer-Policy", "no-referrer");
  h.set("X-Frame-Options", "DENY");
  h.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  if (!opts.dev) {
    h.set(
      "Content-Security-Policy",
      [
        "default-src 'self'",
        `script-src 'self' 'nonce-${opts.nonce}'`,
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:",
        "font-src 'self'",
        "connect-src 'self'",
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'self'",
        "frame-ancestors 'none'",
      ].join("; "),
    );
  }
  if (PRIVATE_PATH.test(opts.pathname)) {
    h.set("Cache-Control", "private, no-store");
    h.set("X-Robots-Tag", "noindex, nofollow");
  }
  return res;
}

export function generateNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}
