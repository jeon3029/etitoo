import { data } from "react-router";
import { UnavailableScreen } from "~/components/CustomerShell";
import type { Route } from "./+types/not-found";

export const meta: Route.MetaFunction = () => [
  { title: "etitoo" },
  { name: "robots", content: "noindex, nofollow" },
];

export function loader() {
  return data(null, { status: 404 });
}

export default function NotFound() {
  return <UnavailableScreen />;
}
