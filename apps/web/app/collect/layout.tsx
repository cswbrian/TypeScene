import type { Metadata } from "next";
import { headers } from "next/headers";
import { parseLocale, t } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const locale = parseLocale((await headers()).get("x-typescene-lang"));
  return {
    title: t(locale, "collect.title"),
    robots: { index: false, follow: false },
  };
}

export default function CollectLayout({ children }: { children: React.ReactNode }) {
  return children;
}
