import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import OwnerEdit from "@/app/photos/[id]/owner-edit";
import { cropUrl, getGlyphStat, listGlyphSpecimens } from "@/lib/db";
import { canonicalUrl } from "@/lib/seo";

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ char: string }>;
  searchParams: Promise<{ after?: string }>;
}): Promise<Metadata> {
  const { char: raw } = await params;
  const character = decodeURIComponent(raw);
  if (!character) return {};
  const [stat, sp] = await Promise.all([getGlyphStat(character), searchParams]);
  if (!stat) return {};
  const url = canonicalUrl(`/glyphs/${encodeURIComponent(character)}`);
  const title = `${character}｜字景 TypeScene`;
  const description = `「${character}」字在街頭招牌與日常文字中的 ${stat.specimen_count} 款字例。`;
  return {
    title,
    description,
    alternates: { canonical: url },
    robots: sp.after ? { index: false, follow: true } : undefined,
    openGraph: {
      title,
      description,
      url,
      images: [{ url: cropUrl(stat), alt: character }],
    },
  };
}

export default async function GlyphPage({
  params,
  searchParams,
}: {
  params: Promise<{ char: string }>;
  searchParams: Promise<{ after?: string }>;
}) {
  const { char: raw } = await params;
  const character = decodeURIComponent(raw);
  if (!character) notFound();

  const sp = await searchParams;
  const afterParsed = sp.after ? Number(sp.after) : null;
  const afterId = afterParsed && Number.isSafeInteger(afterParsed) && afterParsed > 0 ? afterParsed : null;

  const [{ items: specimens, nextAfterId }, stat] = await Promise.all([
    listGlyphSpecimens(character, { afterId, limit: 48 }),
    getGlyphStat(character),
  ]);
  if (specimens.length === 0) notFound();

  const totalCount = stat?.specimen_count ?? specimens.length;
  const pageUrl = canonicalUrl(`/glyphs/${encodeURIComponent(character)}`);
  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: `${character}｜字景 TypeScene`,
      url: pageUrl,
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "圖庫", item: canonicalUrl("/") },
        { "@type": "ListItem", position: 2, name: character, item: pageUrl },
      ],
    },
  ];

  return (
    <main className="character-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <header className="character-title">
        <Link className="back" href="/" prefetch={false}>← 圖庫</Link>
        <h1>{character}</h1>
        <p className="meta">{`${totalCount} 款字例`}</p>
        <p className="meta">文字標註未必正確。</p>
      </header>

      <div className="specimen-list">
        {specimens.map((s, i) => {
          const place = [s.city, s.country].filter(Boolean).join(", ");
          return (
            <article key={s.occurrence_id} className="specimen-card">
              <Link href={`/photos/${s.photo_id}`} prefetch={false}>
                <img src={cropUrl(s)} alt={`${character}——字例 ${i + 1}`} loading={i < 4 ? "eager" : "lazy"} />
              </Link>
              <div className="specimen-card-links">
                {s.font_type_slug && s.font_type_name && (
                  <Link className="specimen-meta" href={`/fonts/${encodeURIComponent(s.font_type_slug)}`} prefetch={false}>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19 12 5l8 14" /><path d="M7.5 14h9" /></svg>
                    {s.font_type_name}
                  </Link>
                )}
                {place && (
                  s.city && s.city_key ? (
                    <Link className="specimen-meta" href={`/cities/${encodeURIComponent(s.city_key)}`} prefetch={false}>
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z" /><circle cx="12" cy="10" r="2.2" /></svg>
                      {place}
                    </Link>
                  ) : (
                    <span className="specimen-meta">
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z" /><circle cx="12" cy="10" r="2.2" /></svg>
                      {place}
                    </span>
                  )
                )}
                {s.contributor_name && s.contributor_handle && (
                  <Link className="specimen-meta" href={`/contributors/${encodeURIComponent(s.contributor_handle)}`} prefetch={false}>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3" /><path d="M5 19c1.5-3 3.8-4.5 7-4.5S17.5 16 19 19" /></svg>
                    {s.contributor_name}
                  </Link>
                )}
                <OwnerEdit photoId={s.photo_id} occurrenceId={s.occurrence_id} contributorId={s.contributor_id} />
              </div>
            </article>
          );
        })}
        {nextAfterId && (
          <div className="wall-pagination">
            <Link href={`/glyphs/${encodeURIComponent(character)}?after=${nextAfterId}`} className="wall-more" prefetch={false}>
              下一頁
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}
