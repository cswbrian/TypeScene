import { headers } from "next/headers";
import { parseLocale, t } from "@/lib/i18n";
import MeView from "./me-view";

export async function generateMetadata() {
  const locale = parseLocale((await headers()).get("x-typescene-lang"));
  return { title: t(locale, "me.title") };
}

export default async function MePage() {
  const locale = parseLocale((await headers()).get("x-typescene-lang"));
  return <MeView locale={locale} />;
}
