# etitoo

사주 팔찌 고객이 QR + 접속 키로 자신의 사주풀이를 휴대폰 웹에서 보는 서비스. 사업자용 관리자 화면 포함.

- 요구사항은 `docs/spec.md`(AI 작업 지시서, git 제외. 없으면 두뇌 `~/Documents/ai/20-sources/etitoo-work-order-2026-12.md`), 본문 형식은 `docs/format.md`. 결정과 스펙은 `docs/`에 남기고, 지시서 [기본값]과 다르게 한 것은 `docs/spec-changes.md`에 적는다.
- 고객 개인정보를 다룬다. 지시서 섹션 8(보안) 요구사항은 선택이 아니다.
- 비밀값(`.dev.vars`, secret)은 커밋하지 않는다. `samples-private/`(실제 풀이 샘플)와 `docs/spec.md`(사업자 지시서)도 커밋하지 않는다.
- `/r/{slug}` 경로와 도메인은 QR로 인쇄되므로 출시 후 바꾸지 않는다.
- main에 직접 커밋하지 않는다. 브랜치에서 작업한다.
- 끝내기 전에 `npm run typecheck && npm run lint && npm test && npm run test:e2e`.
