import type { Metadata } from "next";
import { headers } from "next/headers";
import { toMapCityJump } from "@/app/api/map/route";
import { listMapCities, listMapClusters } from "@/lib/db";
import { parseLocale, t } from "@/lib/i18n";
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
  const [clusters, cityRows] = await Promise.all([listMapClusters(8), listMapCities()]);
  const cities = cityRows
    .map((row) => toMapCityJump(row, locale))
    .filter((row): row is NonNullable<typeof row> => row !== null);

  return (
    <main className="world-map-page">
      <h1 className="sr-only">{t(locale, "map.heading")}</h1>
      {clusters.length === 0 ? (
        <p className="empty">{t(locale, "map.empty")}</p>
      ) : (
        <PhotoMap clusters={clusters} cities={cities} locale={locale} />
      )}
    </main>
  );
}
