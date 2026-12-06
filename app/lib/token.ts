import { base64UrlToBytes, bytesToBase64Url, timingSafeEqual } from "./crypto";

// HMAC-SHA256 서명 토큰: base64url(JSON payload) + "." + base64url(서명)
// typ으로 고객 토큰과 관리자 토큰을 구분해, 한쪽 토큰을 다른 쪽에 쓸 수 없게 한다.

export const READER_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60; // 30일
export const ADMIN_TOKEN_TTL_SECONDS = 12 * 60 * 60; // 12시간

export type ReaderTokenPayload = { typ: "r"; rid: string; sv: number; exp: number };
export type AdminTokenPayload = { typ: "a"; uid: string; exp: number };
type TokenPayload = ReaderTokenPayload | AdminTokenPayload;

const keyCache = new Map<string, Promise<CryptoKey>>();

function hmacKey(secret: string): Promise<CryptoKey> {
  let key = keyCache.get(secret);
  if (!key) {
    key = crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    keyCache.set(secret, key);
  }
  return key;
}

async function sign(data: string, secret: string): Promise<Uint8Array> {
  const sig = await crypto.subtle.sign(
    "HMAC",
    await hmacKey(secret),
    new TextEncoder().encode(data),
  );
  return new Uint8Array(sig);
}

function assertSecret(secret: string) {
  if (!secret || new TextEncoder().encode(secret).length < 32) {
    throw new Error("SESSION_SECRET은 32바이트 이상이어야 합니다");
  }
}

export async function signToken(payload: TokenPayload, secret: string): Promise<string> {
  assertSecret(secret);
  const body = bytesToBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  return `${body}.${bytesToBase64Url(await sign(body, secret))}`;
}

/** 서명과 만료를 확인하고 payload를 돌려준다. 실패하면 null. */
export async function verifyToken(
  token: string,
  secret: string,
  now: Date,
): Promise<TokenPayload | null> {
  assertSecret(secret);
  const dot = token.indexOf(".");
  if (dot <= 0 || dot !== token.lastIndexOf(".")) return null;
  const body = token.slice(0, dot);
  let given: Uint8Array;
  let payload: unknown;
  try {
    given = base64UrlToBytes(token.slice(dot + 1));
    if (!timingSafeEqual(given, await sign(body, secret))) return null;
    payload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(body)));
  } catch {
    return null;
  }
  if (typeof payload !== "object" || payload === null) return null;
  const p = payload as Record<string, unknown>;
  if (typeof p.exp !== "number" || p.exp * 1000 <= now.getTime()) return null;
  if (p.typ === "r" && typeof p.rid === "string" && typeof p.sv === "number") {
    return { typ: "r", rid: p.rid, sv: p.sv, exp: p.exp };
  }
  if (p.typ === "a" && typeof p.uid === "string") {
    return { typ: "a", uid: p.uid, exp: p.exp };
  }
  return null;
}

export function expiresIn(now: Date, seconds: number): number {
  return Math.floor(now.getTime() / 1000) + seconds;
}

export function issueReaderToken(
  reading: { id: string; sessionVersion: number },
  secret: string,
  now: Date,
): Promise<string> {
  return signToken(
    {
      typ: "r",
      rid: reading.id,
      sv: reading.sessionVersion,
      exp: expiresIn(now, READER_TOKEN_TTL_SECONDS),
    },
    secret,
  );
}

/** 고객 토큰이 이 풀이의 현재 세션 버전에 대해 유효한지 */
export async function isReaderTokenValid(
  token: string | null | undefined,
  reading: { id: string; sessionVersion: number },
  secret: string,
  now: Date,
): Promise<boolean> {
  if (!token) return false;
  const payload = await verifyToken(token, secret, now);
  return (
    payload !== null &&
    payload.typ === "r" &&
    payload.rid === reading.id &&
    payload.sv === reading.sessionVersion
  );
}

export function issueAdminToken(uid: string, secret: string, now: Date): Promise<string> {
  return signToken({ typ: "a", uid, exp: expiresIn(now, ADMIN_TOKEN_TTL_SECONDS) }, secret);
}

export async function readAdminToken(
  token: string | null | undefined,
  secret: string,
  now: Date,
): Promise<string | null> {
  if (!token) return null;
  const payload = await verifyToken(token, secret, now);
  return payload?.typ === "a" ? payload.uid : null;
}
