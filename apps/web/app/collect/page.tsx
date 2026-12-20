import { headers } from "next/headers";
import { parseLocale } from "@/lib/i18n";
import Collect from "./collect-view";

export default async function CollectPage() {
  const locale = parseLocale((await headers()).get("x-typescene-lang"));
  return <Collect locale={locale} />;
}
