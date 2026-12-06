import { BRAND } from "~/lib/brand";

export function BrandMark({ className = "" }: { className?: string }) {
  return (
    <span className={`font-serif font-bold tracking-[0.02em] text-pine-deep ${className}`}>
      {BRAND.name}
    </span>
  );
}

export function ContactLine() {
  return BRAND.contactUrl ? (
    <a
      href={BRAND.contactUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="underline underline-offset-4"
    >
      {BRAND.contactLabel}
    </a>
  ) : (
    <span>{BRAND.contactLabel}</span>
  );
}

export function CustomerFooter() {
  return (
    <footer className="no-print mt-16 border-t border-line pt-8 pb-12 text-center text-sm leading-7 text-muted">
      <BrandMark className="text-base" />
      <p className="mt-1">{BRAND.tagline}</p>
      <p className="mt-3 flex flex-wrap items-center justify-center gap-x-4">
        <ContactLine />
        {BRAND.shopUrl && (
          <a
            href={BRAND.shopUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-4"
          >
            쇼핑몰
          </a>
        )}
        {BRAND.instagramUrl && (
          <a
            href={BRAND.instagramUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-4"
          >
            인스타그램
          </a>
        )}
        {BRAND.privacyUrl ? (
          <a
            href={BRAND.privacyUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-4"
          >
            개인정보 처리방침
          </a>
        ) : (
          <span>개인정보 처리방침</span>
        )}
      </p>
    </footer>
  );
}

/** 링크를 열 수 없을 때. 이유(없음/비공개/삭제/만료)를 구분하지 않는다. */
export function UnavailableScreen() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 text-center">
      <BrandMark className="text-3xl" />
      <p className="mt-10 text-[17px] leading-8 text-ink">
        링크를 열 수 없습니다.
        <br />
        etitoo로 문의해주세요.
      </p>
      <p className="mt-6 text-sm text-muted">
        <ContactLine />
      </p>
    </main>
  );
}
