import { isKeyType, type KeyType } from "./key";

// 관리자 풀이 폼 값 해석 (서버 action에서 사용). 순수 함수라 브라우저와 서버 어디서나 쓸 수 있다.

export const MAX_CONTENT_LENGTH = 200_000;
export const MIN_PASSWORD_LENGTH = 10;
export type Status = "draft" | "published" | "hidden";
const STATUSES: Status[] = ["draft", "published", "hidden"];

export type ParsedFields = {
  customerName: string;
  orderNo: string | null;
  adminMemo: string | null;
  title: string;
  contentMd: string;
  keyHint: string;
  status: Status;
  expiresAt: string | null;
};

const str = (form: FormData, name: string) => String(form.get(name) ?? "");
const optional = (v: string) => (v.trim() ? v.trim() : null);

/** 만료일(날짜 입력, KST 기준)은 그날 끝까지 열람 가능하도록 다음 날 00:00 KST로 저장한다. */
export function dateInputToExpiresAt(date: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const d = new Date(`${date}T00:00:00+09:00`);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getTime() + 86400_000).toISOString();
}

export function expiresAtToDateInput(iso: string | null): string {
  if (!iso) return "";
  const last = new Date(new Date(iso).getTime() - 1);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(last);
}

export function parseReadingFields(
  form: FormData,
): { ok: true; fields: ParsedFields } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const customerName = str(form, "customerName").trim();
  if (!customerName) errors.customerName = "고객명을 입력해주세요.";
  if (customerName.length > 50) errors.customerName = "고객명은 50자까지 입력할 수 있습니다.";
  const status = str(form, "status") as Status;
  if (!STATUSES.includes(status)) errors.status = "상태를 선택해주세요.";
  const contentMd = str(form, "contentMd").replace(/\r\n/g, "\n");
  if (contentMd.length > MAX_CONTENT_LENGTH) errors.contentMd = "본문이 너무 깁니다.";
  const expiresRaw = str(form, "expiresAt").trim();
  const expiresAt = expiresRaw ? dateInputToExpiresAt(expiresRaw) : null;
  if (expiresRaw && !expiresAt) errors.expiresAt = "만료일 형식이 올바르지 않습니다.";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    fields: {
      customerName,
      orderNo: optional(str(form, "orderNo")),
      adminMemo: optional(str(form, "adminMemo")),
      title: str(form, "title").trim().slice(0, 100),
      contentMd,
      keyHint: str(form, "keyHint").trim().slice(0, 200),
      status,
      expiresAt,
    },
  };
}

export function parseKeyInput(
  form: FormData,
): { ok: true; keyType: KeyType; rawKey: string; keyHint: string } | { ok: false; error: string } {
  const keyType = str(form, "keyType");
  if (!isKeyType(keyType)) return { ok: false, error: "키 종류를 선택해주세요." };
  const rawKey = str(form, "keyValue");
  if (!rawKey.trim()) return { ok: false, error: "접속 키를 입력해주세요." };
  if (rawKey.length > 100) return { ok: false, error: "접속 키는 100자까지 입력할 수 있습니다." };
  return { ok: true, keyType, rawKey, keyHint: str(form, "keyHint").trim().slice(0, 200) };
}
