import type { Metadata } from "next";
import { headers } from "next/headers";
import Breadcrumbs from "@/app/breadcrumbs";
import IndexCard from "@/app/index-card";
import { listCalligrapherStats, listPreviews } from "@/lib/db";
import { localeHref, parseLocale, t } from "@/lib/i18n";
import { seoAlternates } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const locale = parseLocale((await headers()).get("x-typescene-lang"));
  return {
    title: t(locale, "calligraphers.title"),
    description: t(locale, "calligraphers.description"),
    alternates: seoAlternates("/calligraphers", locale),
  };
}

export default async function CalligraphersIndexPage() {
  const locale = parseLocale((await headers()).get("x-typescene-lang"));
  const href = (path: string) => localeHref(path, locale);
  const calligraphers = await listCalligrapherStats();
  const previews = await listPreviews("calligrapher", calligraphers.map((c) => c.name));
  return (
    <main className="browse-page">
      <header className="browse-header">
        <Breadcrumbs label={t(locale, "nav.breadcrumb")} items={[{ label: t(locale, "nav.gallery"), href: href("/") }]} />
        <h1>{t(locale, "calligraphers.heading")}</h1>
        <p className="meta">{t(locale, "calligraphers.count", { count: calligraphers.length })}</p>
      </header>
      {calligraphers.length === 0 ? (
        <p className="empty">{t(locale, "calligraphers.empty")}</p>
      ) : (
        <ul className="browse-index-list">
          {calligraphers.map((c) => (
            <IndexCard
              key={c.name}
              href={href(`/calligraphers/${encodeURIComponent(c.name)}`)}
              title={c.name}
              meta={t(locale, "browse.specimenCount", { count: c.specimen_count })}
              previews={previews.get(c.name)}
            />
          ))}
        </ul>
      )}
    </main>
  );
}
