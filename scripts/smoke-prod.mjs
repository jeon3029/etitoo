// 운영 주소 점검 (지시서 Phase 7 완료 기준의 자동화 부분).
// 관리자로 점검용 풀이를 만들고 → QR PNG를 해독해 → 휴대폰(WebKit·Chrome 에뮬레이션)으로 열고
// → 키 입력 → 열람 → 삭제한다. SITE_URL이 SMOKE_BASE와 같아야 QR 검사가 통과한다.
// 실제 인쇄와 실기기 촬영은 사람이 따로 한다.
//   SMOKE_BASE=https://... SMOKE_EMAIL=... SMOKE_PASSWORD=... npm run smoke:prod

import { chromium, devices, webkit } from "@playwright/test";
import jsQR from "jsqr";
import { readFileSync } from "node:fs";
import pngjs from "pngjs";

const BASE = (process.env.SMOKE_BASE ?? "").replace(/\/+$/, "");
const EMAIL = process.env.SMOKE_EMAIL ?? "";
const PASS = process.env.SMOKE_PASSWORD ?? "";
if (!BASE || !EMAIL || !PASS) {
  console.error(
    "사용법: SMOKE_BASE=https://... SMOKE_EMAIL=... SMOKE_PASSWORD=... npm run smoke:prod",
  );
  process.exit(1);
}

// 점검용 키: 실제 고객과 겹치지 않게 1900년대 초의 무작위 날짜 (키는 고객끼리 겹칠 수 없다)
const keyDate = new Date(Date.UTC(1900, 0, 1) + Math.floor(Math.random() * 3650) * 86400_000);
const KEY = {
  compact: keyDate.toISOString().slice(0, 10).replaceAll("-", ""),
  dotted: keyDate.toISOString().slice(0, 10).replaceAll("-", "."),
};

const ok = (cond, msg) => {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  - ${msg}`);
};

// 1. 공개 경로와 헤더
for (const [path, code] of [
  ["/", 200],
  ["/robots.txt", 200],
  ["/r/AAAAAAAAAA", 404],
  ["/admin", 302],
  ["/admin.data", 401],
]) {
  const res = await fetch(BASE + path, { redirect: "manual" });
  ok(res.status === code, `${path} → ${res.status}`);
  if (path !== "/" && path !== "/robots.txt") {
    ok(
      res.headers.get("x-robots-tag") === "noindex, nofollow" &&
        res.headers.get("cache-control") === "private, no-store",
      `${path} noindex/no-store`,
    );
  }
}
ok(
  (await (await fetch(`${BASE}/robots.txt`)).text()).includes("Disallow: /r"),
  "robots.txt Disallow /r",
);
ok(
  ((await fetch(`${BASE}/`)).headers.get("content-security-policy") ?? "").includes(
    "frame-ancestors 'none'",
  ),
  "CSP frame-ancestors",
);

// 2. 관리자: 등록 → QR
const chrome = await chromium.launch();
const safari = await webkit.launch();
const errors = [];
try {
  const admin = await chrome.newPage({
    viewport: { width: 1400, height: 1000 },
    acceptDownloads: true,
  });
  admin.on("pageerror", (e) => errors.push(e.message));
  await admin.goto(`${BASE}/admin/login`);
  await admin.getByPlaceholder("이메일").fill(EMAIL);
  await admin.getByPlaceholder("비밀번호").fill(PASS);
  await admin.getByRole("button", { name: "로그인" }).click();
  await admin.waitForURL(/\/admin$/);
  ok(true, "관리자 로그인");

  const started = Date.now();
  await admin.goto(`${BASE}/admin/readings/new`);
  await admin.getByLabel("고객명 (필수)").fill("배포점검");
  await admin.getByLabel("관리자 메모").fill("smoke-memo-xyz");
  await admin.getByLabel("키 값").fill(KEY.compact);
  await admin
    .getByPlaceholder("풀이 원고를 붙여넣으세요.")
    .fill("::eyebrow[CHECK / 01]\n# 배포 점검\n첫 줄\n둘째 줄\n\n:::roast\n강조\n:::");
  await admin.getByRole("button", { name: "저장하고 QR 받기" }).click();
  await admin.waitForURL(/created=1/);
  const id = new URL(admin.url()).pathname.split("/").pop();

  const [download] = await Promise.all([
    admin.waitForEvent("download"),
    admin.getByRole("button", { name: "PNG" }).click(),
  ]);
  const image = pngjs.PNG.sync.read(readFileSync(await download.path()));
  const qr = jsQR(new Uint8ClampedArray(image.data), image.width, image.height)?.data ?? "";
  ok(
    image.width === 1024 && qr.startsWith(`${BASE}/r/`) && /\/r\/[A-Za-z0-9]{10}$/.test(qr),
    `QR 1024px, 내용 ${qr}`,
  );
  ok(Date.now() - started < 180_000, `등록→QR ${((Date.now() - started) / 1000).toFixed(1)}초`);

  // 3. 휴대폰에서 QR 링크 열기
  for (const [name, browser, device] of [
    ["iPhone SE(WebKit)", safari, devices["iPhone SE"]],
    ["Pixel 7(Chrome)", chrome, devices["Pixel 7"]],
  ]) {
    const context = await browser.newContext(device);
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
    const res = await page.goto(qr);
    const keyHtml = await page.content();
    ok(
      res?.status() === 200 && !keyHtml.includes("배포점검") && !keyHtml.includes("smoke-memo"),
      `${name} 키 화면, 이름 노출 없음`,
    );
    await page.getByRole("textbox").fill("20000101");
    await page.getByRole("button", { name: "확인" }).click();
    await page.getByRole("alert").waitFor();
    ok(
      (await page.getByRole("alert").textContent())?.includes("남은 시도 4회"),
      `${name} 틀린 키 안내`,
    );
    const t = Date.now();
    await page.getByRole("textbox").fill(KEY.dotted);
    await page.getByRole("button", { name: "확인" }).click();
    await page.getByRole("heading", { level: 1 }).waitFor({ timeout: 15_000 });
    ok(
      (await page.getByRole("heading", { level: 1 }).textContent()) === "배포점검님의 사주풀이",
      `${name} 열람 (${Date.now() - t}ms)`,
    );
    const html = await page.content();
    ok(!html.includes("smoke-memo") && !html.includes("pbkdf2"), `${name} 응답에 메모·해시 없음`);
    ok(
      (await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0,
      `${name} 가로 스크롤 없음`,
    );
    const again = await context.newPage();
    await again.goto(qr);
    await again.getByRole("heading", { level: 1 }).waitFor();
    ok(true, `${name} 재방문은 키 없이 열림`);
    await context.close();
  }

  // 4. 정리: 점검용 풀이 삭제 → 링크 404
  await admin.goto(`${BASE}/admin/readings/${id}`);
  admin.once("dialog", (d) => d.accept());
  await admin.getByRole("button", { name: "삭제", exact: true }).click();
  await admin.waitForURL(/\/admin$/);
  ok((await fetch(qr)).status === 404, "삭제 후 링크 404");
  ok(errors.length === 0, `페이지 오류 없음 ${JSON.stringify(errors)}`);
} finally {
  await chrome.close();
  await safari.close();
}
