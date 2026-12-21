import type { Metadata } from "next";
import { headers } from "next/headers";
import IndexCard from "@/app/index-card";
import { listFontStats, listPreviews } from "@/lib/db";
import { localeHref, localizedName, parseLocale, t } from "@/lib/i18n";
import { seoAlternates } from "@/lib/seo";
import Breadcrumbs from "@/app/breadcrumbs";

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
  const previews = await listPreviews("font", fonts.map((f) => f.slug));
  return (
    <main className="browse-page">
      <header className="browse-header">
        <Breadcrumbs label={t(locale, "nav.breadcrumb")} items={[{ label: t(locale, "nav.gallery"), href: href("/") }]} />
        <h1>{t(locale, "fonts.heading")}</h1>
        <p className="meta">{t(locale, "fonts.count", { count: fonts.length })}</p>
      </header>
      <ul className="browse-index-list">
        {fonts.map((f) => (
          <IndexCard
            key={f.slug}
            href={href(`/fonts/${encodeURIComponent(f.slug)}`)}
            title={localizedName(f, locale)}
            meta={t(locale, "browse.specimenCount", { count: f.specimen_count })}
            previews={previews.get(f.slug)}
          />
        ))}
      </ul>
    </main>
  );
}
