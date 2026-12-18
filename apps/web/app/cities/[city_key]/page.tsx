import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import PhotoGrid from "@/app/photo-grid";
import { getCityStat, listPhotosByFilter } from "@/lib/db";
import { canonicalUrl } from "@/lib/seo";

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
  const title = `${stat.city_name}｜字景 TypeScene`;
  const description = `${stat.city_name}的街頭中文字體相片檔案，共收錄 ${stat.photo_count} 張相片。`;
  return {
    title,
    description,
    alternates: { canonical: canonicalUrl(`/cities/${encodeURIComponent(key)}`) },
    robots: sp.after ? { index: false, follow: true } : undefined,
    openGraph: { title, description, url: canonicalUrl(`/cities/${encodeURIComponent(key)}`) },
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
  const [stat, page] = await Promise.all([
    getCityStat(key),
    listPhotosByFilter({ cityKey: key }, { cursor: sp.after ?? null, limit: 36 }),
  ]);
  if (!stat) notFound();

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: `${stat.city_name}｜字景 TypeScene`,
    url: canonicalUrl(`/cities/${encodeURIComponent(key)}`),
  };

  return (
    <main className="browse-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <header className="browse-header">
        <Link className="back" href="/cities" prefetch={false}>← 所有城市</Link>
        <h1>{stat.city_name}</h1>
        <p className="meta">{`${stat.photo_count} 張相片`}</p>
      </header>
      <PhotoGrid
        photos={page.items}
        nextHref={page.nextCursor ? `/cities/${encodeURIComponent(key)}?after=${encodeURIComponent(page.nextCursor)}` : null}
      />
    </main>
  );
}
