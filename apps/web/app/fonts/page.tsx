import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { listFontStats } from "@/lib/db";
import { localeHref, localizedName, parseLocale, t } from "@/lib/i18n";
import { seoAlternates } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const locale = parseLocale((await headers()).get("x-typescene-lang"));
  return {
    title: t(locale, "fonts.title"),
    description: t(locale, "fonts.description"),
    alternates: seoAlternates("/fonts", locale),
  };
}

export default async function FontsIndexPage() {
  const locale = parseLocale((await headers()).get("x-typescene-lang"));
  const href = (path: string) => localeHref(path, locale);
  const fonts = await listFontStats();
  return (
    <main className="browse-page">
      <header className="browse-header">
        <Link className="back" href={href("/")} prefetch={false}>{t(locale, "browse.backGallery")}</Link>
        <h1>{t(locale, "fonts.heading")}</h1>
        <p className="meta">{t(locale, "fonts.count", { count: fonts.length })}</p>
      </header>
      <ul className="browse-index-list">
        {fonts.map((f) => (
          <li key={f.slug}>
            <Link href={href(`/fonts/${encodeURIComponent(f.slug)}`)} prefetch={false}>
              <span>{localizedName(f, locale)}</span>
              <span className="meta">{t(locale, "browse.specimenCount", { count: f.specimen_count })}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
