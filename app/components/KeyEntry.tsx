import { Form, useNavigation } from "react-router";
import { BrandMark, ContactLine } from "~/components/CustomerShell";
import { MAX_KEY_INPUT_LENGTH } from "~/lib/key";

export const wrongKeyMessage = (remaining: number) =>
  `입력하신 정보가 일치하지 않습니다. (남은 시도 ${remaining}회)`;

export const lockedMessage = (minutes: number) =>
  `입력 시도가 많아 잠시 잠겼습니다. 약 ${minutes}분 후 다시 시도해주세요.`;

/** 키 입력 화면. 고객별 링크(/r/:slug)와 공용 QR(/r)이 함께 쓴다. 개인정보는 보여주지 않는다. */
export function KeyEntry({
  hint,
  subHint,
  numeric,
  message,
}: {
  hint: string;
  subHint?: string;
  numeric: boolean;
  message: string | null;
}) {
  const navigation = useNavigation();
  const busy = navigation.state !== "idle";
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[440px] flex-col px-6">
      <div className="flex flex-1 flex-col justify-center py-14">
        <div className="text-center">
          <BrandMark className="text-[2.6rem]" />
          <div className="mx-auto mt-4 h-px w-10 bg-sage" />
          <p className="mt-4 text-sm tracking-[0.2em] text-sage">사주풀이</p>
        </div>

        <Form method="post" className="mt-14" aria-describedby="key-hint">
          <label
            htmlFor="key"
            id="key-hint"
            className="block text-center text-[17px] leading-7 text-ink"
          >
            {hint}
            {subHint && <span className="mt-1 block text-sm text-muted">{subHint}</span>}
          </label>
          <input
            id="key"
            name="key"
            type="text"
            inputMode={numeric ? "numeric" : "text"}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            required
            maxLength={MAX_KEY_INPUT_LENGTH}
            className="mt-5 block w-full rounded-md border border-line bg-card px-4 py-3.5 text-center text-xl tracking-[0.06em] text-ink outline-none focus:border-pine focus:ring-2 focus:ring-pine/20"
          />
          {message && (
            <p role="alert" className="mt-4 text-center text-[15px] leading-6 text-roast">
              {message}
            </p>
          )}
          <button
            type="submit"
            disabled={busy}
            className="mt-5 w-full rounded-md bg-pine py-3.5 text-[17px] font-semibold text-white disabled:opacity-60"
          >
            {busy ? "확인 중…" : "확인"}
          </button>
        </Form>
      </div>
      <p className="pb-10 text-center text-sm leading-6 text-muted">
        키가 기억나지 않으면 etitoo로 문의해주세요
        <br />
        <ContactLine />
      </p>
    </main>
  );
}
