import { headers } from "next/headers";
import { parseLocale, t } from "@/lib/i18n";
import AdminView from "./admin-view";

export async function generateMetadata() {
  const locale = parseLocale((await headers()).get("x-typescene-lang"));
  return { title: t(locale, "admin.title") };
}

export default async function AdminPage() {
  const locale = parseLocale((await headers()).get("x-typescene-lang"));
  return <AdminView locale={locale} />;
}
