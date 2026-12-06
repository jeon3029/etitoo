import { expect, test, type Page } from "@playwright/test";
import {
  birthdate,
  createReading,
  editAction,
  enterKey,
  login,
  newCustomer,
  projectSuffix,
} from "./helpers";

const UNAVAILABLE = "링크를 열 수 없습니다.";

async function expectKeyScreen(page: Page, hidden: string[]) {
  await expect(page.getByRole("button", { name: "확인" })).toBeVisible();
  const html = await page.content();
  for (const text of hidden) expect(html).not.toContain(text);
}

test.describe("고객 화면", () => {
  test.beforeEach(async ({ page }) => login(page));

  test("정상 열람: 키 화면에는 개인정보가 없고, 생년월일 형식이 달라도 열린다", async ({
    page,
    browser,
  }) => {
    const bd = birthdate();
    const r = await createReading(page, {
      customerName: "홍정상",
      key: bd.dashed,
      memo: "관리자비밀메모",
      content: "# 원국\n첫 줄\n둘째 줄\n\n:::roast\n강조 문장\n:::",
    });
    for (const key of [bd.dashed, bd.dotted, bd.compact]) {
      const { context, page: c } = await newCustomer(browser);
      const res = await c.goto(r.path);
      expect(res?.status()).toBe(200);
      await expectKeyScreen(c, ["홍정상", "사주풀이</h1>", "관리자비밀메모"]);
      await expect(c.getByRole("textbox")).toHaveAttribute("inputmode", "numeric");
      await enterKey(c, key);
      await expect(c.getByRole("heading", { level: 1 })).toHaveText("홍정상님의 사주풀이");
      await expect(c.getByText("홍정상님", { exact: true })).toBeVisible();
      // 붙여넣은 줄바꿈 유지
      await expect(c.locator(".reading-content br")).toHaveCount(1);
      await expect(c.locator(".callout-roast")).toContainText("강조 문장");
      // 응답 어디에도 키 해시와 메모가 없다
      const html = await c.content();
      expect(html).not.toContain("관리자비밀메모");
      expect(html).not.toContain("pbkdf2");
      const data = await c.request.get(`${r.path}.data`);
      const body = await data.text();
      expect(body).not.toContain("관리자비밀메모");
      expect(body).not.toContain("pbkdf2");
      await context.close();
    }
  });

  test("이름 키: 홍 길동과 홍길동 모두 열린다", async ({ page, browser }) => {
    const sfx = projectSuffix();
    const r = await createReading(page, {
      customerName: "홍길동",
      keyType: "name",
      key: `홍길동${sfx}`,
    });
    for (const key of [`홍 길동${sfx.toUpperCase()}`, `홍길동${sfx}`]) {
      const { context, page: c } = await newCustomer(browser);
      await c.goto(r.path);
      await expect(c.getByRole("textbox")).toHaveAttribute("inputmode", "text");
      await enterKey(c, key);
      await expect(c.getByRole("heading", { level: 1 })).toHaveText("홍길동님의 사주풀이");
      await context.close();
    }
  });

  test("키 오류 → 5회째 15분 잠금 → 잠긴 동안 맞는 키도 거부 → 관리자 잠금 해제", async ({
    page,
    browser,
  }) => {
    const bd = birthdate();
    // 브라우저 프로젝트끼리 같은 DB를 쓰므로 목록 검색용 이름은 매번 다르게
    const name = `잠금${Date.now().toString(36)}`;
    const r = await createReading(page, { customerName: name, key: bd.compact });
    const { context, page: c } = await newCustomer(browser);
    await c.goto(r.path);
    for (let i = 1; i <= 4; i++) {
      await enterKey(c, "20000101");
      await expect(c.getByRole("alert")).toHaveText(
        `입력하신 정보가 일치하지 않습니다. (남은 시도 ${5 - i}회)`,
      );
    }
    await enterKey(c, "20000101");
    await expect(c.getByRole("alert")).toHaveText(
      "입력 시도가 많아 잠시 잠겼습니다. 약 15분 후 다시 시도해주세요.",
    );
    await enterKey(c, bd.compact);
    await expect(c.getByRole("alert")).toContainText("잠시 잠겼습니다");
    await c.goto(r.path);
    await expect(c.getByRole("alert")).toContainText("잠시 잠겼습니다");

    // 목록과 열람 기록에 표시, 관리자 잠금 해제
    await page.goto(`/admin?q=${name}`);
    await expect(page.getByRole("row").filter({ hasText: name })).toContainText("잠김");
    await page.goto(`/admin/readings/${r.id}`);
    await expect(page.getByTestId("access-logs")).toContainText("잠김");
    await expect(page.getByTestId("access-logs")).toContainText("키 입력 실패");
    await page.getByRole("button", { name: "잠금 해제" }).click();
    await expect(page.getByRole("status")).toContainText("잠금을 해제했습니다");

    await enterKey(c, bd.compact);
    await expect(c.getByRole("heading", { level: 1 })).toHaveText(`${name}님의 사주풀이`);
    await context.close();
  });

  test("재방문은 키 없이 열리고, 키를 바꾸면 다시 입력해야 한다", async ({ page, browser }) => {
    const bd = birthdate();
    const r = await createReading(page, { customerName: "재방문", key: bd.compact });
    const { context, page: c } = await newCustomer(browser);
    await c.goto(r.path);
    await enterKey(c, bd.compact);
    await expect(c.getByRole("heading", { level: 1 })).toHaveText("재방문님의 사주풀이");

    const again = await context.newPage();
    await again.goto(r.path);
    await expect(again.getByRole("heading", { level: 1 })).toHaveText("재방문님의 사주풀이");
    const cookie = (await context.cookies()).find((k) => k.name === `r_${r.slug}`)!;
    expect(cookie.httpOnly).toBe(true);
    expect(cookie.secure).toBe(true);
    expect(cookie.sameSite).toBe("Lax");
    expect(cookie.path).toBe("/r");
    expect(cookie.expires - Date.now() / 1000).toBeGreaterThan(29 * 86400);

    // 키 변경
    await page.goto(`/admin/readings/${r.id}`);
    await page.getByRole("button", { name: "키 변경" }).click();
    await page.getByLabel("키 종류").last().selectOption("custom");
    await page.getByLabel("새 키 값").fill(`Lucky 7${projectSuffix()}`);
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "새 키 저장" }).click();
    await expect(page.getByRole("status")).toContainText("접속 키를 바꿨습니다");

    await again.reload();
    await expectKeyScreen(again, ["재방문"]);
    await enterKey(again, bd.compact);
    await expect(again.getByRole("alert")).toContainText("일치하지 않습니다");
    await enterKey(again, `lucky7${projectSuffix()}`);
    await expect(again.getByRole("heading", { level: 1 })).toHaveText("재방문님의 사주풀이");
    await context.close();
  });

  test("링크를 재발급하면 예전 링크는 열리지 않는다", async ({ page, browser }) => {
    const bd = birthdate();
    const r = await createReading(page, { customerName: "재발급", key: bd.compact });
    const { context, page: c } = await newCustomer(browser);
    await c.goto(r.path);
    await enterKey(c, bd.compact);
    await expect(c.getByRole("heading", { level: 1 })).toBeVisible();

    await editAction(page, r.id, "링크 재발급");
    await expect(page.getByRole("status")).toContainText("새 링크를 만들었습니다");
    await expect(page.getByTestId("reading-url")).not.toHaveText(new RegExp(`${r.path}$`));
    const newUrl = (await page.getByTestId("reading-url").textContent())!;
    const newPath = `/r/${newUrl.split("/r/")[1]}`;
    expect(newPath).not.toBe(r.path);

    const old = await c.goto(r.path);
    expect(old?.status()).toBe(404);
    await expect(c.getByText(UNAVAILABLE)).toBeVisible();
    await c.goto(newPath);
    await expectKeyScreen(c, ["재발급"]);
    await context.close();
  });

  test("A 고객의 쿠키로 B 고객의 링크를 열 수 없다", async ({ page, browser }) => {
    const a = await createReading(page, { customerName: "고객에이", key: birthdate("a").compact });
    const b = await createReading(page, { customerName: "고객비", key: birthdate("b").compact });
    const { context, page: c } = await newCustomer(browser);
    await c.goto(a.path);
    await enterKey(c, birthdate("a").compact);
    await expect(c.getByRole("heading", { level: 1 })).toHaveText("고객에이님의 사주풀이");

    // A의 쿠키 값을 B 이름으로 복사해도 열리지 않는다
    const cookieA = (await context.cookies()).find((k) => k.name === `r_${a.slug}`)!;
    await context.addCookies([{ ...cookieA, name: `r_${b.slug}` }]);
    await c.goto(b.path);
    await expectKeyScreen(c, ["고객비", "고객에이"]);
    await context.close();
  });

  test("임시저장·비공개·삭제·만료·없는 링크는 모두 같은 화면 (404)", async ({ page, browser }) => {
    const draft = await createReading(page, {
      customerName: "임시",
      key: birthdate("draft").compact,
      status: "draft",
    });
    const hidden = await createReading(page, {
      customerName: "비공개",
      key: birthdate("hidden").compact,
      status: "hidden",
    });
    const expired = await createReading(page, {
      customerName: "만료",
      key: birthdate("expired").compact,
      expires: "2020-01-01",
    });
    const deleted = await createReading(page, {
      customerName: "삭제",
      key: birthdate("deleted").compact,
    });
    await editAction(page, deleted.id, "삭제");
    await expect(page).toHaveURL(/\/admin$/);

    const { context, page: c } = await newCustomer(browser);
    const bodies: string[] = [];
    for (const path of [
      draft.path,
      hidden.path,
      expired.path,
      deleted.path,
      "/r/AAAAAAAAAA",
      "/r/short",
    ]) {
      const res = await c.goto(path);
      expect(res?.status(), path).toBe(404);
      await expect(c.getByText(UNAVAILABLE)).toBeVisible();
      bodies.push((await c.locator("main").innerText()).trim());
    }
    expect(new Set(bodies).size).toBe(1);
    await context.close();
  });

  test("검색 노출 차단과 보안 헤더", async ({ page, request }) => {
    const bd = birthdate();
    const r = await createReading(page, { customerName: "헤더", key: bd.compact });
    for (const path of [r.path, "/r/AAAAAAAAAA", "/admin/login"]) {
      const res = await request.get(path);
      const h = res.headers();
      expect(h["x-robots-tag"], path).toBe("noindex, nofollow");
      expect(h["cache-control"], path).toBe("private, no-store");
      expect(h["referrer-policy"], path).toBe("no-referrer");
      expect(h["x-content-type-options"], path).toBe("nosniff");
      expect(h["content-security-policy"], path).toContain("frame-ancestors 'none'");
    }
    const robots = await (await request.get("/robots.txt")).text();
    expect(robots).toMatch(/^Disallow: \/r$/m);
    expect(robots).toContain("Disallow: /admin");
  });

  test("375px에서 가로 스크롤이 없고 본문 글자가 17px 이상, 콘솔 오류 없음", async ({
    page,
    browser,
  }) => {
    const bd = birthdate();
    const longTable =
      "| 구분 | 시주 | 일주 | 월주 | 년주 |\n|---|---|---|---|---|\n| 천간 | 壬 정인 | 乙 일간 | 丁 식신 | 甲 겁재 |";
    const r = await createReading(page, {
      customerName: "모바일",
      key: bd.compact,
      content: `::eyebrow[SAJU ANALYSIS / 01]\n# 원국 해부\n\n\`\`\`pillars\n時 壬午 임오\n日 乙巳 을사\n月 丁丑 정축\n年 甲戌 갑술\n\`\`\`\n\n${longTable}\n\n아주긴단어가들어간문장아주긴단어가들어간문장아주긴단어가들어간문장아주긴단어가들어간문장\n\n\`\`\`bracelet\n그린 아벤츄린 | 목 | 17 | 성장\n아쿠아마린 | 수 | 11 | 회복\n\`\`\``,
    });
    const { context, page: c } = await newCustomer(browser);
    const errors: string[] = [];
    c.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    c.on("pageerror", (e) => errors.push(e.message));
    await c.goto(r.path);
    await enterKey(c, bd.compact);
    await expect(c.locator(".pillar")).toHaveCount(4);
    await expect(c.locator(".bracelet circle")).toHaveCount(28);
    const overflow = await c.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    const fontSize = await c
      .locator(".reading-content")
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(fontSize).toBeGreaterThanOrEqual(17);
    expect(errors).toEqual([]);
    await context.close();
  });
});

