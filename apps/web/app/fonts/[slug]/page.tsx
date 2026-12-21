import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cropUrl, getFontStatBySlug, listSpecimensByFont } from "@/lib/db";
import { localeHref, localizedName, pageTitle, parseLocale, t } from "@/lib/i18n";
import { localizedCanonical, seoAlternates } from "@/lib/seo";
import { aspectStyle } from "@/lib/aspect";
import Breadcrumbs from "@/app/breadcrumbs";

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
  const locale = parseLocale((await headers()).get("x-typescene-lang"));
  const name = localizedName(stat, locale);
  const title = pageTitle(name, locale);
  const description = t(locale, "fonts.detailDescription", { name, count: stat.specimen_count });
  return {
    title,
    description,
    alternates: seoAlternates(`/fonts/${encodeURIComponent(decoded)}`, locale),
    robots: sp.after ? { index: false, follow: true } : undefined,
    openGraph: { title, description, url: localizedCanonical(`/fonts/${encodeURIComponent(decoded)}`, locale) },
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
  const locale = parseLocale((await headers()).get("x-typescene-lang"));
  const href = (path: string) => localeHref(path, locale);
  const name = localizedName(stat, locale);
  const afterParsed = sp.after ? Number(sp.after) : null;
  const afterId = afterParsed && Number.isSafeInteger(afterParsed) && afterParsed > 0 ? afterParsed : null;
  const page = await listSpecimensByFont(stat.slug, { afterId, limit: 48 });

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: pageTitle(name, locale),
    url: localizedCanonical(`/fonts/${encodeURIComponent(decoded)}`, locale),
  };

  return (
    <main className="browse-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <header className="browse-header">
        <Breadcrumbs label={t(locale, "nav.breadcrumb")} items={[{ label: t(locale, "nav.gallery"), href: href("/") }, { label: t(locale, "fonts.heading"), href: href("/fonts") }]} />
        <h1>{name}</h1>
        <p className="meta">{t(locale, "browse.specimenCount", { count: stat.specimen_count })}</p>
      </header>
      {page.items.length === 0 ? (
        <p className="empty">{t(locale, "fonts.empty")}</p>
      ) : (
        <>
          <div className="character-wall">
            {page.items.map((item, index) => (
              <Link
                key={item.occurrence_id}
                href={href(`/photos/${item.photo_id}`)}
                className="specimen"
                style={aspectStyle(item.crop_w, item.crop_h)}
                prefetch={false}
              >
                <img
                  src={cropUrl(item)}
                  width={item.crop_w ?? undefined}
                  height={item.crop_h ?? undefined}
                  alt={item.label ? `${item.label} (${name})` : name}
                  loading={index < 8 ? "eager" : "lazy"}
                  decoding="async"
                />
              </Link>
            ))}
          </div>
          {page.nextAfterId && (
            <div className="wall-pagination">
              <Link href={href(`/fonts/${encodeURIComponent(decoded)}?after=${page.nextAfterId}`)} className="wall-more" prefetch={false}>
                {t(locale, "browse.nextPage")}
              </Link>
            </div>
          )}
        </>
      )}
    </main>
  );
}
