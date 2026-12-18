import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import PhotoGrid from "@/app/photo-grid";
import { getCategoryStatBySlug, listPhotosByFilter } from "@/lib/db";
import { canonicalUrl } from "@/lib/seo";

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ after?: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const decoded = decodeURIComponent(slug);
  const [stat, sp] = await Promise.all([getCategoryStatBySlug(decoded), searchParams]);
  if (!stat) return {};
  const title = `${stat.name_zh}｜字景 TypeScene`;
  const description = `「${stat.name_zh}」類別的街頭中文字體相片檔案，共收錄 ${stat.photo_count} 張相片。`;
  return {
    title,
    description,
    alternates: { canonical: canonicalUrl(`/categories/${encodeURIComponent(decoded)}`) },
    robots: sp.after ? { index: false, follow: true } : undefined,
    openGraph: { title, description, url: canonicalUrl(`/categories/${encodeURIComponent(decoded)}`) },
  };
}

export default async function CategoryDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ after?: string }>;
}) {
  const { slug } = await params;
  const decoded = decodeURIComponent(slug);
  const stat = await getCategoryStatBySlug(decoded);
  if (!stat) notFound();

  const sp = await searchParams;
  const page = await listPhotosByFilter({ categoryId: stat.id }, { cursor: sp.after ?? null, limit: 36 });

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: `${stat.name_zh}｜字景 TypeScene`,
    url: canonicalUrl(`/categories/${encodeURIComponent(decoded)}`),
  };

  return (
    <main className="browse-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <header className="browse-header">
        <Link className="back" href="/categories" prefetch={false}>← 所有類別</Link>
        <h1>{stat.name_zh}</h1>
        <p className="meta">{`${stat.photo_count} 張相片`}</p>
      </header>
      <PhotoGrid
        photos={page.items}
        nextHref={page.nextCursor ? `/categories/${encodeURIComponent(decoded)}?after=${encodeURIComponent(page.nextCursor)}` : null}
      />
    </main>
  );
}