test.describe("공용 QR (/r)", () => {
  test.beforeEach(async ({ page }) => login(page));

  test("키만 넣으면 자기 풀이로 이동하고, 다시 들어오면 바로 열린다", async ({ page, browser }) => {
    const mine = birthdate("mine");
    const other = birthdate("other");
    const r = await createReading(page, { customerName: "공용본인", key: mine.dashed });
    await createReading(page, { customerName: "공용타인", key: other.dashed });

    const { context, page: c } = await newCustomer(browser);
    const res = await c.goto("/r");
    expect(res?.status()).toBe(200);
    await expectKeyScreen(c, ["공용본인", "공용타인"]);

    await enterKey(c, "19000101");
    await expect(c.getByRole("alert")).toContainText("일치하지 않습니다");
    await enterKey(c, mine.dotted);
    await expect(c).toHaveURL(new RegExp(`${r.path}$`));
    await expect(c.getByRole("heading", { level: 1 })).toHaveText("공용본인님의 사주풀이");

    // 같은 기기로 공용 QR에 다시 들어오면 키 없이 자기 풀이로
    const again = await context.newPage();
    await again.goto("/r");
    await expect(again).toHaveURL(new RegExp(`${r.path}$`));
    await expect(again.getByRole("heading", { level: 1 })).toHaveText("공용본인님의 사주풀이");
    await context.close();
  });

  test("이름 키와 비공개 풀이", async ({ page, browser }) => {
    const sfx = projectSuffix();
    await createReading(page, {
      customerName: "공용이름",
      keyType: "name",
      key: `공용 이름${sfx}`,
    });
    const hiddenKey = birthdate("hidden");
    await createReading(page, {
      customerName: "공용비공개",
      key: hiddenKey.compact,
      status: "hidden",
    });

    const { context, page: c } = await newCustomer(browser);
    await c.goto("/r");
    await enterKey(c, hiddenKey.compact);
    await expect(c.getByRole("alert")).toContainText("일치하지 않습니다");
    await enterKey(c, `공용이름${sfx.toUpperCase()}`);
    await expect(c.getByRole("heading", { level: 1 })).toHaveText("공용이름님의 사주풀이");
    await context.close();
  });
});
