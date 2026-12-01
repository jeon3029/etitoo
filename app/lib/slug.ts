const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
export const SLUG_LENGTH = 10;
const SLUG_PATTERN = new RegExp(`^[A-Za-z0-9]{${SLUG_LENGTH}}$`);

/** crypto.getRandomValues 기반 base62 무작위 문자열. 편향이 없도록 거절 샘플링을 쓴다. */
export function generateSlug(length = SLUG_LENGTH): string {
  // 256 = 62 * 4 + 8. 248 이상은 버려야 62로 나눈 나머지가 고르게 나온다.
  const limit = 248;
  let out = "";
  while (out.length < length) {
    const bytes = crypto.getRandomValues(new Uint8Array(length * 2));
    for (const b of bytes) {
      if (b >= limit) continue;
      out += ALPHABET[b % 62];
      if (out.length === length) break;
    }
  }
  return out;
}

export function isSlugFormat(value: string): boolean {
  return SLUG_PATTERN.test(value);
}

/** 이미 쓰는 slug와 겹치면 다시 만든다. */
export async function generateUniqueSlug(
  exists: (slug: string) => Promise<boolean>,
  maxTries = 5,
): Promise<string> {
  for (let i = 0; i < maxTries; i++) {
    const slug = generateSlug();
    if (!(await exists(slug))) return slug;
  }
  throw new Error("slug 생성 실패: 충돌이 반복됨");
}
