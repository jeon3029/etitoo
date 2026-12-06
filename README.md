# etitoo

사주 팔찌 동봉물의 QR로 들어와 접속 키를 입력하면, 고객이 자신의 사주풀이를 휴대폰 웹 화면으로 보는 서비스.

- 고객 화면: `/r/{slug}` (slug는 추측할 수 없는 무작위 10자. **출시 후 경로와 도메인을 바꾸지 않는다**)
- 공용 QR: `/r` (모든 고객이 같은 QR. 자기 접속 키만 입력하면 자기 풀이로 이동)
- 관리자: `/admin` (풀이 등록·수정, QR 내려받기)
- 요구사항: `docs/spec.md` (사업자 AI 작업 지시서 v1. 사업자 문서라 저장소에 넣지 않고 로컬에만 둔다)
- 본문 작성 형식: [`docs/format.md`](docs/format.md)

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

**요금제:** 고객 키 확인 요청의 CPU 사용량은 아래 "변경 기록"의 2026-12-06 항목 참고. Workers 무료 플랜 한도는 요청당 CPU 10ms이며, 넘는 요청이 계속되면 1102 오류가 날 수 있다. 대시보드에서 1102가 보이면 유료 플랜($5)으로 바꾼다.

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

## 변경 기록

지시서의 [기본값]과 다르게 한 것, 지시서에 없어서 정한 것.

