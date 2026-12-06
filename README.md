# etitoo

사주 팔찌 동봉물의 QR로 들어와 접속 키를 입력하면, 고객이 자신의 사주풀이를 휴대폰 웹 화면으로 보는 서비스.

- 고객 화면: `/r/{slug}` (slug는 추측할 수 없는 무작위 10자. **출시 후 경로와 도메인을 바꾸지 않는다**)
- 공용 QR: `/r` (모든 고객이 같은 QR. 자기 접속 키만 입력하면 자기 풀이로 이동)
- 관리자: `/admin` (풀이 등록·수정, QR 내려받기)
- 요구사항: `docs/spec.md` (사업자 AI 작업 지시서 v1. 사업자 문서라 저장소에 넣지 않고 로컬에만 둔다)
- 본문 작성 형식: [`docs/format.md`](docs/format.md)
- 지시서 대비 변경 기록: [`docs/spec-changes.md`](docs/spec-changes.md)

## 스택

Cloudflare Workers · React Router v7 (framework mode, SSR) · TypeScript · Vite (`@cloudflare/vite-plugin`) · Tailwind CSS v4 · D1 + Drizzle ORM · Vitest (`@cloudflare/vitest-plugin`) · Playwright

## 로컬 실행

```sh
npm install
cp .dev.vars.example .dev.vars      # SESSION_SECRET(32바이트 이상), IP_HASH_SALT 채우기. SITE_URL은 로컬 주소
                                    # 예: openssl rand -base64 48
npm run db:migrate:local            # 로컬 D1에 마이그레이션 적용
npm run admin:create -- --email you@example.com   # 관리자 계정 (비밀번호는 실행 중 입력)
npm run dev                         # http://localhost:5173
```

## 마이그레이션

스키마는 `app/server/schema.ts`(Drizzle)가 기준이다.

```sh
npm run db:generate                 # 스키마 변경 → migrations/에 SQL 생성
npm run db:migrate:local            # 로컬 적용
npm run db:migrate:remote           # 운영 적용
```

## 관리자 계정

회원가입 화면은 없다. 스크립트로만 만든다. 같은 이메일이면 비밀번호를 바꾸고 잠금을 푼다.

```sh
npm run admin:create -- --email you@example.com            # 로컬 D1
npm run admin:create -- --email you@example.com --remote   # 운영 D1
```

## 테스트

```sh
npm test            # 단위 + D1 통합 테스트 (Workers 런타임에서 실행)
npm run test:e2e    # Playwright E2E (운영과 같은 빌드를 vite preview로 띄우고, DB는 .wrangler/e2e-state)
npm run typecheck
npm run lint
```

처음 E2E를 돌릴 때는 `npx playwright install chromium`이 필요하다.

## 배포

개발용 주소: https://etitoo.jeon3029-1df.workers.dev (2026-12-01 배포, 지시서 14-1 임시값).
**운영 도메인이 정해지기 전에는 실제 고객용 QR을 인쇄하지 않는다.** QR에 이 주소가 영구히 들어간다.

처음 한 번 (2026-12-01에 완료):

```sh
npx wrangler d1 create etitoo                    # database_id를 wrangler.jsonc에 넣음
npm run db:migrate:remote
npm run deploy
npx wrangler secret put SESSION_SECRET           # 32바이트 이상 무작위 (openssl rand -base64 48)
npx wrangler secret put IP_HASH_SALT
npm run admin:create -- --email <이메일> --remote
```

이후 배포:

```sh
npm run db:migrate:remote                        # 새 마이그레이션이 있을 때
npm run deploy
SMOKE_BASE=<주소> SMOKE_EMAIL=<관리자> SMOKE_PASSWORD=<비밀번호> npm run smoke:prod
```

`smoke:prod`는 운영 주소에서 풀이 등록 → QR 해독 → 휴대폰(WebKit·Chrome 에뮬레이션)으로 열기 → 키 입력 → 열람 → 삭제까지 한 번에 확인한다.

운영 도메인으로 바꿀 때: Cloudflare에서 Worker에 커스텀 도메인 연결 → `wrangler.jsonc`의 `vars.SITE_URL` 변경 → 배포 → `smoke:prod`.

**요금제:** 고객 키 확인 요청의 CPU 사용량은 [`docs/spec-changes.md`](docs/spec-changes.md)의 2026-12-06 항목 참고. Workers 무료 플랜 한도는 요청당 CPU 10ms이며, 넘는 요청이 계속되면 1102 오류가 날 수 있다. 대시보드에서 1102가 보이면 유료 플랜($5)으로 바꾼다.

Cron(매일 03:00 KST)이 90일 지난 열람 기록을 지운다. 백업은 D1 Time Travel(30일) + 월 1회 `wrangler d1 export`.

## 구조

```
app/
  routes/reading.tsx        고객 화면 /r/:slug (접근 불가 / 키 입력 / 풀이)
  routes/admin/*            관리자 화면 (모든 loader·action에서 requireAdmin)
  components/ReadingView    풀이 화면 (고객·미리보기 공용)
  components/reading/       ReadingContent: 본문 렌더러와 특수 블록
  lib/                      순수 로직: 키 정규화, slug, PBKDF2, 잠금 규칙, 서명 토큰
  server/                   D1 접근, 키 검증 흐름, 관리자 인증, 보안 헤더
workers/app.ts              Worker 엔트리: 보안 헤더, 관리자 데이터 요청 1차 차단, Cron
scripts/admin-create.ts     관리자 계정 생성
```
