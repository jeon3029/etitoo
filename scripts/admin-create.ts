// 관리자 계정 생성 (회원가입 화면은 없다).
//   npm run admin:create -- --email you@example.com            로컬 D1
//   npm run admin:create -- --email you@example.com --remote   운영 D1
// 비밀번호는 실행 중에 입력받는다. 같은 이메일이 있으면 비밀번호를 바꾸고 잠금을 푼다.
// 자동화(E2E)용으로만 ADMIN_PASSWORD 환경 변수를 받는다.

import { execFileSync } from "node:child_process";
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";
import { hashSecret } from "../app/lib/crypto.ts";

const MIN_PASSWORD_LENGTH = 10;

const { values } = parseArgs({
  options: {
    email: { type: "string" },
    remote: { type: "boolean", default: false },
    "persist-to": { type: "string" },
  },
});

const email = (values.email ?? "").trim().toLowerCase();
if (!/^[^\s@'"]+@[^\s@'"]+\.[^\s@'"]+$/.test(email)) {
  console.error("사용법: npm run admin:create -- --email <이메일> [--remote]");
  process.exit(1);
}

function promptHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const internal = rl as unknown as {
      _writeToOutput: (s: string) => void;
      output: NodeJS.WriteStream;
    };
    let asked = false;
    internal._writeToOutput = (s: string) => {
      if (!asked) {
        internal.output.write(s);
        asked = true;
      }
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    });
  });
}

async function readPassword(): Promise<string> {
  if (process.env.ADMIN_PASSWORD) return process.env.ADMIN_PASSWORD;
  const first = await promptHidden("비밀번호: ");
  const second = await promptHidden("비밀번호 확인: ");
  if (first !== second) {
    console.error("두 비밀번호가 다릅니다.");
    process.exit(1);
  }
  return first;
}

const password = await readPassword();
if (password.length < MIN_PASSWORD_LENGTH) {
  console.error(`비밀번호는 ${MIN_PASSWORD_LENGTH}자 이상이어야 합니다.`);
  process.exit(1);
}

const hash = await hashSecret(password);
const now = new Date().toISOString();
const sql =
  `INSERT INTO admin_users (id, email, password_hash, failed_count, created_at) ` +
  `VALUES ('${crypto.randomUUID()}', '${email}', '${hash}', 0, '${now}') ` +
  `ON CONFLICT(email) DO UPDATE SET password_hash = excluded.password_hash, failed_count = 0, locked_until = NULL;`;

const args = [
  "wrangler",
  "d1",
  "execute",
  "DB",
  values.remote ? "--remote" : "--local",
  "--command",
  sql,
];
if (values["persist-to"]) args.push("--persist-to", values["persist-to"]);

console.log(`${values.remote ? "운영" : "로컬"} D1에 관리자 ${email} 계정을 저장합니다.`);
execFileSync("npx", args, { stdio: ["inherit", "ignore", "inherit"] });
console.log("완료");
