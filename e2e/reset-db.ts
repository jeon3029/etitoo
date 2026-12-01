// E2E용 DB를 비우고 마이그레이션 + 관리자 계정 2개(일반, 잠금 테스트용)를 만든다.
// 서버가 DB 파일을 연 뒤에 지우면 안 되므로 webServer 명령에서 서버보다 먼저 실행한다.
import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import { ADMIN, E2E_STATE, LOCK_ADMIN } from "./fixtures.ts";

rmSync(E2E_STATE, { recursive: true, force: true });
execFileSync(
  "npx",
  ["wrangler", "d1", "migrations", "apply", "DB", "--local", "--persist-to", E2E_STATE],
  { stdio: "ignore", env: { ...process.env, CI: "1" } },
);
for (const admin of [ADMIN, LOCK_ADMIN]) {
  execFileSync(
    "node",
    ["scripts/admin-create.ts", "--email", admin.email, "--persist-to", E2E_STATE],
    {
      stdio: "ignore",
      env: { ...process.env, ADMIN_PASSWORD: admin.password },
    },
  );
}
console.log("e2e DB ready");
