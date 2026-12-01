import { cloudflare } from "@cloudflare/vite-plugin";
import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import basicSsl from "@vitejs/plugin-basic-ssl";
import { defineConfig } from "vite";
import tsconfigPaths from "vite-tsconfig-paths";

// E2E 테스트는 개발용 로컬 DB와 섞이지 않게 별도 상태 폴더를 쓰고,
// 운영처럼 HTTPS로 띄운다 (Secure 쿠키를 http://localhost에 저장하지 않는 브라우저(WebKit)가 있음).
const e2e = Boolean(process.env.E2E);
const persistState = e2e ? { path: ".wrangler/e2e-state" } : true;

export default defineConfig({
  plugins: [
    cloudflare({ viteEnvironment: { name: "ssr" }, persistState }),
    tailwindcss(),
    reactRouter(),
    tsconfigPaths(),
    ...(e2e ? [basicSsl()] : []),
  ],
});
