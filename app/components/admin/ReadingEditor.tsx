import { useEffect, useRef, useState, type ReactNode } from "react";
import { Form, useBlocker, useNavigation } from "react-router";
import { ReadingView } from "~/components/ReadingView";
import { DEFAULT_KEY_HINTS, KEY_TYPE_LABELS, KEY_TYPES, type KeyType } from "~/lib/key";
import { FormatHelp } from "./FormatHelp";
import { Button, Card, Field, Select, TextArea, TextInput } from "./ui";

export type EditorValues = {
  customerName: string;
  orderNo: string;
  adminMemo: string;
  title: string;
  contentMd: string;
  keyHint: string;
  status: "draft" | "published" | "hidden";
  expiresDate: string;
  keyType: KeyType;
};

/** 키 종류를 바꾸면 안내 문구를 기본값으로 채운다. 직접 고친 문구는 건드리지 않는다. */
export function hintForTypeChange(currentHint: string, nextType: KeyType): string | null {
  const isDefault = !currentHint.trim() || Object.values(DEFAULT_KEY_HINTS).includes(currentHint);
  return isDefault ? DEFAULT_KEY_HINTS[nextType] : null;
}

function useUnsavedChangesWarning(dirty: boolean, submittingRef: React.RefObject<boolean>) {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty && !submittingRef.current && currentLocation.pathname !== nextLocation.pathname,
  );
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    if (window.confirm("저장하지 않은 내용이 있습니다. 이 페이지를 떠날까요?")) blocker.proceed();
    else blocker.reset();
  }, [blocker]);
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);
}

