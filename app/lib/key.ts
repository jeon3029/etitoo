// 접속 키 정규화 (지시서 섹션 7). 저장할 때와 비교할 때 반드시 이 함수 하나만 쓴다.

export type KeyType = "birthdate" | "name" | "custom";

/** 키 입력칸 최대 길이 (그 이상은 해시하지 않는다) */
export const MAX_KEY_INPUT_LENGTH = 100;

export const KEY_TYPES: readonly KeyType[] = ["birthdate", "name", "custom"];

export const KEY_TYPE_LABELS: Record<KeyType, string> = {
  birthdate: "생년월일",
  name: "이름",
  custom: "직접 입력",
};

export const DEFAULT_KEY_HINTS: Record<KeyType, string> = {
  birthdate: "양력 생년월일 8자리를 입력해주세요 (예: 19900101)",
  name: "이름을 입력해주세요",
  custom: "안내받은 접속 키를 입력해주세요",
};

export function isKeyType(value: unknown): value is KeyType {
  return typeof value === "string" && (KEY_TYPES as readonly string[]).includes(value);
}

/** YYYYMMDD가 실제로 있는 날짜인지 확인한다. */
export function isValidBirthdate(digits: string): boolean {
  if (!/^\d{8}$/.test(digits)) return false;
  const year = Number(digits.slice(0, 4));
  const month = Number(digits.slice(4, 6));
  const day = Number(digits.slice(6, 8));
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/**
 * 키를 정규화한다. 유효하지 않으면 null.
 * - 공통: NFC, 앞뒤 공백 제거
 * - birthdate: 숫자만 남기고, 유효한 8자리 날짜여야 함
 * - name, custom: 모든 공백 제거, 영문 소문자
 */
export function normalizeKey(type: KeyType, raw: string): string | null {
  const base = raw.normalize("NFC").trim();
  if (type === "birthdate") {
    const digits = base.replace(/\D/g, "");
    return isValidBirthdate(digits) ? digits : null;
  }
  const compact = base.replace(/\s+/g, "").toLowerCase();
  return compact.length > 0 ? compact : null;
}

/**
 * 공용 QR에서 입력한 키를 어떤 종류의 키와도 맞춰 볼 수 있게, 가능한 정규화 결과를 모두 돌려준다.
 * 예: "1990-01-01" → ["19900101", "1990-01-01"], "홍 길동" → ["홍길동"]
 */
export function lookupCandidates(raw: string): string[] {
  const out = new Set<string>();
  for (const type of KEY_TYPES) {
    const normalized = normalizeKey(type, raw);
    if (normalized !== null) out.add(normalized);
  }
  return [...out];
}
