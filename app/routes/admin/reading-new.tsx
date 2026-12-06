import { data, redirect } from "react-router";
import { ReadingEditor } from "~/components/admin/ReadingEditor";
import { DEFAULT_KEY_HINTS } from "~/lib/key";
import { parseKeyInput, parseReadingFields } from "~/lib/reading-form";
import { requireAdmin } from "~/server/admin-auth.server";
import { getDb } from "~/server/db.server";
import { assertSameOrigin } from "~/server/http.server";
import { KeyValidationError, createReading } from "~/server/readings.server";
import { DEFAULT_TEMPLATE_KEY, getSetting } from "~/server/settings.server";
import type { Route } from "./+types/reading-new";

export const meta: Route.MetaFunction = () => [{ title: "새 풀이 · etitoo 관리자" }];

export async function loader(args: Route.LoaderArgs) {
  await requireAdmin(args);
  return {
    template: await getSetting(getDb(args.context.cloudflare.env.DB), DEFAULT_TEMPLATE_KEY),
  };
}

export async function action(args: Route.ActionArgs) {
  await requireAdmin(args);
  assertSameOrigin(args.request);
  const form = await args.request.formData();
  const parsed = parseReadingFields(form);
  const key = parseKeyInput(form);
  if (!parsed.ok || !key.ok) {
    return data(
      { errors: parsed.ok ? {} : parsed.errors, keyError: key.ok ? undefined : key.error },
      { status: 400 },
    );
  }
  try {
    const reading = await createReading(
      getDb(args.context.cloudflare.env.DB),
      { ...parsed.fields, keyHint: parsed.fields.keyHint || DEFAULT_KEY_HINTS[key.keyType] },
      key,
      new Date(),
      args.context.cloudflare.env.SESSION_SECRET,
    );
    return redirect(`/admin/readings/${reading.id}?created=1`);
  } catch (e) {
    if (e instanceof KeyValidationError)
      return data({ errors: {}, keyError: e.message }, { status: 400 });
    throw e;
  }
}

export default function NewReading({ loaderData, actionData }: Route.ComponentProps) {
  return (
    <div>
      <h1 className="mb-4 text-xl font-bold">새 풀이</h1>
      <ReadingEditor
        mode="new"
        initial={{
          customerName: "",
          orderNo: "",
          adminMemo: "",
          title: "",
          contentMd: loaderData.template,
          keyHint: DEFAULT_KEY_HINTS.birthdate,
          status: "published",
          expiresDate: "",
          keyType: "birthdate",
        }}
        errors={actionData?.errors}
        keyError={actionData?.keyError}
      />
    </div>
  );
}
