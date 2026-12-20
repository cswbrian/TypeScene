import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { listCityStats } from "@/lib/db";
import { cityLabel, localeHref, parseLocale, t } from "@/lib/i18n";
import { seoAlternates } from "@/lib/seo";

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
  return (
    <main className="browse-page">
      <header className="browse-header">
        <Link className="back" href={href("/")} prefetch={false}>{t(locale, "browse.backGallery")}</Link>
        <h1>{t(locale, "cities.heading")}</h1>
        <p className="meta">{t(locale, "cities.count", { count: cities.length })}</p>
      </header>
      {cities.length === 0 ? (
        <p className="empty">{t(locale, "cities.empty")}</p>
      ) : (
        <ul className="browse-index-list">
          {cities.map((c) => (
            <li key={c.city_key}>
              <Link href={href(`/cities/${encodeURIComponent(c.city_key)}`)} prefetch={false}>
                <span>{cityLabel(c.city_key, c.city_name, locale)}</span>
                <span className="meta">{t(locale, "browse.photoCount", { count: c.photo_count })}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
