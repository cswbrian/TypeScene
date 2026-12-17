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
        <Link className="back" href="/">← 圖庫</Link>
        <h1>{character}</h1>
        <p className="meta">{`${totalCount} 款字例`}</p>
      </header>

      <div className="specimen-list">
        {specimens.map((s, i) => (
          <article key={s.occurrence_id} className="specimen-card">
            <Link href={`/photos/${s.photo_id}`}>
              <img src={cropUrl(s)} alt={`${character}——字例 ${i + 1}`} loading={i < 4 ? "eager" : "lazy"} />
              <span className="photo-caption">
                <span>{[[s.city, s.country].filter(Boolean).join(", "), s.contributor_name].filter(Boolean).join(" · ")}</span>
                <span>查看相片 <span aria-hidden="true">↗</span></span>
              </span>
            </Link>
            <div className="specimen-card-links">
              {s.font_type_slug && s.font_type_name && (
                <Link href={`/fonts/${encodeURIComponent(s.font_type_slug)}`}>{s.font_type_name}</Link>
              )}
              {s.city && s.city_key && (
                <Link href={`/cities/${encodeURIComponent(s.city_key)}`}>{s.city}</Link>
              )}
              {s.contributor_name && s.contributor_handle && (
                <Link href={`/contributors/${encodeURIComponent(s.contributor_handle)}`}>{s.contributor_name}</Link>
              )}
              <OwnerEdit photoId={s.photo_id} occurrenceId={s.occurrence_id} contributorId={s.contributor_id} />
            </div>
          </article>
        ))}
        {nextAfterId && (
          <div className="wall-pagination">
            <Link href={`/glyphs/${encodeURIComponent(character)}?after=${nextAfterId}`} className="wall-more">
              下一頁
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}
