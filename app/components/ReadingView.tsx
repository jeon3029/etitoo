import { ReadingContent } from "./reading/ReadingContent";
import { BrandMark, CustomerFooter } from "./CustomerShell";

export type ReadingViewData = { title: string; customerName: string; contentMd: string };

/** 잠금 해제 후 풀이 화면. 고객 화면과 관리자 미리보기가 같은 컴포넌트를 쓴다. */
export function ReadingView({ reading }: { reading: ReadingViewData }) {
  return (
    <div className="reading-page mx-auto w-full max-w-[720px]">
      <div className="px-5 @min-[640px]:px-8">
        <header className="pt-10 pb-10 @min-[640px]:pt-14">
          <div className="flex items-center justify-between">
            <BrandMark className="text-lg" />
            <button
              type="button"
              onClick={() => window.print()}
              className="no-print rounded-full border border-line bg-card px-3.5 py-1.5 text-sm text-ink-soft"
            >
              인쇄 / PDF로 저장
            </button>
          </div>
          <h1 className="mt-12 font-serif text-[2rem] leading-[1.3] font-bold tracking-[-0.01em] text-pine-deep @min-[640px]:text-[2.5rem]">
            {reading.title}
          </h1>
          <p className="mt-3 text-[17px] text-ink-soft">{reading.customerName}님</p>
        </header>
        <main>
          <ReadingContent markdown={reading.contentMd} />
        </main>
        <CustomerFooter />
      </div>
    </div>
  );
}
