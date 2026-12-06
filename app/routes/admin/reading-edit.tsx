import { useState } from "react";
import { data, Form, Link, redirect, useSearchParams } from "react-router";
import { QrPanel } from "~/components/admin/QrPanel";
import { ReadingEditor, hintForTypeChange } from "~/components/admin/ReadingEditor";
import {
  Button,
  Card,
  Field,
  Select,
  StatusBadge,
  TextInput,
  formatDateTime,
} from "~/components/admin/ui";
import { DEFAULT_KEY_HINTS, KEY_TYPE_LABELS, KEY_TYPES, type KeyType } from "~/lib/key";
import { isLocked } from "~/lib/lockout";
import { expiresAtToDateInput, parseKeyInput, parseReadingFields } from "~/lib/reading-form";
import { recentAccessLogs } from "~/server/access-log.server";
import { requireAdmin } from "~/server/admin-auth.server";
import { getDb } from "~/server/db.server";
import { assertSameOrigin } from "~/server/http.server";
import {
  KeyValidationError,
  changeReadingKey,
  findReadingById,
  readKeyForAdmin,
  reissueSlug,
  softDeleteReading,
  unlockReading,
  updateReading,
} from "~/server/readings.server";
import type { Route } from "./+types/reading-edit";

export const meta: Route.MetaFunction = ({ data }) => [
  { title: `${data?.reading.customerName ?? "풀이"} · etitoo 관리자` },
];

const EVENT_LABELS = {
  unlock_ok: "키 입력 성공",
  unlock_fail: "키 입력 실패",
  locked: "잠김",
  view: "열람",
} as const;

export async function loader(args: Route.LoaderArgs) {
  await requireAdmin(args);
  const { env } = args.context.cloudflare;
  const db = getDb(env.DB);
  const reading = await findReadingById(db, args.params.id);
  if (!reading) throw data(null, { status: 404 });
  // 키 해시와 암호문은 관리자 화면에도 내보내지 않는다. 표시용 키는 서버에서 풀어 관리자에게만 준다
  const { keyHash: _hash, keyEncrypted: _enc, ...safe } = reading;
  return {
    reading: { ...safe, locked: isLocked(reading.lockedUntil, new Date()) },
    keyPlain: await readKeyForAdmin(reading, env.SESSION_SECRET),
    logs: await recentAccessLogs(db, reading.id),
    siteUrl: env.SITE_URL,
  };
}

export async function action(args: Route.ActionArgs) {
  await requireAdmin(args);
  assertSameOrigin(args.request);
  const db = getDb(args.context.cloudflare.env.DB);
  const id = args.params.id;
  if (!(await findReadingById(db, id))) throw data(null, { status: 404 });
  const form = await args.request.formData();
  const now = new Date();

  switch (String(form.get("intent"))) {
    case "save": {
      const parsed = parseReadingFields(form);
      if (!parsed.ok) return data({ intent: "save", errors: parsed.errors }, { status: 400 });
      await updateReading(db, id, parsed.fields, now);
      return { intent: "save", notice: "저장했습니다." };
    }
    case "change_key": {
      const key = parseKeyInput(form);
      if (!key.ok) return data({ intent: "change_key", keyError: key.error }, { status: 400 });
      try {
        await changeReadingKey(
          db,
          id,
          { ...key, keyHint: key.keyHint || DEFAULT_KEY_HINTS[key.keyType] },
          now,
          args.context.cloudflare.env.SESSION_SECRET,
        );
      } catch (e) {
        if (e instanceof KeyValidationError) {
          return data({ intent: "change_key", keyError: e.message }, { status: 400 });
        }
        throw e;
      }
      return {
        intent: "change_key",
        notice: "접속 키를 바꿨습니다. 기존 기기에서도 새 키를 입력해야 합니다.",
      };
    }
    case "reissue": {
      await reissueSlug(db, id, now);
      return { intent: "reissue", notice: "새 링크를 만들었습니다. 새 QR을 내려받아 주세요." };
    }
    case "unlock": {
      await unlockReading(db, id, now);
      return { intent: "unlock", notice: "잠금을 해제했습니다." };
    }
    case "delete": {
      await softDeleteReading(db, id, now);
      return redirect("/admin");
    }
    default:
      throw data(null, { status: 400 });
  }
}

function confirmSubmit(message: string) {
  return (e: React.FormEvent) => {
    if (!window.confirm(message)) e.preventDefault();
  };
}

