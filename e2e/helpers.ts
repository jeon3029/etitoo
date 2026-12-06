import { expect, test, type Browser, type Page } from "@playwright/test";
import { ADMIN } from "./fixtures";

/**
 * 테스트마다 다른 생년월일 키. 키는 고객끼리 겹칠 수 없어서(공용 QR) 테스트·브라우저 프로젝트별로 다르게 만든다.
 * 같은 테스트에서는 항상 같은 값이 나온다.
 */
export function birthdate(label = "") {
  const info = test.info();
  const seed = `${info.project.name}|${info.titlePath.join("/")}|${label}`;
  let h = 2166136261;
  for (const ch of seed) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 16777619);
  }
  const d = new Date(Date.UTC(1950, 0, 1) + ((h >>> 0) % 18000) * 86400_000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return { compact: `${y}${m}${day}`, dashed: `${y}-${m}-${day}`, dotted: `${y}.${m}.${day}` };
}

/** 이름·직접 입력 키를 브라우저 프로젝트별로 다르게 만들 때 붙이는 글자 */
export function projectSuffix() {
  return test.info().project.name === "mobile-chrome" ? "c" : "w";
}

export async function login(page: Page, admin = ADMIN) {
  await page.goto("/admin/login");
  await page.getByPlaceholder("이메일").fill(admin.email);
  await page.getByPlaceholder("비밀번호").fill(admin.password);
  await page.getByRole("button", { name: "로그인" }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

export type NewReading = {
  customerName: string;
  keyType?: "birthdate" | "name" | "custom";
  key: string;
  content?: string;
  status?: "draft" | "published" | "hidden";
  memo?: string;
  orderNo?: string;
  expires?: string;
};

export type Created = { id: string; slug: string; path: string };

/** 관리자 화면에서 풀이를 만들고 편집 화면에 도착한다. */
export async function createReading(page: Page, r: NewReading): Promise<Created> {
  await page.goto("/admin/readings/new");
  await page.getByLabel("고객명 (필수)").fill(r.customerName);
  if (r.orderNo) await page.getByLabel("주문번호").fill(r.orderNo);
  if (r.memo) await page.getByLabel("관리자 메모").fill(r.memo);
  if (r.keyType) await page.getByLabel("키 종류").selectOption(r.keyType);
  await page.getByLabel("키 값").fill(r.key);
  await page
    .getByPlaceholder("풀이 원고를 붙여넣으세요.")
    .fill(r.content ?? "# 첫 섹션\n본문입니다.");
  if (r.status) await page.getByLabel("상태").selectOption(r.status);
  if (r.expires) await page.getByLabel("만료일 (선택)").fill(r.expires);
  await page.getByRole("button", { name: "저장하고 QR 받기" }).click();
  await expect(page).toHaveURL(/\/admin\/readings\/[0-9a-f-]+\?created=1$/);
  const id = new URL(page.url()).pathname.split("/").pop()!;
  const url = (await page.getByTestId("reading-url").textContent())!.trim();
  const slug = url.split("/r/")[1];
  return { id, slug, path: `/r/${slug}` };
}

export async function newCustomer(browser: Browser) {
  const context = await browser.newContext({
    viewport: { width: 375, height: 740 },
    isMobile: true,
    hasTouch: true,
  });
  return { context, page: await context.newPage() };
}

export async function enterKey(page: Page, key: string) {
  await page.getByRole("textbox").fill(key);
  await page.getByRole("button", { name: "확인" }).click();
}

export async function editAction(page: Page, id: string, buttonName: string) {
  await page.goto(`/admin/readings/${id}`);
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: buttonName, exact: true }).click();
}
