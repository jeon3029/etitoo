import { data, Form } from "react-router";
import { FormatHelp } from "~/components/admin/FormatHelp";
import { Button, Card, Field, TextArea, TextInput } from "~/components/admin/ui";
import { MAX_CONTENT_LENGTH, MIN_PASSWORD_LENGTH } from "~/lib/reading-form";
import { changePassword, requireAdmin } from "~/server/admin-auth.server";
import { getDb } from "~/server/db.server";
import { assertSameOrigin } from "~/server/http.server";
import { DEFAULT_TEMPLATE_KEY, getSetting, setSetting } from "~/server/settings.server";
import type { Route } from "./+types/settings";

export const meta: Route.MetaFunction = () => [{ title: "설정 · etitoo 관리자" }];

export async function loader(args: Route.LoaderArgs) {
  await requireAdmin(args);
  return {
    template: await getSetting(getDb(args.context.cloudflare.env.DB), DEFAULT_TEMPLATE_KEY),
  };
}

export async function action(args: Route.ActionArgs) {
  const admin = await requireAdmin(args);
  assertSameOrigin(args.request);
  const db = getDb(args.context.cloudflare.env.DB);
  const form = await args.request.formData();
  if (form.get("intent") === "template") {
    const template = String(form.get("template") ?? "")
      .replace(/\r\n/g, "\n")
      .slice(0, MAX_CONTENT_LENGTH);
    await setSetting(db, DEFAULT_TEMPLATE_KEY, template, new Date());
    return { intent: "template", message: "기본 템플릿을 저장했습니다." };
  }
  if (form.get("intent") === "password") {
    const next = String(form.get("next") ?? "");
    if (next !== String(form.get("confirm") ?? "")) {
      return data({ intent: "password", error: "새 비밀번호가 서로 다릅니다." }, { status: 400 });
    }
    const result = await changePassword(db, admin.id, String(form.get("current") ?? ""), next);
    if (!result.ok) return data({ intent: "password", error: result.error }, { status: 400 });
    return { intent: "password", message: "비밀번호를 바꿨습니다." };
  }
  throw data(null, { status: 400 });
}

export default function Settings({ loaderData, actionData }: Route.ComponentProps) {
  const msg = (intent: string) =>
    actionData?.intent === intent ? (
      "error" in actionData ? (
        <p className="text-sm text-red-700">{actionData.error}</p>
      ) : (
        <p className="text-sm text-emerald-800">{actionData.message}</p>
      )
    ) : null;

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-xl font-bold">설정</h1>
      <Card title="기본 풀이 템플릿">
        <p className="mb-2 text-sm text-muted">
          새 풀이를 만들 때 본문에 미리 채워 넣을 틀입니다. 비워 두면 빈 본문으로 시작합니다.
        </p>
        <Form method="post" className="space-y-3">
          <input type="hidden" name="intent" value="template" />
          <TextArea
            name="template"
            defaultValue={loaderData.template}
            rows={16}
            className="font-mono text-[13px] leading-6"
          />
          <FormatHelp />
          <div className="flex items-center gap-3">
            <Button type="submit" variant="primary">
              템플릿 저장
            </Button>
            {msg("template")}
          </div>
        </Form>
      </Card>

      <Card title="내 비밀번호 변경">
        <Form method="post" className="grid max-w-sm gap-3">
          <input type="hidden" name="intent" value="password" />
          <Field label="현재 비밀번호">
            <TextInput type="password" name="current" autoComplete="current-password" required />
          </Field>
          <Field label="새 비밀번호" hint={`${MIN_PASSWORD_LENGTH}자 이상`}>
            <TextInput
              type="password"
              name="next"
              autoComplete="new-password"
              minLength={MIN_PASSWORD_LENGTH}
              required
            />
          </Field>
          <Field label="새 비밀번호 확인">
            <TextInput type="password" name="confirm" autoComplete="new-password" required />
          </Field>
          <div className="flex items-center gap-3">
            <Button type="submit" variant="primary">
              비밀번호 변경
            </Button>
            {msg("password")}
          </div>
        </Form>
      </Card>
    </div>
  );
}