export default function EditReading({ loaderData, actionData }: Route.ComponentProps) {
  const { reading, logs, siteUrl, keyPlain } = loaderData;
  const [searchParams] = useSearchParams();
  const notice =
    actionData && "notice" in actionData
      ? actionData.notice
      : searchParams.get("created")
        ? "저장했습니다. 오른쪽에서 QR을 내려받으세요."
        : null;

  const aside = (
    <>
      <Card title="QR 코드 · 링크">
        <QrPanel siteUrl={siteUrl} slug={reading.slug} customerName={reading.customerName} />
        {reading.status !== "published" && (
          <p className="mt-2 text-xs text-amber-700">
            발행 상태가 아니면 고객이 링크를 열 수 없습니다.
          </p>
        )}
        <Link
          to={`/admin/readings/${reading.id}/preview`}
          target="_blank"
          className="mt-3 block rounded-md border border-line py-2 text-center text-sm font-medium hover:bg-stone-50"
        >
          고객 화면 미리보기 ↗
        </Link>
      </Card>

      <KeyChangeCard
        keyType={reading.keyType}
        keyHint={reading.keyHint}
        keyPlain={keyPlain}
        error={actionData && "keyError" in actionData ? actionData.keyError : undefined}
      />

      <Card title="관리">
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          <dt className="text-muted">상태</dt>
          <dd>
            <StatusBadge status={reading.status} />
          </dd>
          <dt className="text-muted">열람 수</dt>
          <dd>{reading.viewCount}</dd>
          <dt className="text-muted">마지막 열람</dt>
          <dd>{formatDateTime(reading.lastViewedAt)}</dd>
          <dt className="text-muted">잠금</dt>
          <dd>
            {reading.locked ? (
              <span className="text-red-700">잠김 ({formatDateTime(reading.lockedUntil)}까지)</span>
            ) : (
              `연속 실패 ${reading.failedCount}회`
            )}
          </dd>
        </dl>
        <div className="mt-3 flex flex-wrap gap-2">
          <Form method="post">
            <input type="hidden" name="intent" value="unlock" />
            <Button type="submit" disabled={!reading.locked && reading.failedCount === 0}>
              잠금 해제
            </Button>
          </Form>
          <Form
            method="post"
            onSubmit={confirmSubmit(
              "이미 인쇄된 QR은 더 이상 열리지 않습니다. 새 링크를 만들까요?",
            )}
          >
            <input type="hidden" name="intent" value="reissue" />
            <Button type="submit">링크 재발급</Button>
          </Form>
          <Form
            method="post"
            onSubmit={confirmSubmit("이 풀이를 삭제할까요? 고객은 더 이상 열 수 없습니다.")}
          >
            <input type="hidden" name="intent" value="delete" />
            <Button type="submit" variant="danger">
              삭제
            </Button>
          </Form>
        </div>
      </Card>

      <Card title={`열람 기록 (최근 ${logs.length}건)`}>
        {logs.length === 0 ? (
          <p className="text-sm text-muted">기록이 없습니다.</p>
        ) : (
          <ul className="max-h-60 space-y-1 overflow-y-auto text-sm" data-testid="access-logs">
            {logs.map((l) => (
              <li key={l.id} className="flex justify-between gap-2">
                <span className="tabular-nums text-ink-soft">{formatDateTime(l.createdAt)}</span>
                <span
                  className={l.event === "view" || l.event === "unlock_ok" ? "" : "text-red-700"}
                >
                  {EVENT_LABELS[l.event]}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );

  return (
    <div>
      <div className="mb-4 flex items-center gap-3">
        <Link to="/admin" className="text-sm text-muted">
          ← 목록
        </Link>
        <h1 className="text-xl font-bold">{reading.customerName}</h1>
      </div>
      <ReadingEditor
        key={reading.updatedAt}
        mode="edit"
        initial={{
          customerName: reading.customerName,
          orderNo: reading.orderNo ?? "",
          adminMemo: reading.adminMemo ?? "",
          title: reading.title,
          contentMd: reading.contentMd,
          keyHint: reading.keyHint,
          status: reading.status,
          expiresDate: expiresAtToDateInput(reading.expiresAt),
          keyType: reading.keyType,
        }}
        errors={actionData && "errors" in actionData ? actionData.errors : undefined}
        notice={notice}
        aside={aside}
      />
    </div>
  );
}

function KeyChangeCard({
  keyType,
  keyHint,
  keyPlain,
  error,
}: {
  keyType: KeyType;
  keyHint: string;
  keyPlain: string | null;
  error?: string;
}) {
  const [open, setOpen] = useState(Boolean(error));
  const [shown, setShown] = useState(false);
  const [type, setType] = useState<KeyType>(keyType);
  const [hint, setHint] = useState(keyHint);
  return (
    <Card title="접속 키">
      <p className="text-sm">
        {KEY_TYPE_LABELS[keyType]} · <span className="font-medium text-emerald-800">설정됨</span>
      </p>
      {keyPlain !== null ? (
        <div className="mt-2 flex items-center gap-2">
          <code
            className="rounded bg-stone-100 px-2 py-1 text-sm tracking-wide"
            data-testid="key-plain"
          >
            {shown ? keyPlain : "•".repeat(Math.min(keyPlain.length, 12))}
          </code>
          <Button variant="ghost" onClick={() => setShown(!shown)}>
            {shown ? "숨기기" : "보기"}
          </Button>
        </div>
      ) : (
        <p className="mt-2 text-xs text-muted">
          이전에 설정한 키라 여기서 볼 수 없습니다. [키 변경]으로 다시 정하면 보입니다.
        </p>
      )}
      {!open ? (
        <Button className="mt-2" onClick={() => setOpen(true)}>
          키 변경
        </Button>
      ) : (
        <Form
          method="post"
          className="mt-3 space-y-2"
          onSubmit={confirmSubmit(
            "키를 바꾸면 이미 열어 본 기기에서도 새 키를 입력해야 합니다. 바꿀까요?",
          )}
        >
          <input type="hidden" name="intent" value="change_key" />
          <Field label="키 종류">
            <Select
              name="keyType"
              value={type}
              onChange={(e) => {
                const next = e.target.value as KeyType;
                setType(next);
                const h = hintForTypeChange(hint, next);
                if (h) setHint(h);
              }}
            >
              {KEY_TYPES.map((t) => (
                <option key={t} value={t}>
                  {KEY_TYPE_LABELS[t]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="새 키 값">
            <TextInput
              name="keyValue"
              autoComplete="off"
              inputMode={type === "birthdate" ? "numeric" : "text"}
              required
            />
          </Field>
          <Field label="안내 문구">
            <TextInput name="keyHint" value={hint} onChange={(e) => setHint(e.target.value)} />
          </Field>
          {error && <p className="text-sm text-red-700">{error}</p>}
          <div className="flex gap-2">
            <Button type="submit" variant="primary">
              새 키 저장
            </Button>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              취소
            </Button>
          </div>
        </Form>
      )}
    </Card>
  );
}
