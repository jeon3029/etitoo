// 테스트 러너용 빈 Worker. 실제 엔트리(workers/app.ts)는 React Router 빌드 결과에 의존하므로 쓰지 않는다.
export default {
  async fetch() {
    return new Response("test worker");
  },
} satisfies ExportedHandler;
