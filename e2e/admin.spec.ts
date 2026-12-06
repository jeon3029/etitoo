import { expect, test } from "@playwright/test";
import jsQR from "jsqr";
import { readFileSync } from "node:fs";
import { PNG } from "pngjs";
import { LOCK_ADMIN } from "./fixtures";
import { birthdate, createReading, login } from "./helpers";

test.describe("관리자 접근 제한", () => {
  test("로그인하지 않으면 모든 /admin 페이지가 로그인 화면으로 간다", async ({ page }) => {
    for (const path of [
      "/admin",
      "/admin/readings/new",
      "/admin/settings",
      "/admin/readings/x",
      "/admin/readings/x/preview",
    ]) {
      await page.goto(path);
      await expect(page, path).toHaveURL(/\/admin\/login$/);
    }
  });

  test("데이터 요청과 action 직접 호출은 401", async ({ request, baseURL }) => {
    for (const path of [
      "/admin.data",
      "/admin/settings.data",
      "/admin/readings/new.data",
      "/admin/readings/x.data",
    ]) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(401);
    }
    const origin = { Origin: baseURL! };
    for (const path of ["/admin/readings/new", "/admin/settings", "/admin/readings/x"]) {
      const res = await request.post(path, {
        form: { intent: "save", customerName: "x" },
        headers: origin,
        maxRedirects: 0,
      });
      expect(res.status(), `POST ${path}`).toBe(401);
      const data = await request.post(`${path}.data`, {
        form: { intent: "delete" },
        headers: origin,
        maxRedirects: 0,
      });
      expect(data.status(), `POST ${path}.data`).toBe(401);
    }
  });

  test("비밀번호를 5회 틀리면 잠기고, 실패 메시지는 항상 같다", async ({ page }) => {
    await page.goto("/admin/login");
    for (let i = 0; i < 5; i++) {
      await page.getByPlaceholder("이메일").fill(LOCK_ADMIN.email);
      await page.getByPlaceholder("비밀번호").fill("wrong-password");
      await page.getByRole("button", { name: "로그인" }).click();
      await expect(page.getByRole("alert")).toHaveText("이메일 또는 비밀번호가 올바르지 않습니다.");
    }
    await page.getByPlaceholder("이메일").fill(LOCK_ADMIN.email);
    await page.getByPlaceholder("비밀번호").fill(LOCK_ADMIN.password);
    await page.getByRole("button", { name: "로그인" }).click();
    await expect(page.getByRole("alert")).toHaveText("이메일 또는 비밀번호가 올바르지 않습니다.");
    await expect(page).toHaveURL(/\/admin\/login$/);
  });

  test("Origin이 다르거나 없는 POST는 거부 (CSRF)", async ({ request }) => {
    // 다른 Origin은 React Router가 먼저 400으로 막고, Origin이 없으면 우리 검사가 403으로 막는다
    const form = { email: "e2e-admin@test.local", password: "e2e-password-123" };
    const evil = await request.post("/admin/login", {
      form,
      headers: { Origin: "https://evil.example" },
      maxRedirects: 0,
    });
    expect([400, 403]).toContain(evil.status());
    expect(evil.headers()["set-cookie"]).toBeUndefined();
    const none = await request.post("/admin/login", { form, maxRedirects: 0 });
    expect(none.status()).toBe(403);
    expect(none.headers()["set-cookie"]).toBeUndefined();
  });
});

