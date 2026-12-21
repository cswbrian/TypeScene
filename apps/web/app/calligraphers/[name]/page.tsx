import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cropUrl, getCalligrapherStat, listSpecimensByCalligrapher } from "@/lib/db";
import { localeHref, pageTitle, parseLocale, t } from "@/lib/i18n";
import { localizedCanonical, seoAlternates } from "@/lib/seo";
import { aspectStyle } from "@/lib/aspect";
import Breadcrumbs from "@/app/breadcrumbs";

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ name: string }>;
  searchParams: Promise<{ after?: string }>;
}): Promise<Metadata> {
  const { name } = await params;
  const decoded = decodeURIComponent(name).trim();
  if (!decoded) return {};
  const [stat, sp] = await Promise.all([getCalligrapherStat(decoded), searchParams]);
  if (!stat) return {};
  const locale = parseLocale((await headers()).get("x-typescene-lang"));
  const title = pageTitle(stat.name, locale);
  const description = t(locale, "calligrapher.description", { name: stat.name, count: stat.specimen_count });
  const url = localizedCanonical(`/calligraphers/${encodeURIComponent(decoded)}`, locale);
  return {
    title,
    description,
    alternates: seoAlternates(`/calligraphers/${encodeURIComponent(decoded)}`, locale),
    robots: sp.after ? { index: false, follow: true } : undefined,
    openGraph: { title, description, url },
  };
}

export default async function CalligrapherDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ name: string }>;
  searchParams: Promise<{ after?: string }>;
}) {
  const { name } = await params;
  const decoded = decodeURIComponent(name).trim();
  if (!decoded) notFound();
  const stat = await getCalligrapherStat(decoded);
  if (!stat) notFound();

  const sp = await searchParams;
  const locale = parseLocale((await headers()).get("x-typescene-lang"));
  const href = (path: string) => localeHref(path, locale);
  const afterParsed = sp.after ? Number(sp.after) : null;
  const afterId = afterParsed && Number.isSafeInteger(afterParsed) && afterParsed > 0 ? afterParsed : null;
  const page = await listSpecimensByCalligrapher(stat.name, { afterId, limit: 48 });

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: pageTitle(stat.name, locale),
    url: localizedCanonical(`/calligraphers/${encodeURIComponent(decoded)}`, locale),
  };

  return (
    <main className="browse-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <header className="browse-header">
        <Breadcrumbs label={t(locale, "nav.breadcrumb")} items={[{ label: t(locale, "nav.gallery"), href: href("/") }, { label: t(locale, "calligraphers.heading"), href: href("/calligraphers") }]} />
        <h1>{stat.name}</h1>
        <p className="meta">{t(locale, "browse.specimenCount", { count: stat.specimen_count })}</p>
      </header>
      {page.items.length === 0 ? (
        <p className="empty">{t(locale, "calligrapher.empty")}</p>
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
                  alt={item.label ? `${item.label} (${stat.name})` : stat.name}
                  loading={index < 8 ? "eager" : "lazy"}
                  decoding="async"
                />
              </Link>
            ))}
          </div>
          {page.nextAfterId && (
            <div className="wall-pagination">
              <Link href={href(`/calligraphers/${encodeURIComponent(decoded)}?after=${page.nextAfterId}`)} className="wall-more" prefetch={false}>
                {t(locale, "browse.nextPage")}
              </Link>
            </div>
          )}
        </>
      )}
    </main>
  );
}
