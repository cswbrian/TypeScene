import type { Metadata } from "next";
import { headers } from "next/headers";
import { toMapPhotoPoint } from "@/app/api/map/route";
import { listMapPhotos } from "@/lib/db";
import { cityLabel, parseLocale, t } from "@/lib/i18n";
import { localizedCanonical, seoAlternates } from "@/lib/seo";
import PhotoMap from "./photo-map";

export async function generateMetadata(): Promise<Metadata> {
  const locale = parseLocale((await headers()).get("x-typescene-lang"));
  const title = t(locale, "map.title");
  const description = t(locale, "map.description");
  return {
    title,
    description,
    alternates: seoAlternates("/map", locale),
    openGraph: { title, description, url: localizedCanonical("/map", locale) },
  };
}

export default async function MapPage() {
  const locale = parseLocale((await headers()).get("x-typescene-lang"));
  const photos = (await listMapPhotos()).map((p) => ({
    ...toMapPhotoPoint(p),
    city: cityLabel(p.city_key, p.city, locale) || p.city,
  }));

  return (
    <main className="world-map-page">
      <h1 className="sr-only">{t(locale, "map.heading")}</h1>
      {photos.length === 0 ? (
        <p className="empty">{t(locale, "map.empty")}</p>
      ) : (
        <PhotoMap photos={photos} locale={locale} />
      )}
    </main>
  );
}
