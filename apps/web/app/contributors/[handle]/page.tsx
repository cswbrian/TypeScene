import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import PhotoGrid from "@/app/photo-grid";
import { getContributorStatByHandle, listPhotosByFilter } from "@/lib/db";
import { canonicalUrl } from "@/lib/seo";

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<{ after?: string }>;
}): Promise<Metadata> {
  const { handle } = await params;
  const decoded = decodeURIComponent(handle);
  const [stat, sp] = await Promise.all([getContributorStatByHandle(decoded), searchParams]);
  if (!stat) return {};
  const title = `${stat.display_name}的上載｜字景 TypeScene`;
  const description = `${stat.display_name}在字景 TypeScene 分享的街頭中文字體相片，共 ${stat.photo_count} 張。`;
  return {
    title,
    description,
    alternates: { canonical: canonicalUrl(`/contributors/${encodeURIComponent(decoded)}`) },
    robots: sp.after ? { index: false, follow: true } : undefined,
    openGraph: { title, description, url: canonicalUrl(`/contributors/${encodeURIComponent(decoded)}`) },
  };
}

export default async function ContributorDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<{ after?: string }>;
}) {
  const { handle } = await params;
  const decoded = decodeURIComponent(handle);
  const stat = await getContributorStatByHandle(decoded);
  if (!stat) notFound();

  const sp = await searchParams;
  const page = await listPhotosByFilter({ contributorId: stat.id }, { cursor: sp.after ?? null, limit: 36 });

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: `${stat.display_name}的上載｜字景 TypeScene`,
    url: canonicalUrl(`/contributors/${encodeURIComponent(decoded)}`),
  };

  return (
    <main className="browse-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <header className="browse-header">
        <Link className="back" href="/" prefetch={false}>← 圖庫</Link>
        <h1>{stat.display_name}</h1>
        <p className="meta">{`@${stat.handle} · ${stat.photo_count} 張相片`}</p>
      </header>
      <PhotoGrid
        photos={page.items}
        nextHref={page.nextCursor ? `/contributors/${encodeURIComponent(decoded)}?after=${encodeURIComponent(page.nextCursor)}` : null}
      />
    </main>
  );
}
