import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import PhotoGrid from "@/app/photo-grid";
import { getCityStat, listPhotosByFilter } from "@/lib/db";
import { cityLabel, localeHref, pageTitle, parseLocale, t } from "@/lib/i18n";
import { localizedCanonical, seoAlternates } from "@/lib/seo";
import Breadcrumbs from "@/app/breadcrumbs";

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ city_key: string }>;
  searchParams: Promise<{ after?: string }>;
}): Promise<Metadata> {
  const { city_key } = await params;
  const key = decodeURIComponent(city_key);
  const [stat, sp] = await Promise.all([getCityStat(key), searchParams]);
  if (!stat) return {};
  const locale = parseLocale((await headers()).get("x-typescene-lang"));
  const city = cityLabel(stat.city_key, stat.city_name, locale);
  const title = pageTitle(city, locale);
  const description = t(locale, "cities.detailDescription", { city, count: stat.photo_count });
  return {
    title,
    description,
    alternates: seoAlternates(`/cities/${encodeURIComponent(key)}`, locale),
    robots: sp.after ? { index: false, follow: true } : undefined,
    openGraph: { title, description, url: localizedCanonical(`/cities/${encodeURIComponent(key)}`, locale) },
  };
}

export default async function CityDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ city_key: string }>;
  searchParams: Promise<{ after?: string }>;
}) {
  const { city_key } = await params;
  const key = decodeURIComponent(city_key);
  const sp = await searchParams;
  const locale = parseLocale((await headers()).get("x-typescene-lang"));
  const href = (path: string) => localeHref(path, locale);
  const [stat, page] = await Promise.all([
    getCityStat(key),
    listPhotosByFilter({ cityKey: key }, { cursor: sp.after ?? null, limit: 36 }),
  ]);
  if (!stat) notFound();
  const city = cityLabel(stat.city_key, stat.city_name, locale);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: pageTitle(city, locale),
    url: localizedCanonical(`/cities/${encodeURIComponent(key)}`, locale),
  };

  return (
    <main className="browse-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <header className="browse-header">
        <Breadcrumbs label={t(locale, "nav.breadcrumb")} items={[{ label: t(locale, "nav.gallery"), href: href("/") }, { label: t(locale, "cities.heading"), href: href("/cities") }]} />
        <h1>{city}</h1>
        <p className="meta">{t(locale, "browse.photoCount", { count: stat.photo_count })}</p>
      </header>
      <PhotoGrid
        photos={page.items}
        locale={locale}
        nextHref={page.nextCursor ? `/cities/${encodeURIComponent(key)}?after=${encodeURIComponent(page.nextCursor)}` : null}
      />
    </main>
  );
}
