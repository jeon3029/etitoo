import { Form, NavLink, Outlet } from "react-router";
import { requireAdmin } from "~/server/admin-auth.server";
import type { Route } from "./+types/layout";

export const meta: Route.MetaFunction = () => [
  { title: "etitoo 관리자" },
  { name: "robots", content: "noindex, nofollow" },
];

export async function loader(args: Route.LoaderArgs) {
  const admin = await requireAdmin(args);
  return { email: admin.email };
}

const navClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-md px-3 py-1.5 text-sm ${isActive ? "bg-sage-soft font-semibold text-pine-deep" : "text-ink-soft hover:text-ink"}`;

export default function AdminLayout({ loaderData }: Route.ComponentProps) {
  return (
    <div className="min-h-dvh bg-[#f5f4f0]">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-4 py-3">
          <span className="mr-4 font-serif text-lg font-bold text-pine-deep">etitoo 관리자</span>
          <nav className="flex gap-1">
            <NavLink to="/admin" end className={navClass}>
              풀이 목록
            </NavLink>
            <NavLink to="/admin/readings/new" className={navClass}>
              새 풀이
            </NavLink>
            <NavLink to="/admin/settings" className={navClass}>
              설정
            </NavLink>
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm text-muted">
            <span className="hidden sm:inline">{loaderData.email}</span>
            <Form method="post" action="/admin/logout">
              <button type="submit" className="text-ink-soft underline underline-offset-4">
                로그아웃
              </button>
            </Form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}
