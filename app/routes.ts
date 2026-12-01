import { type RouteConfig, index, layout, route } from "@react-router/dev/routes";

// /r/:slug 경로 구조는 QR에 인쇄되므로 출시 후 절대 바꾸지 않는다.
export default [
  index("routes/home.tsx"),
  route("r/:slug", "routes/reading.tsx"),

  route("admin/login", "routes/admin/login.tsx"),
  route("admin/logout", "routes/admin/logout.tsx"),
  route("admin/readings/:id/preview", "routes/admin/reading-preview.tsx"),
  layout("routes/admin/layout.tsx", [
    route("admin", "routes/admin/index.tsx"),
    route("admin/readings/new", "routes/admin/reading-new.tsx"),
    route("admin/readings/:id", "routes/admin/reading-edit.tsx"),
    route("admin/settings", "routes/admin/settings.tsx"),
  ]),

  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