test.describe("풀이 등록 → 발행 → QR", () => {
  test("등록부터 QR 다운로드까지", async ({ page }) => {
    const started = Date.now();
    await login(page);
    const created = await createReading(page, {
      customerName: "김 QR",
      key: birthdate().dashed,
      orderNo: "QR-001",
      content: "첫 줄\n둘째 줄",
    });
    await expect(page.getByRole("status")).toContainText("저장했습니다");

    // 관리자는 설정한 키를 다시 볼 수 있다 (기본은 가림)
    await expect(page.getByTestId("key-plain")).not.toHaveText(birthdate().dashed);
    await page.getByRole("button", { name: "보기", exact: true }).click();
    await expect(page.getByTestId("key-plain")).toHaveText(birthdate().dashed);

    const [png] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "PNG" }).click(),
    ]);
    expect(png.suggestedFilename()).toBe(`etitoo_김_QR_${created.slug}.png`);
    const image = PNG.sync.read(readFileSync((await png.path())!));
    expect(image.width).toBe(1024);
    expect(image.height).toBe(1024);
    const decoded = jsQR(new Uint8ClampedArray(image.data), image.width, image.height);
    expect(decoded?.data).toMatch(new RegExp(`^https?://[^/]+/r/${created.slug}$`));

    const [svg] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "SVG" }).click(),
    ]);
    expect(svg.suggestedFilename()).toBe(`etitoo_김_QR_${created.slug}.svg`);
    expect(readFileSync((await svg.path())!, "utf8")).toContain("<svg");

    expect(Date.now() - started).toBeLessThan(3 * 60_000);

    // 목록: 검색과 행 정보
    await page.goto("/admin?q=QR-001");
    const row = page.getByRole("row").filter({ hasText: "김 QR" });
    await expect(row).toContainText("발행");
    await expect(row).toContainText("생년월일");
  });

  test("미리보기는 고객 화면과 같은 내용이고 열람 수에 들어가지 않는다", async ({ page }) => {
    await login(page);
    const created = await createReading(page, {
      customerName: "미리보기",
      key: birthdate().compact,
      content: "# 섹션\n미리보기 본문",
    });
    await page.goto(`/admin/readings/${created.id}/preview`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("미리보기님의 사주풀이");
    await expect(page.getByText("미리보기 본문")).toBeVisible();
    await page.goto("/admin?q=미리보기");
    await expect(
      page.getByRole("row").filter({ hasText: "미리보기" }).getByRole("cell").nth(4),
    ).toHaveText("0");
  });

  test("다른 고객과 같은 키는 저장할 수 없다 (공용 QR 구분)", async ({ page }) => {
    await login(page);
    const key = birthdate().compact;
    await createReading(page, { customerName: "중복원본", key });
    await page.goto("/admin/readings/new");
    await page.getByLabel("고객명 (필수)").fill("중복시도");
    await page.getByLabel("키 값").fill(key);
    await page.getByRole("button", { name: "저장하고 QR 받기" }).click();
    await expect(
      page.getByText("다른 고객의 풀이가 같은 키를 쓰고 있습니다", { exact: false }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/readings\/new$/);
  });

  test("저장하지 않고 나가려 하면 경고", async ({ page }) => {
    await login(page);
    await page.goto("/admin/readings/new");
    await page.getByLabel("고객명 (필수)").fill("떠나기");
    let warned = false;
    page.once("dialog", async (d) => {
      warned = d.message().includes("저장하지 않은");
      await d.dismiss();
    });
    await page.getByRole("link", { name: "풀이 목록" }).click();
    await expect.poll(() => warned).toBe(true);
    await expect(page).toHaveURL(/\/admin\/readings\/new$/);
  });

  test("기본 템플릿이 새 풀이에 채워진다", async ({ page }) => {
    await login(page);
    await page.goto("/admin/settings");
    await page.locator('textarea[name="template"]').fill("::eyebrow[TEMPLATE]\n# 템플릿 제목");
    await page.getByRole("button", { name: "템플릿 저장" }).click();
    await expect(page.getByText("기본 템플릿을 저장했습니다.")).toBeVisible();
    await page.goto("/admin/readings/new");
    await expect(page.getByPlaceholder("풀이 원고를 붙여넣으세요.")).toHaveValue(
      "::eyebrow[TEMPLATE]\n# 템플릿 제목",
    );
    await page.goto("/admin/settings");
    await page.locator('textarea[name="template"]').fill("");
    await page.getByRole("button", { name: "템플릿 저장" }).click();
  });
});
