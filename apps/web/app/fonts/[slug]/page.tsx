import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cropUrl, getFontStatBySlug, listSpecimensByFont } from "@/lib/db";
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
  const [stat, sp] = await Promise.all([getFontStatBySlug(decoded), searchParams]);
  if (!stat) return {};
  const title = `${stat.name_zh}｜字景 TypeScene`;
  const description = `「${stat.name_zh}」街頭中文字體檔案，共收錄 ${stat.specimen_count} 款字例。`;
  return {
    title,
    description,
    alternates: { canonical: canonicalUrl(`/fonts/${encodeURIComponent(decoded)}`) },
    robots: sp.after ? { index: false, follow: true } : undefined,
    openGraph: { title, description, url: canonicalUrl(`/fonts/${encodeURIComponent(decoded)}`) },
  };
}

export default async function FontDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ after?: string }>;
}) {
  const { slug } = await params;
  const decoded = decodeURIComponent(slug);
  const stat = await getFontStatBySlug(decoded);
  if (!stat) notFound();

  const sp = await searchParams;
  const afterParsed = sp.after ? Number(sp.after) : null;
  const afterId = afterParsed && Number.isSafeInteger(afterParsed) && afterParsed > 0 ? afterParsed : null;
  const page = await listSpecimensByFont(stat.slug, { afterId, limit: 48 });

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: `${stat.name_zh}｜字景 TypeScene`,
    url: canonicalUrl(`/fonts/${encodeURIComponent(decoded)}`),
  };

  return (
    <main className="browse-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <header className="browse-header">
        <Link className="back" href="/fonts" prefetch={false}>← 所有字體</Link>
        <h1>{stat.name_zh}</h1>
        <p className="meta">{`${stat.specimen_count} 款字例`}</p>
      </header>
      {page.items.length === 0 ? (
        <p className="empty">此書體暫無已標註的字例。</p>
      ) : (
        <>
          <div className="character-wall">
            {page.items.map((item, index) => (
              <Link
                key={item.occurrence_id}
                href={`/photos/${item.photo_id}`}
                className="specimen"
                prefetch={false}
              >
                <img
                  src={cropUrl(item)}
                  alt={item.label ? `${item.label}（${stat.name_zh}）` : stat.name_zh}
                  loading={index < 8 ? "eager" : "lazy"}
                  decoding="async"
                />
              </Link>
            ))}
          </div>
          {page.nextAfterId && (
            <div className="wall-pagination">
              <Link href={`/fonts/${encodeURIComponent(decoded)}?after=${page.nextAfterId}`} className="wall-more" prefetch={false}>
                下一頁
              </Link>
            </div>
          )}
        </>
      )}
    </main>
  );
}
