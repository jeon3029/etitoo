import { redirect } from "react-router";
import { BrandMark, CustomerFooter } from "~/components/CustomerShell";
import { BRAND } from "~/lib/brand";
import type { Route } from "./+types/home";

// 도메인 루트: 쇼핑몰 주소가 있으면 그리로 보내고, 없으면 간단한 브랜드 소개 (지시서 14-8 임시값)

export const meta: Route.MetaFunction = () => [{ title: "etitoo" }];

export function loader() {
  if (BRAND.shopUrl) throw redirect(BRAND.shopUrl);
  return null;
}

export default function Home() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-[720px] flex-col px-6">
      <main className="flex flex-1 flex-col items-center justify-center text-center">
        <BrandMark className="text-5xl" />
        <div className="mx-auto mt-5 h-px w-12 bg-sage" />
        <p className="mt-5 text-lg text-ink-soft">{BRAND.tagline}</p>
        <p className="mt-10 max-w-sm text-[15px] leading-7 text-muted">
          동봉된 QR 코드를 휴대폰 카메라로 찍으면 나의 사주풀이를 볼 수 있습니다.
        </p>
      </main>
      <CustomerFooter />
    </div>
  );
}
