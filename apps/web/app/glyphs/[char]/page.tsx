import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import OwnerEdit from "@/app/photos/[id]/owner-edit";
import { cropUrl, getGlyphStat, listGlyphSpecimens } from "@/lib/db";
import { localeHref, localizedName, pageTitle, parseLocale, placeLabel, t } from "@/lib/i18n";
import { localizedCanonical, seoAlternates } from "@/lib/seo";
import Breadcrumbs from "@/app/breadcrumbs";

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
  const locale = parseLocale((await headers()).get("x-typescene-lang"));
  const url = localizedCanonical(`/glyphs/${encodeURIComponent(character)}`, locale);
  const title = pageTitle(character, locale);
  const description = t(locale, "glyph.description", { character, count: stat.specimen_count });
  return {
    title,
    description,
    alternates: seoAlternates(`/glyphs/${encodeURIComponent(character)}`, locale),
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
  const locale = parseLocale((await headers()).get("x-typescene-lang"));
  const href = (path: string) => localeHref(path, locale);
  const afterParsed = sp.after ? Number(sp.after) : null;
  const afterId = afterParsed && Number.isSafeInteger(afterParsed) && afterParsed > 0 ? afterParsed : null;

  const [{ items: specimens, nextAfterId }, stat] = await Promise.all([
    listGlyphSpecimens(character, { afterId, limit: 48 }),
    getGlyphStat(character),
  ]);
  if (specimens.length === 0) notFound();

  const totalCount = stat?.specimen_count ?? specimens.length;
  const pageUrl = localizedCanonical(`/glyphs/${encodeURIComponent(character)}`, locale);
  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: pageTitle(character, locale),
      url: pageUrl,
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: t(locale, "nav.gallery"), item: localizedCanonical("/", locale) },
        { "@type": "ListItem", position: 2, name: character, item: pageUrl },
      ],
    },
  ];

  return (
    <main className="character-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <header className="character-title">
        <Breadcrumbs label={t(locale, "nav.breadcrumb")} items={[{ label: t(locale, "nav.gallery"), href: href("/") }]} />
        <h1>{character}</h1>
        <p className="meta">{t(locale, "browse.specimenCount", { count: totalCount })}</p>
      </header>

      <div className="specimen-list">
        {specimens.map((s, i) => {
          const place = placeLabel(s.city, s.city_key, s.country, locale);
          const fontName = localizedName({ name_zh: s.font_type_name, name_en: s.font_type_name_en }, locale);
          return (
            <article key={s.occurrence_id} className="specimen-card">
              <Link href={href(`/photos/${s.photo_id}`)} prefetch={false}>
                <img src={cropUrl(s)} alt={t(locale, "glyph.specimenAlt", { character, n: i + 1 })} width={s.crop_w ?? undefined} height={s.crop_h ?? undefined} loading={i < 4 ? "eager" : "lazy"} />
              </Link>
              <div className="specimen-card-links">
                {s.font_type_slug && fontName && (
                  <Link className="specimen-meta" href={href(`/fonts/${encodeURIComponent(s.font_type_slug)}`)} prefetch={false}>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19 12 5l8 14" /><path d="M7.5 14h9" /></svg>
                    {fontName}
                  </Link>
                )}
                {s.calligrapher && (
                  <Link className="specimen-meta" href={href(`/calligraphers/${encodeURIComponent(s.calligrapher)}`)} prefetch={false}>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3" /><path d="M5 19c1.5-3 3.8-4.5 7-4.5S17.5 16 19 19" /></svg>
                    {s.calligrapher}
                  </Link>
                )}
                {place && (
                  s.city && s.city_key ? (
                    <Link className="specimen-meta" href={href(`/cities/${encodeURIComponent(s.city_key)}`)} prefetch={false}>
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
                <OwnerEdit photoId={s.photo_id} occurrenceId={s.occurrence_id} contributorId={s.contributor_id} locale={locale} />
              </div>
            </article>
          );
        })}
        {nextAfterId && (
          <div className="wall-pagination">
            <Link href={href(`/glyphs/${encodeURIComponent(character)}?after=${nextAfterId}`)} className="wall-more" prefetch={false}>
              {t(locale, "browse.nextPage")}
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}