- 2026-12-01: 테스트 패키지를 `@cloudflare/vitest-pool-workers` 대신 `@cloudflare/vitest-plugin`으로 썼다. (이유: 기존 패키지가 이름을 바꾸고 deprecated됨)
- 2026-12-01: React Router는 지시서대로 v7(7.18.7)에 고정했다. 작업 시점 최신은 v8이다. Vite 7, TypeScript 5.9도 같은 이유로 검증된 조합을 골랐다. (이유: TS 7은 typescript-eslint와 React Router가 아직 지원하지 않음)
- 2026-12-01: 9.2 풀이 형식은 사업자 샘플 PDF를 기준으로 정했다. 저장 구조(`content_md` 한 칸)는 그대로 두고, 마크다운에 선택형 블록을 더했다. 자세한 내용과 사업자 확인 항목은 `docs/format.md`.
- 2026-12-01: 포인트 색을 임시값(자주색) 대신 샘플 PDF의 짙은 초록(#1f4a3d) + 테라코타(#a4522e)로 했다. 바탕은 지시서대로 미색. (이유: 사업자가 실제로 쓰는 풀이 디자인)
- 2026-12-01: 웹폰트(Pretendard, Noto Serif KR)를 CDN이 아니라 npm 패키지로 자체 호스팅한다. 유니코드 범위별로 쪼개져 있어 필요한 글자만 내려받는다. (이유: CSP를 `font-src 'self'`로 좁히고, 고객 화면에서 외부 요청을 없앰)
- 2026-12-01: 고객 화면 스타일은 화면 폭이 아니라 컨테이너 폭(container query)을 기준으로 한다. (이유: 관리자 화면의 휴대폰 미리보기가 실제 휴대폰과 똑같이 보이도록)
- 2026-12-01: 인쇄 시 섹션(`#`)마다 새 쪽에서 시작한다. (이유: 샘플 PDF와 같은 흐름)
- 2026-12-01: 만료일은 날짜로 입력받고, 그날 끝(KST 24:00)까지 열람할 수 있게 저장한다.
- 2026-12-01: CSRF는 React Router 내장 검사(다른 Origin → 400)와 우리 Origin 검사(Origin 없음 → 403)를 함께 쓴다.
- 2026-12-01: 관리자 데이터 요청(`/admin*.data`)은 Worker 입구에서도 세션 서명을 확인해 401을 돌려준다. 각 loader·action의 `requireAdmin()`은 그대로 둔다. (이유: React Router가 loader에 넘기는 URL에서 `.data`를 지워, loader 안에서는 데이터 요청인지 알 수 없음. Worker가 `context.isDataRequest`로도 알려준다)
- 2026-12-01: 관리자 편집 화면에도 키 해시는 내보내지 않는다.
- 2026-12-01: 관리자 비밀번호는 10자 이상. 잠긴 계정의 로그인 실패 메시지도 다른 실패와 같다.
- 2026-12-01: `SITE_URL`은 `wrangler.jsonc`에 배포 주소를, 로컬 주소는 `.dev.vars`에 둔다 (로컬 개발에서는 `.dev.vars`가 덮어씀).
- 2026-12-01: 배포는 개발용 workers.dev 주소로 먼저 했다 (지시서 14-1 임시값). 운영 도메인 연결과 실제 QR 인쇄 확인은 도메인 결정 후.
- 2026-12-06: 고객 접속 키 해시의 PBKDF2 반복 횟수를 10만 → 1만 회로 낮췄다 (지시서 [기본값] 10만). 관리자 비밀번호는 10만 회 그대로. (이유: 10만 회면 키 확인 요청이 CPU 34~78ms로 무료 플랜 한도 10ms를 넘음. 생년월일·이름 키는 가능한 값이 적어 반복 횟수로 얻는 보호가 거의 없고, 실제 방어는 추측할 수 없는 slug와 5회 잠금이 맡음. 해시에 반복 횟수가 저장되어 이전 해시도 그대로 검증됨)
- 2026-12-06: 관리자 화면에서 고객 접속 키를 다시 볼 수 있게 했다 (사용자 요청. 지시서 6.2 "키 원문을 다시 볼 수 없다", 7 "원문 저장 금지"와 다름). 원문 대신 AES-256-GCM 암호문(`key_encrypted`)으로 저장하고, 암호 키는 `SESSION_SECRET`에서 HKDF로 따로 만든다. 풀이 id를 AAD로 묶어 다른 풀이로 옮겨도 풀리지 않는다. 검증은 그대로 해시로만 한다. 고객 응답에는 암호문도 나가지 않는다. `SESSION_SECRET`을 바꾸면 표시만 안 되고(검증·접속은 그대로), [키 변경]으로 다시 정하면 된다. 이 변경 전에 만든 풀이도 [키 변경] 후부터 보인다. 마이그레이션 `0001_admin_key_view`가 필요하다.
- 2026-12-06: 샘플 PDF 섹션 구성을 빈칸으로 만든 템플릿 `docs/template.md`를 추가했다 (사용자 요청. 지시서 9.1 "고정 템플릿을 만들지 않는다"와 다르지만, AI가 정한 구성이 아니라 사업자 샘플의 구성이다). 강제가 아니라 관리자 기본 템플릿으로 쓰는 시작점이다.
- 2026-12-06: 공용 QR(`/r`)을 추가했다 (사용자 요청. 지시서 3.3 [기본값 — 중요] "고객마다 다른 링크"와 다름). 모든 고객이 같은 QR로 들어와 자기 접속 키만 입력하면 그 풀이(`/r/{slug}`)로 이동하고, 같은 기기로 다시 들어오면 키 없이 이동한다. 고객별 QR도 그대로 동작한다.
  - 키로 풀이를 찾기 위해 `key_lookup = HMAC(정규화한 키)`를 저장한다 (비밀값 없이는 DB 값으로 키를 알 수 없음).
  - 키는 고객끼리 겹칠 수 없다(삭제한 풀이 제외). 생년월일 19900101과 직접 입력 "1990 0101"도 같은 키로 본다.
  - 시도 제한은 풀이가 아니라 IP 해시 기준(연속 5회 실패 → 15분, `entry_throttle`)이다.
  - **남는 위험:** 생년월일·이름 키는 가능한 값이 적어서, 여러 IP를 바꿔 가며 날짜를 대입하면 다른 고객 풀이가 열릴 수 있다. 지시서가 고객별 링크를 권한 이유다. 민감하면 직접 입력 키(추측하기 어려운 값)를 쓰거나, Cloudflare Turnstile(지시서 15번)을 붙인다.
  - 이 변경 전에 만든 풀이는 [키 변경]으로 키를 다시 정해야 공용 QR로 찾을 수 있다. 마이그레이션 `0002_shared_qr`.
