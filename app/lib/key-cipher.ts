import { base64UrlToBytes, bytesToBase64Url } from "./crypto";

// 관리자가 고객 접속 키를 다시 볼 수 있도록 키를 암호화해 저장한다 (사용자 요청, 2026-12-06).
// 검증은 여전히 해시(key_hash)로만 한다. 이 값은 관리자 화면 표시용이다.
// - AES-256-GCM, 매번 무작위 IV 12바이트
// - 암호 키는 SESSION_SECRET에서 HKDF로 따로 만든다 (DB만 새면 풀 수 없다)
// - AAD에 풀이 id를 넣어, 다른 풀이의 암호문을 옮겨 붙여도 풀리지 않게 한다
// 형식: v1.<iv base64url>.<암호문 base64url>

const VERSION = "v1";
const keyCache = new Map<string, Promise<CryptoKey>>();

function aesKey(secret: string): Promise<CryptoKey> {
  let key = keyCache.get(secret);
  if (!key) {
    key = (async () => {
      const material = await crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(secret),
        "HKDF",
        false,
        ["deriveKey"],
      );
      return crypto.subtle.deriveKey(
        {
          name: "HKDF",
          hash: "SHA-256",
          salt: new TextEncoder().encode("etitoo-reader-key-display"),
          info: new TextEncoder().encode(VERSION),
        },
        material,
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt", "decrypt"],
      );
    })();
    keyCache.set(secret, key);
  }
  return key;
}

export async function encryptKey(plain: string, secret: string, aad: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: new TextEncoder().encode(aad) },
    await aesKey(secret),
    new TextEncoder().encode(plain),
  );
  return `${VERSION}.${bytesToBase64Url(iv)}.${bytesToBase64Url(new Uint8Array(cipher))}`;
}

/** 복호화. 형식이 틀리거나, 비밀값·aad가 다르거나, 변조됐으면 null. */
export async function decryptKey(
  token: string | null | undefined,
  secret: string,
  aad: string,
): Promise<string | null> {
  if (!token) return null;
  const [version, ivPart, cipherPart, ...rest] = token.split(".");
  if (version !== VERSION || !ivPart || !cipherPart || rest.length > 0) return null;
  try {
    const plain = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: base64UrlToBytes(ivPart),
        additionalData: new TextEncoder().encode(aad),
      },
      await aesKey(secret),
      base64UrlToBytes(cipherPart),
    );
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}

const lookupKeyCache = new Map<string, Promise<CryptoKey>>();

/**
 * 공용 QR에서 키로 풀이를 찾기 위한 값. HMAC-SHA256(정규화한 키), 16진수.
 * 비밀값 없이는 DB 값만으로 키를 알아낼 수 없다. 메시지 앞에 용도를 붙여 쿠키 서명과 섞이지 않게 한다.
 */
export async function keyLookup(normalized: string, secret: string): Promise<string> {
  let key = lookupKeyCache.get(secret);
  if (!key) {
    key = crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    lookupKeyCache.set(secret, key);
  }
  const sig = await crypto.subtle.sign(
    "HMAC",
    await key,
    new TextEncoder().encode(`etitoo-key-lookup:v1:${normalized}`),
  );
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
