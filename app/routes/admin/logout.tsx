import { redirect } from "react-router";
import { clearAdminSessionCookie } from "~/server/admin-auth.server";
import { assertSameOrigin } from "~/server/http.server";
import type { Route } from "./+types/logout";

export function loader() {
  return redirect("/admin");
}

export function action({ request }: Route.ActionArgs) {
  assertSameOrigin(request);
  return redirect("/admin/login", { headers: { "Set-Cookie": clearAdminSessionCookie() } });
}
