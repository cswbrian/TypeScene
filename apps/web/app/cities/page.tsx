import type { Metadata } from "next";
import { headers } from "next/headers";
import IndexCard from "@/app/index-card";
import { listCityStats, listPreviews } from "@/lib/db";
import { cityLabel, localeHref, parseLocale, t } from "@/lib/i18n";
import { seoAlternates } from "@/lib/seo";
import Breadcrumbs from "@/app/breadcrumbs";

export async function generateMetadata(): Promise<Metadata> {
  const locale = parseLocale((await headers()).get("x-typescene-lang"));
  return {
    title: t(locale, "cities.title"),
    description: t(locale, "cities.description"),
    alternates: seoAlternates("/cities", locale),
  };
}

export default async function CitiesIndexPage() {
  const locale = parseLocale((await headers()).get("x-typescene-lang"));
  const href = (path: string) => localeHref(path, locale);
  const cities = await listCityStats();
  const previews = await listPreviews("city", cities.map((c) => c.city_key), 3);
  return (
    <main className="browse-page">
      <header className="browse-header">
        <Breadcrumbs label={t(locale, "nav.breadcrumb")} items={[{ label: t(locale, "nav.gallery"), href: href("/") }]} />
        <h1>{t(locale, "cities.heading")}</h1>
        <p className="meta">{t(locale, "cities.count", { count: cities.length })}</p>
      </header>
      {cities.length === 0 ? (
        <p className="empty">{t(locale, "cities.empty")}</p>
      ) : (
        <ul className="browse-index-list">
          {cities.map((c) => (
            <IndexCard
              key={c.city_key}
              href={href(`/cities/${encodeURIComponent(c.city_key)}`)}
              title={cityLabel(c.city_key, c.city_name, locale)}
              meta={t(locale, "browse.photoCount", { count: c.photo_count })}
              previews={previews.get(c.city_key)}
            />
          ))}
        </ul>
      )}
    </main>
  );
}