export function ReadingEditor({
  mode,
  initial,
  errors,
  keyError,
  aside,
  notice,
}: {
  mode: "new" | "edit";
  initial: EditorValues;
  errors?: Record<string, string>;
  keyError?: string;
  aside?: ReactNode;
  notice?: string | null;
}) {
  const [v, setV] = useState(initial);
  const [keyValue, setKeyValue] = useState("");
  const [showPreview, setShowPreview] = useState(false);
  const submittingRef = useRef(false);
  const navigation = useNavigation();
  const busy = navigation.state === "submitting";

  const dirty = JSON.stringify(v) !== JSON.stringify(initial) || keyValue !== "";
  useUnsavedChangesWarning(dirty, submittingRef);
  useEffect(() => {
    if (navigation.state === "idle") submittingRef.current = false;
  }, [navigation.state]);

  const set = <K extends keyof EditorValues>(k: K, value: EditorValues[K]) =>
    setV((s) => ({ ...s, [k]: value }));

  const previewData = {
    title: v.title.trim() || `${v.customerName.trim() || "고객"}님의 사주풀이`,
    customerName: v.customerName.trim() || "고객",
    contentMd: v.contentMd,
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
      <div className="min-w-0 space-y-4">
        {notice && (
          <p role="status" className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
            {notice}
          </p>
        )}
        <Form
          method="post"
          id="reading-form"
          className="space-y-4"
          onSubmit={() => {
            submittingRef.current = true;
          }}
        >
          <input type="hidden" name="intent" value="save" />
          <Card title="고객 정보">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="고객명 (필수)">
                <TextInput
                  name="customerName"
                  value={v.customerName}
                  onChange={(e) => set("customerName", e.target.value)}
                  required
                  maxLength={50}
                  aria-invalid={Boolean(errors?.customerName)}
                />
                {errors?.customerName && (
                  <p className="mt-1 text-xs text-red-700">{errors.customerName}</p>
                )}
              </Field>
              <Field label="주문번호">
                <TextInput
                  name="orderNo"
                  value={v.orderNo}
                  onChange={(e) => set("orderNo", e.target.value)}
                />
              </Field>
            </div>
            <div className="mt-3">
              <Field label="관리자 메모" hint="고객에게는 절대 보이지 않습니다.">
                <TextArea
                  name="adminMemo"
                  rows={2}
                  value={v.adminMemo}
                  onChange={(e) => set("adminMemo", e.target.value)}
                />
              </Field>
            </div>
          </Card>

          <Card title="접속 키">
            {mode === "new" ? (
              <div className="grid gap-3 sm:grid-cols-[160px_minmax(0,1fr)]">
                <Field label="키 종류">
                  <Select
                    name="keyType"
                    value={v.keyType}
                    onChange={(e) => {
                      const next = e.target.value as KeyType;
                      const hint = hintForTypeChange(v.keyHint, next);
                      setV((s) => ({ ...s, keyType: next, keyHint: hint ?? s.keyHint }));
                    }}
                  >
                    {KEY_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {KEY_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field
                  label="키 값"
                  hint={
                    v.keyType === "birthdate"
                      ? "양력 8자리. 1990-01-01, 19900101 모두 됩니다. 다른 고객과 같은 키는 쓸 수 없습니다."
                      : "띄어쓰기와 영문 대소문자는 구분하지 않습니다. 다른 고객과 같은 키는 쓸 수 없습니다."
                  }
                >
                  <TextInput
                    name="keyValue"
                    value={keyValue}
                    onChange={(e) => setKeyValue(e.target.value)}
                    inputMode={v.keyType === "birthdate" ? "numeric" : "text"}
                    autoComplete="off"
                    required
                  />
                </Field>
              </div>
            ) : (
              <p className="text-sm">
                {KEY_TYPE_LABELS[v.keyType]} ·{" "}
                <span className="font-medium text-emerald-800">설정됨</span>
                <span className="ml-2 text-xs text-muted">
                  키 확인과 변경은 오른쪽 [접속 키]에서 합니다.
                </span>
              </p>
            )}
            {keyError && <p className="mt-2 text-sm text-red-700">{keyError}</p>}
            <div className="mt-3">
              <Field label="키 입력 화면 안내 문구">
                <TextInput
                  name="keyHint"
                  value={v.keyHint}
                  onChange={(e) => set("keyHint", e.target.value)}
                />
              </Field>
            </div>
          </Card>

          <Card title="풀이">
            <Field label="제목" hint="비워두면 “{이름}님의 사주풀이”">
              <TextInput
                name="title"
                value={v.title}
                onChange={(e) => set("title", e.target.value)}
                maxLength={100}
              />
            </Field>
            <div className="mt-3 flex items-center justify-between">
              <span className="text-sm font-medium">본문</span>
              <Button
                variant="ghost"
                className="lg:hidden"
                onClick={() => setShowPreview(!showPreview)}
              >
                {showPreview ? "편집기 보기" : "미리보기 보기"}
              </Button>
            </div>
            <div className={showPreview ? "hidden lg:block" : ""}>
              <TextArea
                name="contentMd"
                value={v.contentMd}
                onChange={(e) => set("contentMd", e.target.value)}
                rows={24}
                spellCheck={false}
                className="mt-1 font-mono text-[13px] leading-6"
                placeholder="풀이 원고를 붙여넣으세요."
              />
              {errors?.contentMd && <p className="mt-1 text-xs text-red-700">{errors.contentMd}</p>}
              <div className="mt-2">
                <FormatHelp />
              </div>
            </div>
            {showPreview && (
              <div className="mt-2 lg:hidden">
                <PhonePreview data={previewData} />
              </div>
            )}
          </Card>

          <Card title="발행">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="상태" hint="발행 상태일 때만 고객이 볼 수 있습니다.">
                <Select
                  name="status"
                  value={v.status}
                  onChange={(e) => set("status", e.target.value as EditorValues["status"])}
                >
                  <option value="draft">임시저장</option>
                  <option value="published">발행</option>
                  <option value="hidden">비공개</option>
                </Select>
              </Field>
              <Field label="만료일 (선택)" hint="이 날짜까지 열람할 수 있습니다. 비우면 무기한.">
                <TextInput
                  type="date"
                  name="expiresAt"
                  value={v.expiresDate}
                  onChange={(e) => set("expiresDate", e.target.value)}
                />
                {errors?.expiresAt && (
                  <p className="mt-1 text-xs text-red-700">{errors.expiresAt}</p>
                )}
              </Field>
            </div>
          </Card>

          <div className="sticky bottom-0 z-10 -mx-1 flex items-center justify-end gap-2 border-t border-line bg-paper/95 px-1 py-3 backdrop-blur">
            {dirty && (
              <span className="mr-auto text-xs text-amber-700">
                저장하지 않은 변경 사항이 있습니다
              </span>
            )}
            <Button type="submit" variant="primary" disabled={busy} className="px-5">
              {busy ? "저장 중…" : mode === "new" ? "저장하고 QR 받기" : "저장"}
            </Button>
          </div>
        </Form>
      </div>

      <div className="space-y-4">
        {aside}
        <div className="hidden lg:sticky lg:top-4 lg:block">
          <p className="mb-2 text-sm font-medium">휴대폰 미리보기</p>
          <PhonePreview data={previewData} />
        </div>
      </div>
    </div>
  );
}

function PhonePreview({
  data,
}: {
  data: { title: string; customerName: string; contentMd: string };
}) {
  return (
    <div className="mx-auto w-[375px] max-w-full overflow-hidden rounded-[28px] border-[6px] border-stone-800 bg-paper shadow-lg">
      <div className="h-[680px] overflow-y-auto" data-testid="phone-preview">
        <ReadingView reading={data} />
      </div>
    </div>
  );
}
